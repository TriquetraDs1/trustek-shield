// @vitest-environment node
import { describe, expect, it } from "vitest";
import { choose, hostFromLine, today, type Candidate } from "../../scripts/agent/list-scams";
import { knownScamSignal } from "../../supabase/functions/_shared/scan/checks/known-scams.ts";
import { buildScamIndex, lookUpScamIndex } from "../../supabase/functions/_shared/scan/scam-index.ts";
import { parseTarget } from "../../supabase/functions/_shared/scan/url.ts";
import { memoryStore } from "../../supabase/functions/_shared/store.ts";

describe("daily agent lists", () => {
  it("reads hosts from every list format", () => {
    expect(hostFromLine("0.0.0.0 bet-big.casino")).toBe("bet-big.casino");
    expect(hostFromLine("https://www.paypa1-login.com/secure?x=1")).toBe("paypa1-login.com");
    expect(hostFromLine("sbi-kyc-update.xyz")).toBe("sbi-kyc-update.xyz");
    expect(hostFromLine("# comment")).toBeNull();
    expect(hostFromLine("0.0.0.0 localhost")).toBeNull();
    expect(hostFromLine("")).toBeNull();
  });

  it("takes new addresses first and mixes the kinds", () => {
    const make = (n: number, category: Candidate["category"], isNew: boolean) =>
      Array.from({ length: n }, (_, i) => ({ host: `${category}${i}${isNew ? "n" : "o"}.example`, name: "x", source: "test", category, isNew }));
    const picked = choose([...make(100, "phishing", true), ...make(100, "betting", true), ...make(100, "phishing", false)], 150);
    expect(picked.every((c) => c.isNew)).toBe(true);
    expect(picked.filter((c) => c.category === "betting").length).toBeGreaterThan(40);
    expect(picked.filter((c) => c.category === "phishing").length).toBeGreaterThan(80);
  });

  it("fills free room, then swaps only a few, and refreshes every saved address in 15 days", () => {
    const make = (n: number, isNew: boolean): Candidate[] => Array.from({ length: n }, (_, i) => ({ host: `${isNew ? "new" : "old"}${i}.example`, name: "x", source: "test", category: "phishing", isNew }));
    const all = [...make(20_000, true), ...make(3000, false)];
    const fresh = (saved: number) => today(all, saved, 50_000, 300_000, 1).filter((c) => c.isNew).length;
    expect(fresh(100_000)).toBe(20_000);
    expect(fresh(288_000)).toBe(12_000);
    expect(fresh(300_000)).toBe(5000);
    const refreshed = Array.from({ length: 15 }, (_, day) => today(all, 300_000, 50_000, 300_000, day).filter((c) => !c.isNew).map((c) => c.host));
    expect(refreshed.flat().length).toBe(3000);
    expect(new Set(refreshed.flat()).size).toBe(3000);
    expect(Math.max(...refreshed.map((r) => r.length))).toBeLessThan(400);
  });
});

describe("betting listings", () => {
  it("say betting, not scam, and never match by similar name", async () => {
    const { store } = memoryStore();
    await store.listKnownScams([{ host: "royal-cricket-betting.com", name: "royal-cricket-betting", source: "Block List Project", category: "betting" }]);
    const exact = await knownScamSignal(store, parseTarget("royal-cricket-betting.com"));
    expect(exact[0].label).toBe("Listed as a betting or gambling site");
    expect(await knownScamSignal(store, parseTarget("royal-cricket-bettings.com"))).toEqual([]);
  });

  it("forgets addresses no list shows any more, and keeps the table under its limit", async () => {
    const { store } = memoryStore();
    await store.listKnownScams(Array.from({ length: 10 }, (_, i) => ({ host: `s${i}.example`, name: `s${i}`, source: "t", category: "phishing" as const })));
    expect(await store.pruneKnownScams(30, 4)).toBe(4);
  });
});

describe("the short list of every listed address", () => {
  it("recognises exactly the listed addresses, with their kind", async () => {
    const { store } = memoryStore();
    const rows = Array.from({ length: 3000 }, (_, i) => ({ host: `scam-${i}.top`, category: (["phishing", "scam", "fraud", "betting"] as const)[i % 4] }));
    await store.saveScamIndex(await buildScamIndex(rows));
    const look = (host: string) => lookUpScamIndex((part) => store.scamIndexPart(part), host);
    expect(await Promise.all(rows.slice(0, 200).map((r) => look(r.host)))).toEqual(rows.slice(0, 200).map((r) => r.category));
    expect((await Promise.all(Array.from({ length: 500 }, (_, i) => look(`shop-${i}.in`)))).filter(Boolean)).toEqual([]);
  });

  it("warns about an address the detailed list had no room for", async () => {
    const { store } = memoryStore();
    await store.saveScamIndex(await buildScamIndex([{ host: "win-prize.top", category: "scam" }, { host: "bet-now.in", category: "betting" }]));
    const check = async (url: string) => (await knownScamSignal(store, parseTarget(url)))[0];
    expect(await check("https://www.win-prize.top/x")).toMatchObject({ status: "warning", weight: 60, summary: "This address is on a public list of scam sites." });
    expect(await check("bet-now.in")).toMatchObject({ weight: 40, details: { category: "betting" } });
    expect(await check("other.top")).toBeUndefined();
  });
});
