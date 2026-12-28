// @vitest-environment node
import { describe, expect, it } from "vitest";
import { shareId, signReport, verifyReport } from "../../supabase/functions/_shared/sign.ts";
import { KINDS } from "../../scripts/agent/scams/types";
import { buildAlerts, defang } from "../../supabase/functions/_shared/site/alerts.ts";
import { adviceFor, buildScams } from "../../supabase/functions/_shared/site/scams.ts";
import type { ScamFindingRow } from "../../supabase/functions/_shared/store.ts";
import { computeAccuracy } from "../../supabase/functions/_shared/site/accuracy.ts";
import { quickCheck } from "../../supabase/functions/_shared/site/quick.ts";
import { runAutoCheck } from "../../supabase/functions/_shared/message/index.ts";
import { formatReply, welcome } from "../../supabase/functions/_shared/bots/reply.ts";
import { isGreeting, telegramImage, telegramText } from "../../supabase/functions/_shared/bots/telegram.ts";
import { score, serviceStatus, summarize } from "../../supabase/functions/_shared/scan/index.ts";
import { popularitySignal } from "../../supabase/functions/_shared/scan/checks/popularity.ts";
import { memoryStore } from "../../supabase/functions/_shared/store.ts";
import { parseTranco } from "../../scripts/sync/tranco.ts";
import {  candidatesFrom } from "../../scripts/watch/ct-watch.ts";
import { alertEmail, candidates, findNew } from "../../scripts/watch/brand-watch.ts";
import { looksLikeNews } from "../lib/scan/news-hint.ts";
import type { Signal } from "../../supabase/functions/_shared/scan/types.ts";

describe("signed reports", () => {
  it("accepts a report as made and rejects any change", async () => {
    const report = await signReport({ verdict: "dangerous", riskScore: 90, url: "https://sbi-kyc.top/" }, "secret");
    expect(await verifyReport(report, "secret")).toBe(true);
    expect(await verifyReport({ ...report, verdict: "no_red_flags" }, "secret")).toBe(false);
    expect(await verifyReport(report, "other-secret")).toBe(false);
    expect(await verifyReport({ verdict: "dangerous" }, "secret")).toBe(false);
    // Survives a trip through JSON, as it does when the browser sends it back.
    expect(await verifyReport(JSON.parse(JSON.stringify(report)), "secret")).toBe(true);
  });
  it("makes short random ids", () => {
    const ids = new Set(Array.from({ length: 200 }, shareId));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9]{10}$/);
  });
});

describe("Website check verdicts and summary", () => {
  const sig = (id: string, category: Signal["category"], status: Signal["status"], weight = 0): Signal => ({ id, category, status, weight, label: id, summary: id });
  it("doesn't give up when one outside service fails", () => {
    const signals = [sig("google-threats", "reputation", "error"), sig("domain-age", "domain", "ok"), sig("dns-resolves", "domain", "ok"), sig("lookalike", "address", "ok"), sig("page", "connection", "error"), sig("urlhaus", "reputation", "skipped")];
    const result = score(signals);
    expect(result.verdict).toBe("no_red_flags");
    expect(result.headline).toContain("2 checks couldn't run");
  });
  it("still says incomplete when most checks fail", () => {
    expect(score([sig("google-threats", "reputation", "error"), sig("domain-age", "domain", "error"), sig("page", "connection", "error"), sig("lookalike", "address", "ok")]).verdict).toBe("incomplete");
  });
  it("writes three lines and lists which services answered", () => {
    const signals = [sig("lookalike", "address", "danger", 60), sig("google-threats", "reputation", "skipped"), sig("domain-age", "domain", "ok"), sig("certificate-history", "connection", "error")];
    expect(summarize("suspicious", signals)).toHaveLength(3);
    expect(summarize("suspicious", signals)[1]).toContain("lookalike");
    expect(serviceStatus(signals)).toEqual([
      { name: "Google threat lists", status: "not_set_up" },
      { name: "Domain registry (RDAP)", status: "answered" },
      { name: "Certificate logs", status: "failed" },
    ]);
  });
});

