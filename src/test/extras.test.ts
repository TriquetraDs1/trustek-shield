// @vitest-environment node
import { describe, expect, it } from "vitest";
import { runScan } from "../../supabase/functions/_shared/scan/index.ts";
import { faviconSignal, faviconUrl, sha256Hex } from "../../supabase/functions/_shared/scan/checks/favicon.ts";
import { renderPage, visualSignal } from "../../supabase/functions/_shared/scan/checks/visual.ts";
import { reportKey } from "../../supabase/functions/_shared/scan/community-key.ts";
import { features, predict, train, type TrainedModel } from "../../supabase/functions/_shared/scan/model.ts";
import { analyzeText } from "../../supabase/functions/_shared/scan/text.ts";
import { hammingDistance, hexToSigned64, memoryStore, signed64ToHex } from "../../supabase/functions/_shared/store.ts";
import { dHash } from "../../supabase/functions/_shared/news/dhash.ts";
import { runNewsCheck } from "../../supabase/functions/_shared/news/index.ts";
import { isDevanagari, keywords, sentences } from "../../supabase/functions/_shared/news/text.ts";
import { candidatesFrom } from "../../scripts/watch/ct-watch.ts";
import { fit, fromFeedback } from "../../scripts/train/train-website-model.ts";
import type { Signal } from "../../supabase/functions/_shared/scan/types.ts";

