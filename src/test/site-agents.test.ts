// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildQueue, lookalikes, monthBefore } from "../../scripts/agent/sites/find.ts";
import { checkResults, recordRound, summary } from "../../scripts/agent/sites/record.ts";
import { judge, type Scanned } from "../../scripts/agent/sites/standing.ts";
import type { QueueItem } from "../../scripts/agent/sites/types.ts";
import { feedElements } from "../../scripts/lib/claimreview.ts";
import { memoryStore, type SiteFacts } from "../../supabase/functions/_shared/store.ts";

const NOW = new Date("2026-12-28T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 864e5).toISOString();
const scan = (verdict = "no_red_flags", signals: Record<string, string> = {}, http_status = 200) => ({ verdict, http_status, signals });
const site = (host: string, over: Partial<Scanned> = {}): Scanned => ({ host, scan: scan(), longUsed: true, ...over });
const facts = (over: Partial<SiteFacts> = {}): SiteFacts => ({ host: "x", standing: null, clean_since: null, first_scanned: null, scans: null, misses: null, listed: null, ...over });

describe("the judge", () => {
  it("trusts a checked owner at once, and other sites only after a clean week", () => {
    expect(judge(site("pune.gov.in"), undefined, undefined, NOW).standing).toBe("trusted");
    expect(judge(site("sbi.bank.in", { longUsed: false }), undefined, undefined, NOW).standing).toBe("trusted");
    const first = judge(site("ramplumbing.co.in"), undefined, undefined, NOW);
    expect(first).toMatchObject({ standing: "unproven", clean_since: NOW.toISOString(), next_check: daysAgo(-7) });
    expect(judge(site("ramplumbing.co.in"), facts({ standing: "unproven", clean_since: daysAgo(8) }), undefined, NOW).standing).toBe("trusted");
    expect(judge(site("ramplumbing.co.in"), facts({ standing: "unproven", clean_since: daysAgo(3) }), undefined, NOW).standing).toBe("unproven");
  });

  it("never trusts new sites, free hosting, betting, or anything listed or reported", () => {
    const clean = facts({ standing: "unproven", clean_since: daysAgo(60) });
    expect(judge(site("newshop.in", { longUsed: false }), clean, undefined, NOW).standing).toBe("unproven");
    expect(judge(site("myshop.vercel.app"), clean, undefined, NOW).standing).toBe("unproven");
    expect(judge(site("royal-satta.in"), clean, undefined, NOW).standing).toBe("unproven");
    expect(judge(site("shop.in"), { ...clean, listed: "betting" }, undefined, NOW).standing).toBe("unproven");
    expect(judge(site("shop.in"), clean, "pending", NOW).standing).toBe("unproven");
    expect(judge(site("shop.in"), { ...clean, listed: "phishing" }, undefined, NOW).standing).toBe("scam");
    expect(judge(site("shop.in"), clean, "confirmed", NOW).standing).toBe("scam");
  });

  it("takes trust away at the first warning sign, and starts the wait again", () => {
    const trusted = facts({ standing: "trusted", clean_since: daysAgo(60) });
    expect(judge(site("shop.in", { scan: scan("suspicious", { "page-wording": "danger" }) }), trusted, undefined, NOW)).toMatchObject({ standing: "flagged", clean_since: null });
    expect(judge(site("shop.in", { scan: scan("no_red_flags", { cloaking: "warning" }) }), trusted, undefined, NOW)).toMatchObject({ standing: "unproven", clean_since: null });
    expect(judge(site("pune.gov.in", { scan: scan("dangerous") }), trusted, undefined, NOW).standing).toBe("flagged");
  });

  it("calls a site gone after three misses, not one", () => {
    const down = site("shop.in", { scan: null });
    expect(judge(down, facts({ standing: "trusted", misses: 0 }), undefined, NOW)).toMatchObject({ standing: "trusted", misses: 1 });
    expect(judge(down, facts({ standing: "trusted", misses: 2 }), undefined, NOW)).toMatchObject({ standing: "gone", misses: 3 });
    expect(judge(down, undefined, undefined, NOW).standing).toBe("gone");
  });
});

describe("the finder", () => {
  it("mixes listed scams, brand copies, due sites and new ones, and never repeats one", async () => {
    const { store, state } = memoryStore();
    await store.listKnownScams([
      { host: "bad.example.com", name: "bad", source: "t", category: "phishing" },
      { host: "bets.example.com", name: "bets", source: "t", category: "betting" },
    ]);
    const old = { country: "in", kind: "general", source: "chrome-india", verdict: "no_red_flags", risk_score: 0, http_status: 200, signals: {}, scanner_version: "1", scanned_at: daysAgo(9) };
    state.siteScans.set("due.in", { host: "due.in", ...old, next_check: "2020-01-01T00:00:00Z" });
    state.siteScans.set("later.in", { host: "later.in", ...old, next_check: "2999-01-01T00:00:00Z" });
    const lists = { visited: ["due.in", "later.in", "fresh.in", "abroad.com"], longUsed: new Set(["fresh.in"]), newDomains: ["paypal-login-verify.xyz", "ramplumbing.com"] };
    const queue = await buildQueue(store, lists, 100);
    expect(Object.fromEntries(queue.map((q) => [q.host, q.reason]))).toEqual({ "bad.example.com": "listed", "paypal-login-verify.xyz": "lookalike", "due.in": "again", "fresh.in": "new" });
    expect(queue.find((q) => q.host === "fresh.in")?.longUsed).toBe(true);
  });

  it("steps back over the new year", () => {
    expect(monthBefore(new Date("2027-01-31T00:00:00Z"), 1)).toBe("202612");
    expect(monthBefore(new Date("2027-01-31T00:00:00Z"), 13)).toBe("202512");
    expect(lookalikes(["not a domain", "hello.xyz"])).toEqual([]);
  });
});

describe("the record keeper", () => {
  const item = (host: string, reason: QueueItem["reason"]): QueueItem => ({ host, reason, country: "in", kind: "general", source: "chrome-india", longUsed: true });
  const result = (host: string, over: object = {}) => ({ host, scan: { verdict: "no_red_flags", risk_score: 0, http_status: 200, signals: {}, scanner_version: "1.6.0", scanned_at: NOW.toISOString(), ...over } });

  it("ignores hosts nobody asked about and malformed results", () => {
    const queue = [item("a.in", "new"), item("b.in", "new"), item("c.in", "new")];
    const good = checkResults(queue, [result("evil.in"), result("a.in", { signals: { ok: "ok", "page-wording": "warning", "<b>": "danger" } }), result("b.in", { verdict: "trusted" }), { host: "c.in", scan: null }, null, "x"]);
    expect([...good.keys()]).toEqual(["a.in", "c.in"]);
    expect(good.get("a.in")?.signals).toEqual({ "page-wording": "warning" });
  });

  it("saves standings, marks scams as online or not, and counts the round", async () => {
    const { store, state } = memoryStore();
    await store.listKnownScams([{ host: "bad.example.com", name: "bad", source: "t", category: "phishing" }]);
    const queue = [item("bad.example.com", "listed"), item("pune.gov.in", "new"), item("odd.in", "new"), item("notreached.in", "new")];
    const round = await recordRound(store, queue, [result("bad.example.com"), result("pune.gov.in"), result("odd.in", { verdict: "suspicious", risk_score: 50 })], NOW);
    expect(round).toMatchObject({ opened: 3, answered: 3, newSites: 2, scamsOpened: 1, scamsOnline: 1, totals: { checked: 3, trusted: 1, flagged: 1, scams: 1 } });
    expect(state.siteScans.get("pune.gov.in")).toMatchObject({ standing: "trusted", scans: 1 });
    expect(state.siteScans.has("bad.example.com")).toBe(false);
    expect(state.siteScans.has("notreached.in")).toBe(false);
    expect(summary(round, false)).not.toMatch(/\.in\b/);
    await recordRound(store, [item("pune.gov.in", "again")], [result("pune.gov.in")], NOW);
    expect(state.siteScans.get("pune.gov.in")).toMatchObject({ scans: 2, first_scanned: NOW.toISOString() });
  });
});

describe("a round where nothing was opened", () => {
  it("fails instead of looking like a quiet success", async () => {
    const queue: QueueItem[] = [{ host: "a.in", reason: "new", country: "in", kind: "general", source: "x", longUsed: false }];
    await expect(recordRound(memoryStore().store, queue, [{ tried: 1, rows: [] }])).rejects.toThrow(/no usable result/);
  });
});

describe("the fact-check feed", () => {
  it("is read one entry at a time, wherever the pieces are cut", async () => {
    const elements = [{ item: [{ url: "a", note: 'brace } and "quote" \\' }] }, { item: [], text: "धोखा {" }];
    const bytes = Buffer.from(JSON.stringify({ "@type": "DataFeed", dataFeedElement: elements, end: 1 }, null, 2));
    for (const size of [1, 7, 10_000]) {
      const pieces = Array.from({ length: Math.ceil(bytes.length / size) }, (_, i) => bytes.subarray(i * size, (i + 1) * size));
      const read = [];
      for await (const element of feedElements(pieces)) read.push(element);
      expect(read).toEqual(elements);
    }
    await expect((async () => { for await (const _ of feedElements([bytes.subarray(0, 40)])); })()).rejects.toThrow(/cut short/);
  });
});