describe("popularity", () => {
  it("notes popular sites, but never for pages on free hosting", async () => {
    const { store } = memoryStore({ popular: { "amazon.in": 120 } });
    expect((await popularitySignal(store, "amazon.in", null))[0]).toMatchObject({ status: "ok" });
    expect((await popularitySignal(store, "new-shop.in", null))[0]).toMatchObject({ status: "info", weight: 0 });
    expect(await popularitySignal(store, "vercel.app", "Vercel")).toEqual([]);
  });
  it("parses the Tranco CSV", () => {
    expect(parseTranco("1,google.com\n2,Facebook.com\r\nbad\n3,", 10)).toEqual([{ domain: "google.com", rank: 1 }, { domain: "facebook.com", rank: 2 }]);
  });
});

describe("scam alerts and accuracy", () => {
  it("compares this week with last week and defangs domains", () => {
    const now = new Date("2026-12-21T00:00:00Z");
    const alerts = buildAlerts(
      [{ day: "2026-12-20", category: "kyc-update", hits: 5 }, { day: "2026-12-10", category: "kyc-update", hits: 2 }, { day: "2026-12-19", category: "unknown", hits: 9 }],
      [{ domain: "sbi-kyc.top", status: "confirmed", source: "community", reason: null, reporters: 3, first_seen: "2026-12-18T00:00:00Z" }],
      now,
    );
    expect(alerts.trends).toEqual([expect.objectContaining({ id: "kyc-update", thisWeek: 5, lastWeek: 2 })]);
    expect(alerts.domains[0]).toMatchObject({ domain: "sbi-kyc[.]top" });
    // Name matches nobody has reviewed are never published.
    const found = { domain: "fedex-parcel.top", status: "pending" as const, source: "ct_log" as const, reason: null, reporters: 0, first_seen: "2026-12-20T00:00:00Z" };
    expect(buildAlerts([], [found, { ...found, domain: "fedex.in", status: "confirmed" }], now).domains).toEqual([]);
    expect(defang("a.b.c")).toBe("a[.]b[.]c");
  });
  it("computes catch and false-alarm rates", () => {
    const sample = (label: "phishing" | "benign", verdict: string, run_date = "2026-12-15") => ({ input: "x", label, source: null, verdict, risk_score: 0, signals: {}, run_date });
    const acc = computeAccuracy([sample("phishing", "dangerous"), sample("phishing", "no_red_flags"), sample("benign", "no_red_flags"), sample("benign", "suspicious"), sample("benign", "error")], 90);
    expect(acc.phishing).toEqual({ tested: 2, caught: 1, rate: 50 });
    expect(acc.real).toEqual({ tested: 2, falseAlarms: 1, rate: 50 });
    expect(acc.byWeek).toHaveLength(1);
  });
});

describe("scams going around page", () => {
  const row = (over: Partial<ScamFindingRow>): ScamFindingRow => ({
    kind: "parcel", title: "Fake parcel", status: "confirmed", summary: "Written by us.", publishers: 2, official: false, trustek_type: "parcel", lures_tried: 0, lures_caught: 0,
    evidence: [{ publisher: "NDTV", url: "https://www.ndtv.com/a", published: "2026-12-20T10:00:00Z", title: "Ravi Kumar held", quotes: ["Ravi Kumar said"], how: "Model words" }],
    objections: [{ id: "research-genuine-lookalike", severity: "note", text: "Real couriers text too." }],
    last_seen: "2026-12-20T10:00:00Z", updated_at: "2026-12-24T00:00:00Z", ...over,
  });
  it("shows sources without headlines, quotes or the model's words", () => {
    const { confirmed, updatedAt } = buildScams([row({})]);
    expect(confirmed[0]).toMatchObject({ how: "Written by us.", lookalike: "Real couriers text too.", recognised: true, reports: [{ publisher: "NDTV", url: "https://www.ndtv.com/a", date: "2026-12-20" }] });
    expect(JSON.stringify(confirmed)).not.toMatch(/Ravi|Model words/);
    expect(updatedAt).toBe("2026-12-24T00:00:00Z");
    expect(buildScams([row({ objections: [], summary: "From the model." })]).confirmed[0].how).toBeNull();
  });
  it("only links to web pages, and lists the newest first", () => {
    const { watch } = buildScams([row({ status: "watch", kind: "loan", last_seen: null, evidence: [{ publisher: "X", url: "javascript:alert(1)" }] }), row({ status: "watch" })]);
    expect(watch.map((s) => s.id)).toEqual(["parcel", "loan"]);
    expect(watch[1].reports).toEqual([]);
  });
  it("has advice for every kind the agents know", () => {
    for (const [kind, { trustek }] of Object.entries(KINDS)) expect(adviceFor(kind, trustek), kind).toBeTruthy();
  });
});