const NOW = new Date("2026-12-19T00:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86400000).toISOString();
type Route = (url: string, init?: RequestInit) => Response | Promise<Response>;
function fakeFetch(routes: Record<string, Route>) {
  return async (url: string, init?: RequestInit) => {
    const key = Object.keys(routes).find((prefix) => url.startsWith(prefix));
    if (!key) throw new TypeError(`fetch failed: no route for ${url}`);
    return routes[key](url, init);
  };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const html = (body: string) => new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
const dns = () => json({ Status: 0, Answer: [{ name: "x", type: 1, data: "203.0.113.7" }] });

/** An ordinary, established-looking site, so only the check under test matters. */
const quietSite = (host: string, extra: Record<string, Route> = {}) =>
  fakeFetch({
    ...extra,
    "https://dns.google/resolve": dns,
    "https://rdap.org/domain/": () => json({ events: [{ eventAction: "registration", eventDate: daysAgo(4000) }] }),
    "https://crt.sh/": () => json([{ not_before: daysAgo(60).slice(0, 19), issuer_name: "C=US, O=DigiCert Inc, CN=x" }]),
    [`https://${host}/`]: () => html("<title>Shop</title><p>Welcome to our shop. We sell handmade goods.</p>"),
  });

describe("database helpers", () => {
  it("stores 64-bit hashes as signed bigints and back", () => {
    for (const hex of ["0000000000000000", "ffffffffffffffff", "8000000000000001", "0123456789abcdef"]) {
      expect(signed64ToHex(hexToSigned64(hex))).toBe(hex);
    }
    expect(hexToSigned64("ffffffffffffffff")).toBe("-1");
    expect(hammingDistance("00000000000000ff", "0000000000000000")).toBe(8);
  });
});

describe("community blocklist", () => {
  it("blocks reviewed sites and warns about unreviewed reports and certificate-log finds", async () => {
    const { store } = memoryStore({
      blocklist: [
        { domain: "bad-shop.com", status: "confirmed", source: "manual", reason: "Took payments, never delivered", reporters: 0, first_seen: daysAgo(10) },
        { domain: "new-shop.com", status: "pending", source: "ct_log", reason: "lookalike", reporters: 0, first_seen: daysAgo(1) },
      ],
    });
    const confirmed = await runScan("bad-shop.com", {}, { fetch: quietSite("bad-shop.com"), now: () => NOW, store });
    expect(confirmed.signals.find((s) => s.id === "community")?.status).toBe("danger");
    expect(confirmed.verdict).toBe("dangerous");

    const ct = await runScan("new-shop.com", {}, { fetch: quietSite("new-shop.com"), now: () => NOW, store });
    expect(ct.signals.find((s) => s.id === "community")?.status).toBe("warning");

    for (const reporter of ["a", "b", "c"]) await store.addReport({ url: "https://odd-shop.com/", domain: "odd-shop.com", kind: "scam", note: null, reporter });
    await store.addReport({ url: "https://odd-shop.com/", domain: "odd-shop.com", kind: "scam", note: null, reporter: "c" });
    const reported = await runScan("odd-shop.com", {}, { fetch: quietSite("odd-shop.com"), now: () => NOW, store });
    const signal = reported.signals.find((s) => s.id === "community")!;
    expect(signal.status).toBe("warning");
    expect(signal.summary).toMatch(/^3 people/);

    const clean = await runScan("fine-shop.com", {}, { fetch: quietSite("fine-shop.com"), now: () => NOW, store });
    expect(clean.signals.find((s) => s.id === "community")?.status).toBe("ok");
    const noDb = await runScan("fine-shop.com", {}, { fetch: quietSite("fine-shop.com"), now: () => NOW });
    expect(noDb.signals.find((s) => s.id === "community")?.status).toBe("skipped");
  });

  it("files reports under the right name and refuses official brand domains", () => {
    expect(reportKey("https://paypal-login.vercel.app/x?token=secret")).toEqual({ domain: "paypal-login.vercel.app", url: "https://paypal-login.vercel.app/x" });
    expect(reportKey("login.bad-shop.com")).toMatchObject({ domain: "bad-shop.com" });
    expect(reportKey("onlinesbi.sbi")).toHaveProperty("error");
    expect(reportKey("docs.google.com/forms/d/abc/viewform")).toHaveProperty("error");
  });
});

describe("certificate-log watch", () => {
  it("picks new lookalike names and skips old, official and harmless ones", () => {
    const entries = [
      { name_value: "*.paypal-secure-login.com\npaypal-secure-login.com", entry_timestamp: daysAgo(0.1).slice(0, 23), issuer_name: "C=US, O=Let's Encrypt, CN=R11" },
      { name_value: "sbi-kyc-update.in", entry_timestamp: daysAgo(0.1).slice(0, 23), issuer_name: "C=US, O=Google Trust Services, CN=WE1" },
      { name_value: "www.paypal.com", entry_timestamp: daysAgo(0.1).slice(0, 23), issuer_name: "O=DigiCert" },
      { name_value: "paypal-old-scam.com", entry_timestamp: daysAgo(5).slice(0, 23), issuer_name: "O=x" },
      { name_value: "mypaypalreceipts-blog.com", entry_timestamp: daysAgo(0.1).slice(0, 23), issuer_name: "O=x" },
    ];
    const found = candidatesFrom(entries, new Date(NOW.getTime() - 6 * 3600_000));
    expect([...found.keys()].sort()).toEqual(["paypal-secure-login.com", "sbi-kyc-update.in"]);
    expect(found.get("paypal-secure-login.com")).toMatch(/Let's Encrypt/);
  });
});

describe("favicon and visual matching", () => {
  const icon = new Uint8Array([0, 0, 1, 0, 1, 0, 16, 16, 9, 9, 9]);

  it("finds the declared icon", () => {
    expect(faviconUrl('<link rel="shortcut icon" href="/img/fav.png">', "https://a.com/x/y")).toBe("https://a.com/img/fav.png");
    expect(faviconUrl("<p>no icon</p>", "https://a.com/x")).toBe("https://a.com/favicon.ico");
  });

  it("flags a copied brand icon on someone else's domain", async () => {
    const refs = { [await sha256Hex(icon)]: "paypal" };
    const fetch = fakeFetch({ "https://dns.google/resolve": dns, "https://": () => new Response(icon) });
    const copied = await faviconSignal(fetch, "", "https://secure-account-help.com/", "secure-account-help.com", refs);
    expect(copied?.status).toBe("danger");
    expect(copied?.summary).toMatch(/PayPal/);
    const real = await faviconSignal(fetch, "", "https://www.paypal.com/", "paypal.com", refs);
    expect(real?.status).toBe("ok");
    expect(await faviconSignal(fetch, "", "https://a.com/", "a.com", {})).toBeNull();
  });

  it("flags a page that looks like a real login page", async () => {
    const refs = [{ brand: "hdfc", url: "https://netbanking.hdfcbank.com/", hash: "f0f0f0f0aaaa5555" }];
    expect(visualSignal({ hash: "f0f0f0f0aaaa5557", finalUrl: "" }, "hdfc-netbank.co", refs).status).toBe("danger");
    expect(visualSignal({ hash: "f0f0f0f0aaaa5557", finalUrl: "" }, "hdfcbank.com", refs).status).toBe("ok");
    expect(visualSignal({ hash: "0f0f0f0f5555aaaa", finalUrl: "" }, "x.com", refs).status).toBe("ok");

    const worker = fakeFetch({ "https://shots.example.workers.dev": (_u, init) => json({ hash: "f0f0f0f0aaaa5557", finalUrl: JSON.parse(String(init?.body)).url }) });
    const env = { SCREENSHOT_WORKER_URL: "https://shots.example.workers.dev", SCREENSHOT_WORKER_SECRET: "s" };
    expect((await renderPage(worker, env, "https://a.com/")).hash).toBe("f0f0f0f0aaaa5557");
    const quota = fakeFetch({ "https://shots": () => json({ error: "limit" }, 429) });
    await expect(renderPage(quota, env, "https://a.com/")).rejects.toThrow(/quota/);
  });
});

describe("scoring model", () => {
  const signal = (id: string, status: Signal["status"]): Signal => ({ id, status, category: "content", label: id, summary: "" });
  const phishing = () => [signal("lookalike", "warning"), signal("domain-age", Math.random() > 0.3 ? "warning" : "ok"), signal("forms", "warning")];
  const benign = () => [signal("lookalike", "ok"), signal("domain-age", Math.random() > 0.9 ? "warning" : "ok"), signal("forms", Math.random() > 0.8 ? "warning" : "ok")];

  it("learns which findings predict phishing", () => {
    const samples = [...Array.from({ length: 60 }, () => ({ x: features(phishing()), y: 1 as const })), ...Array.from({ length: 60 }, () => ({ x: features(benign()), y: 0 as const }))];
    const fitted = train(samples);
    const model: TrainedModel = { ...fitted, version: "t", trainedAt: "", threshold: 0.5, metrics: {} as TrainedModel["metrics"] };
    expect(predict(model, features(phishing()))).toBeGreaterThan(0.7);
    expect(predict(model, features([signal("lookalike", "ok"), signal("domain-age", "ok"), signal("forms", "ok")]))).toBeLessThan(0.3);
  });

  it("only raises a verdict when switched on", async () => {
    const model: TrainedModel = { features: ["page-content:ok"], weights: [5], bias: 0, version: "t1", trainedAt: "", threshold: 0.9, metrics: {} as TrainedModel["metrics"] };
    const shadow = await runScan("fine-shop.com", {}, { fetch: quietSite("fine-shop.com"), now: () => NOW, model });
    expect(shadow.model?.phishingProbability).toBeGreaterThan(0.9);
    expect(shadow.model?.usedForVerdict).toBe(false);
    expect(shadow.verdict).not.toBe("suspicious");
    const live = await runScan("fine-shop.com", { USE_MODEL: "1" }, { fetch: quietSite("fine-shop.com"), now: () => NOW, model });
    expect(live.verdict).toBe("suspicious");
    const none = await runScan("fine-shop.com", {}, { fetch: quietSite("fine-shop.com"), now: () => NOW, model: null });
    expect(none.model).toBeNull();
  });

  it("turns user answers into labels and refuses to ship a model with too little data", () => {
    const rows = fromFeedback([
      { tool: "website", subject: "a.com", verdict: "no_red_flags", correct: false, signals: {}, version: "", reporter: "r1" },
      { tool: "website", subject: "a.com", verdict: "no_red_flags", correct: false, signals: {}, version: "", reporter: "r1" },
      { tool: "website", subject: "b.com", verdict: "dangerous", correct: false, signals: {}, version: "", reporter: "r2" },
      { tool: "website", subject: "c.com", verdict: "suspicious", correct: true, signals: {}, version: "", reporter: "r3" },
    ]);
    expect(rows.map((r) => [r.key, r.y])).toEqual([["a.com", 1], ["b.com", 0], ["c.com", 1]]);
    expect(fit(rows).ok).toBe(false);
  });
});

describe("image fingerprints", () => {
  const image = (w: number, h: number, f: (x: number, y: number) => number) => {
    const gray = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) gray[y * w + x] = Math.max(0, Math.min(255, Math.round(f(x, y))));
    return gray;
  };
  const scene = (x: number, y: number) => 128 + 100 * Math.sin(x / 23) * Math.cos(y / 31) + (x > 120 && y < 90 ? 40 : 0);

  it("matches re-saved copies and tells different pictures apart", () => {
    const original = dHash(image(256, 256, scene), 256, 256);
    const brighter = dHash(image(256, 256, (x, y) => scene(x, y) * 0.9 + 15), 256, 256);
    const smaller = dHash(image(128, 128, (x, y) => scene(x * 2, y * 2)), 128, 128);
    const other = dHash(image(256, 256, (x, y) => 128 + 100 * Math.cos(x / 9 + y / 13)), 256, 256);
    expect(hammingDistance(original, brighter)).toBeLessThanOrEqual(4);
    expect(hammingDistance(original, smaller)).toBeLessThanOrEqual(6);
    expect(hammingDistance(original, other)).toBeGreaterThan(16);
  });
});

describe("Hindi support", () => {
  it("keeps Hindi words whole and splits Hindi sentences", () => {
    expect(isDevanagari("सरकार ने नया नियम लागू किया")).toBe(true);
    expect(isDevanagari("Government announces new rule")).toBe(false);
    const words = keywords("सरकार ने 1 जनवरी से सभी एटीएम बंद करने की घोषणा की");
    expect(words).toEqual(expect.arrayContaining(["सरकार", "जनवरी", "एटीएम", "घोषणा"]));
    expect(words).not.toContain("की");
    expect(sentences("सरकार ने सभी एटीएम बंद करने की घोषणा की है। यह संदेश सभी को भेजें ताकि लोग सतर्क रहें।")).toHaveLength(2);
  });

  it("spots Hindi scam messages", () => {
    const findings = analyzeText("प्रिय ग्राहक, आपका खाता बंद हो जाएगा। तुरंत केवाईसी अपडेट करें और ओटीपी बताएं।");
    expect(findings.map((f) => f.id)).toEqual(expect.arrayContaining(["urgency", "account-threat", "credential-request"]));
  });

  it("checks Hindi forwards in Hindi", async () => {
    const seen: string[] = [];
    const fetch = fakeFetch({
      "https://factchecktools.googleapis.com/": (url) => (seen.push(url), json({})),
      "https://api.gdeltproject.org/": (url) => (seen.push(url), json({ articles: [] })),
    });
    const report = await runNewsCheck(
      { text: "बड़ा खुलासा!! सरकार 1 जनवरी से सभी एटीएम 10 दिन के लिए बंद करेगी। यह संदेश सबको भेजें और ज्यादा से ज्यादा शेयर करें।" },
      { FACTCHECK_API_KEY: "k" },
      { fetch, now: () => NOW },
    );
    expect(report.language).toBe("hi");
    expect(report.signals.map((s) => s.id)).toEqual(expect.arrayContaining(["chain-message", "clickbait"]));
    expect(seen.some((u) => u.includes("languageCode=hi"))).toBe(true);
    expect(seen.some((u) => decodeURIComponent(u).includes("sourcelang:hindi"))).toBe(true);
  });
});

describe("News check archive matching", () => {
  // Stand-in for gte-small: bag-of-words vectors, so the same words mean the same meaning.
  const embed = async (text: string) => {
    const v = new Array(64).fill(0);
    for (const w of text.toLowerCase().match(/[a-z]+/g) ?? []) v[[...w].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 64, 7)] += 1;
    return v;
  };
  const gdelt = fakeFetch({ "https://api.gdeltproject.org/": () => json({ articles: [] }), "https://factchecktools.googleapis.com/": () => json({}) });

  it("finds a stored fact-check by meaning, even without the Fact Check API", async () => {
    const claim = "Government will shut down all ATMs for ten days";
    const { store } = memoryStore({
      factChecks: [{ claim, claimant: null, publisher: "PIB Fact Check", publisher_site: "pib.gov.in", url: "https://pib.gov.in/fc/1", title: null, rating: "false", rating_text: "Fake", review_date: null, language: "en", embedding: await embed(claim) }],
    });
    const report = await runNewsCheck({ text: "URGENT: Government will shut down all ATMs for ten days." }, {}, { fetch: gdelt, now: () => NOW, store, embed });
    expect(report.verdict).toBe("rated_false");
    expect(report.factChecks[0].publisher).toBe("PIB Fact Check");
  });

  it("shows a near-miss as a similar claim, without letting it decide the verdict", async () => {
    const claim = "Video shows flooded railway station in Mumbai after heavy rain";
    const pasted = "Railway station in Chennai flooded after heavy rain this week";
    const { store } = memoryStore({
      factChecks: [{ claim, claimant: null, publisher: "Alt News", publisher_site: "altnews.in", url: "https://altnews.in/1", title: null, rating: "false", rating_text: "False", review_date: null, language: "en", embedding: await embed(claim) }],
    });
    store.matchFactChecks = async () => [{ claim, claimant: null, publisher: "Alt News", publisher_site: "altnews.in", url: "https://altnews.in/1", title: null, rating: "false", rating_text: "False", review_date: null, language: "en", similarity: 0.89 }];
    const report = await runNewsCheck({ text: pasted }, {}, { fetch: gdelt, now: () => NOW, store, embed });
    expect(report.factChecks[0]).toMatchObject({ publisher: "Alt News", close: true });
    expect(report.verdict).not.toMatch(/^rated_/);
    expect(report.signals.find((s) => s.id === "fact-checks")).toMatchObject({ status: "info", summary: expect.stringContaining("Alt News rated a similar one") });
  });

  it("recognises a debunked image from its fingerprint alone", async () => {
    const { store } = memoryStore({ images: [{ hash: "f0e1d2c3b4a59687", distance: 0, label: "Old flood photo shared as new", source_url: "https://altnews.in/x", publisher: "Alt News", rating: "false" }] });
    const report = await runNewsCheck({ imageHash: "f0e1d2c3b4a59686" }, {}, { fetch: gdelt, now: () => NOW, store });
    expect(report.signals.find((s) => s.id === "image-match")?.status).toBe("danger");
    expect(report.verdict).toBe("rated_false");
    await expect(runNewsCheck({ imageHash: "nothex" }, {}, { fetch: gdelt, now: () => NOW, store })).rejects.toThrow();
  });
});