describe("extension quick check", () => {
  const offline = async () => {
    throw new TypeError("offline");
  };
  it("warns about blocklisted and lookalike domains", async () => {
    const { store } = memoryStore({ blocklist: [{ domain: "sbi-kyc.top", status: "confirmed", source: "community", reason: "fake KYC", reporters: 4, first_seen: "2026-12-01T00:00:00Z" }] });
    expect((await quickCheck("sbi-kyc.top", {}, { fetch: offline, store })).status).toBe("danger");
    expect((await quickCheck("paypa1-login.com", {}, { fetch: offline, store })).status).toBe("danger");
    expect((await quickCheck("wikipedia.org", {}, { fetch: offline, store })).status).toBe("ok");
  });
});

describe("Google's credit", () => {
  const listed = async (url: string) => {
    if (url.startsWith("https://safebrowsing.googleapis.com/")) return new Response(JSON.stringify({ threats: [{ url: "old-shop.com/", threatTypes: ["SOCIAL_ENGINEERING"] }], cacheDuration: "300s" }));
    throw new TypeError("offline");
  };
  const env = { SAFE_BROWSING_API_KEY: "k" };
  const credit = "Advisory provided by Google";

  it("reaches the browser extension", async () => {
    const result = await quickCheck("old-shop.com", env, { fetch: listed, store: memoryStore().store });
    expect(result).toMatchObject({ status: "danger", advisory: { text: credit } });
  });
  it("reaches message reports and bot replies, for a single link and for a link in a message", async () => {
    for (const text of ["https://old-shop.com/", "Hello, see https://old-shop.com/ for the photos"]) {
      const report = await runAutoCheck(text, env, { fetch: listed });
      expect(report.links[0].advisory?.text).toBe(credit);
      expect(formatReply(report, null)).toContain(`${credit}: https://`);
    }
  });
  it("is left out when the warning isn't Google's", async () => {
    const report = await runAutoCheck("https://paypa1-login.com/", {}, { fetch: listed });
    expect(formatReply(report, null)).not.toContain(credit);
  });
});

describe("bot reply", () => {
  it("is short, defangs links and points to 1930 for scams", () => {
    const text = formatReply(
      { kind: "message", verdict: "dangerous", riskScore: 90, headline: "", summary: ["Scam.", "Reasons.", "Advice."], signals: [], scamTypes: [], links: [{ url: "https://a.top/x", verdict: "dangerous", riskScore: 90, headline: "" }, { url: "https://b.top", verdict: "suspicious", riskScore: 40, headline: "" }], identifiers: [], checkedAt: "", durationMs: 0, version: "1" },
      "https://trustek-shield.pages.dev/r/abc",
    );
    expect(text).toContain("Likely dangerous");
    expect(text).toContain("a[.]top");
    expect(text).toContain("1930");
    expect(text).toContain("/r/abc");
  });
});

describe("brand protection", () => {
  it("finds lookalikes of a registered small business", () => {
    const since = new Date("2026-12-01T00:00:00Z");
    const brands = [{ name: "sharmasweets.in", keyword: "sharmasweets", domains: ["sharmasweets.in"] }];
    const found = candidatesFrom(
      [
        { name_value: "sharmasweets-offer.com\nwww.sharmasweets.in", entry_timestamp: "2026-12-10T00:00:00", issuer_name: "O=Let's Encrypt" },
        { name_value: "sharmaswe3ts.shop", entry_timestamp: "2026-12-11T00:00:00", issuer_name: "O=Let's Encrypt" },
        { name_value: "unrelated.in", entry_timestamp: "2026-12-11T00:00:00", issuer_name: "O=Let's Encrypt" },
      ],
      since,
      brands,
      "warning",
    );
    expect([...found.keys()].sort()).toEqual(["sharmaswe3ts.shop", "sharmasweets-offer.com"]);
    const email = alertEmail("sharmasweets.in", [{ brand: "sharmasweets.in", lookalike: "sharmasweets-offer.com", reason: null }]);
    expect(email.subject).toContain("1 new lookalike site");
    expect(email.text).toContain("sharmasweets-offer[.]com");
  });
});

describe("lookalike alerts for businesses", () => {
  const brand = { domain: "sharmasweets.in", label: "sharmasweets" };
  const now = new Date("2026-12-28T00:00:00Z");
  const web = (domains: Record<string, string>) => async (url: string) => {
    const u = new URL(url);
    if (u.hostname === "dns.google") return Response.json({ Status: 0, Answer: domains[u.searchParams.get("name")!] ? [{ name: "x", type: 2, data: "ns1.example." }] : [] });
    const date = domains[url.split("/").pop()!];
    return date ? Response.json({ events: [{ eventAction: "registration", eventDate: date }] }) : new Response("", { status: 404 });
  };

  it("guesses the names scammers use, never the real one", () => {
    const names = candidates(brand);
    for (const name of ["sharmasweets.com", "sharmasweet.in", "sharrmasweets.in", "sharmasweets-offer.in", "sharma5weets.shop", "shamrasweets.co.in"]) expect(names).toContain(name);
    expect(names).not.toContain("sharmasweets.in");
    expect(names.length).toBeLessThan(2500);
  });

  it("alerts about newly registered names only, guessed or on the new-domains list", async () => {
    const fetch = web({ "sharmasweets-offer.in": "2026-12-20T00:00:00Z", "sharmasweets.com": "2015-01-01T00:00:00Z", "sharmasweets-diwali-login.shop": "2026-12-26T00:00:00Z" });
    const { lookalikes, exist } = await findNew(fetch, brand, ["sharmasweets-diwali-login.shop", "ramplumbing.com"], 90, now);
    expect(lookalikes.map((l) => l.domain).sort()).toEqual(["sharmasweets-diwali-login.shop", "sharmasweets-offer.in"]);
    expect(exist).toBe(2);
  });

  it("fails when DNS is down, instead of reporting nothing found", async () => {
    await expect(findNew(async () => new Response("", { status: 502 }), brand, [], 90, now)).rejects.toThrow(/too few/);
  });
});

describe("news suggestion", () => {
  it("spots article links", () => {
    expect(looksLikeNews("https://www.thehindu.com/news/national/some-story/article12345.ece")).toBe(true);
    expect(looksLikeNews("https://timesofindia.indiatimes.com/india/story-name/articleshow/1234567.cms")).toBe(true);
    expect(looksLikeNews("https://dailytruth-news.live/2026/12/shocking-claim-about-something")).toBe(true);
    expect(looksLikeNews("https://sbi-kyc.top/login")).toBe(false);
    expect(looksLikeNews("https://www.amazon.in/")).toBe(false);
  });
});

describe("Telegram bot", () => {
  const chat = { id: 1 };
  it("reads addresses hidden behind linked words", () => {
    expect(telegramText({ chat, text: "Update KYC here", entities: [{ type: "text_link", url: "https://sbi-kyc.top/" }] })).toBe("Update KYC here\nhttps://sbi-kyc.top/");
    expect(telegramText({ chat, caption: "Pay now", caption_entities: [{ type: "bold" }] })).toBe("Pay now");
  });
  it("finds pictures sent as photos or files", () => {
    expect(telegramImage({ chat, photo: [{ file_id: "small" }, { file_id: "big" }] })?.fileId).toBe("big");
    expect(telegramImage({ chat, document: { file_id: "png", mime_type: "image/png" } })?.mime).toBe("image/png");
    expect(telegramImage({ chat, document: { file_id: "pdf", mime_type: "application/pdf" } })).toBeNull();
  });
  it("tells greetings from messages to check", () => {
    for (const text of ["/start", "/start site", "/help@TrustekBot", "Hi", "namaste "]) expect(isGreeting(text)).toBe(true);
    for (const text of ["hi sir your account is blocked", "/start your KYC now", "help me"]) expect(isGreeting(text)).toBe(false);
  });
  it("offers screenshots only when it can read them", () => {
    expect(welcome(true)).toContain("screenshot");
    expect(welcome(false)).not.toContain("screenshot");
  });
});
