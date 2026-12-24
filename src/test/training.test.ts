// @vitest-environment node
import { describe, expect, it } from "vitest";
import { matchScore, SEMANTIC_MATCH, semanticRelevance, wordOverlap } from "../../supabase/functions/_shared/news/semantic.ts";
import { normalizeRating } from "../../supabase/functions/_shared/news/factcheck.ts";
import { runReviewCheck } from "../../supabase/functions/_shared/reviews/index.ts";
import { readsLikeAi } from "../../supabase/functions/_shared/reviews/ai-text.ts";
import { detectLanguage, parseFeed } from "../../scripts/lib/claimreview.ts";
import { fromFeedback } from "../../scripts/train/train-review-model.ts";

describe("claim matching rule", () => {
  const url = "https://example.org/fact-check/1";
  it("needs shared content words, not just similar meaning", () => {
    const a = "Video shows PM Modi pushing away CM Yogi Adityanath";
    const b = "PM Narendra Modi pushed Yogi Adityanath away, viral video";
    const c = "Rahul Gandhi said Hanuman didn't set Lanka on fire";
    expect(wordOverlap(a, b)).toBeGreaterThan(0.5);
    expect(wordOverlap(a, c)).toBe(0);
    // A similarity of 0.93 alone (common between different claims about one person) isn't a match...
    expect(matchScore(0.93, a, { claim: c, url })).toBeLessThan(SEMANTIC_MATCH);
    expect(semanticRelevance(matchScore(0.93, a, { claim: c, url }))).toBeLessThan(0.5);
    // ...but the same similarity with most words shared is.
    expect(semanticRelevance(matchScore(0.93, a, { claim: b, url }))).toBeGreaterThanOrEqual(0.5);
  });

  it("reads the fact-check's web address for words its claim leaves out", () => {
    const pasted = "Birds behaving strangely before the Turkey earthquake";
    const claim = "Birds circling before the disaster";
    const named = "https://example.org/fact-check/birds-strangely-turkey-earthquake-fake";
    expect(matchScore(0.93, pasted, { claim, url: named })).toBeGreaterThan(matchScore(0.93, pasted, { claim, url }));
    // The word "fact-check" in an address is no evidence, and a broken address doesn't stop the check.
    expect(matchScore(0.9, "Fake fact check news", { claim, url: named })).toBeCloseTo(0.9);
    expect(matchScore(0.9, pasted, { claim, url: "https://example.org/%E0%A4" })).toBeGreaterThan(0.9);
  });

  it("understands ratings beyond plain true and false", () => {
    expect(normalizeRating("Four Pinocchios")).toBe("false");
    expect(normalizeRating("Needs Context")).toBe("misleading");
    expect(normalizeRating("Fact Crescendo Rating: True")).toBe("true");
    expect(normalizeRating("Falso")).toBe("false");
    expect(normalizeRating("Explainer")).toBe("unrated");
  });
});

describe("ClaimReview feed", () => {
  it("keeps English claims and maps ratings", () => {
    expect(detectLanguage("The video shows residents fighting with soldiers")).toBe("en");
    expect(detectLanguage("Ce post TikTok prétendant montrer le président")).toBe("other");
    expect(detectLanguage("मोदी ने योगी को धक्का दिया")).toBe("hi");
    const rows = parseFeed({
      dataFeedElement: [
        { item: [{ url: "https://factly.in/x", claimReviewed: "Video shows a flood in Chennai this week", author: { name: "FACTLY", url: "https://factly.in/" }, reviewRating: { alternateName: "FALSE" }, datePublished: "2026-12-17", itemReviewed: { appearance: [{ url: "https://x.com/a/status/1" }] } }] },
        { item: null },
      ],
    });
    expect(rows).toEqual([expect.objectContaining({ publisher: "FACTLY", publisher_site: "factly.in", rating: "false", language: "en", review_date: "2026-12-17", appearances: ["https://x.com/a/status/1"] })]);
  });
});

describe("Review check learning from answers", () => {
  it("turns 'was this right?' answers into labels, one per person and product", () => {
    const base = { tool: "reviews" as const, version: "1.0.0", signals: { duplicates: "danger" } };
    const rows = fromFeedback([
      { ...base, subject: "Earbuds", verdict: "coordinated", correct: true, reporter: "a" },
      { ...base, subject: "Earbuds", verdict: "coordinated", correct: false, reporter: "a" },
      { ...base, subject: "Cream", verdict: "no_unusual_patterns", correct: false, reporter: "b" },
      { ...base, subject: "Phone", verdict: "too_little", correct: true, reporter: "c" },
    ]);
    expect(rows.map((r) => [r.product, r.y, r.ruleFlagged])).toEqual([["Earbuds", 1, true], ["Cream", 1, false]]);
    expect(rows[0].x.get("duplicates:danger")).toBe(1);
  });
});

describe("AI-written reviews", () => {
  const ai = [
    "The polarized lenses are incredibly clear and block glare perfectly. Super lightweight and comfortable all day.",
    "The manual focus on this Rokinon is buttery smooth and the focus peaking on my Sony makes it a breeze to nail sharp shots. Corner sharpness wide open genuinely surprised me for the price. Solid build, no complaints at all.",
    "Grabbed this on Kindle for under three bucks and it was worth every penny. The trail drive scenes feel authentic, and the crew's dynamics kept me turning pages late into the night. If you want a solid western adventure that delivers on the genre's promises, this one won't disappoint.",
  ];
  // From the held-out part of the dataset, written by real buyers.
  const human = [
    "Pretty poor transfers. Maybe better than nothing, but still, they couldn't make the transfers look better? Very fuzzy.",
    "This is a very sturdy dufflebag, holds enough for a weekend getaway. End pockets are quite large.",
    "Put 2 of these in the new kitchen exhaust hood. Look great, good light color for the cook top.",
  ];

  it("spots them and leaves people's own words alone", () => {
    expect(ai.map((t) => readsLikeAi(t))).toEqual([true, true, true]);
    expect(human.map((t) => readsLikeAi(t))).toEqual([false, false, false]);
    expect(readsLikeAi("Nice product")).toBeNull();
    expect(readsLikeAi("बहुत अच्छा प्रोडक्ट है मैंने दो महीने इस्तेमाल किया और कोई दिक्कत नहीं आई अब तक")).toBeNull();
  });

  it("warns about a batch of them but doesn't flag a review for that alone", async () => {
    const report = await runReviewCheck({ reviews: [...ai, ...human].map((text) => ({ text, stars: 4 })) }, {}, { fetch: async () => new Response("") });
    expect(report.signals.find((s) => s.id === "ai-written")?.status).toBe("warning");
    expect(report.flagged).toHaveLength(0);
  });
});

describe("training burst", () => {
  it("gives every address to exactly one runner", async () => {
    const { inShard } = await import("../../scripts/agent/collect");
    for (const host of ["paypa1-login.example.com", "sbi.co.in", "a.b.c.d", "x"]) {
      const owners = Array.from({ length: 20 }, (_, i) => i).filter((i) => inShard(host, i, 20));
      expect(owners).toHaveLength(1);
    }
    expect(inShard("anything", 0, 1)).toBe(true);
  });

  it("merges the runners' results and drops repeats", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const { readRun } = await import("../../scripts/agent/import");
    const dir = mkdtempSync(join(tmpdir(), "burst-"));
    const sample = { input: "https://bad.example/", label: "phishing", source: "agent: x", verdict: "dangerous", risk_score: 80, riskScore: 80, signals: {} };
    for (const shard of ["shard-0", "shard-1"]) {
      mkdirSync(join(dir, shard));
      writeFileSync(join(dir, shard, "agent-known-scams.json"), JSON.stringify([{ host: "bad.example", name: "bad", source: "x", reached: true }]));
      writeFileSync(join(dir, shard, "agent-samples.json"), JSON.stringify({ results: [sample] }));
    }
    const run = readRun(dir);
    expect(run.scams).toHaveLength(1);
    expect(run.samples).toEqual([{ input: "https://bad.example/", label: "phishing", source: "agent: x", verdict: "dangerous", risk_score: 80, signals: {} }]);
  });
});

describe("training data licences", () => {
  it("never trains the scoring model on URLhaus or OpenPhish links", async () => {
    const { fromEval } = await import("../../scripts/train/train-website-model");
    const base = { label: "phishing" as const, verdict: "dangerous", risk_score: 80, signals: {} };
    const rows = fromEval([
      { ...base, input: "a", source: "agent: OpenPhish" },
      { ...base, input: "b", source: "URLhaus" },
      { ...base, input: "c", source: "agent: Phishing.Database" },
    ]);
    expect(rows.map((r) => r.key)).toEqual(["c"]);
  });
});

describe("collection quirks", () => {
  it("keeps typed-http and page-status signals out of the scoring model by default", async () => {
    const { fit } = await import("../../scripts/train/train-website-model");
    const rows = Array.from({ length: 400 }, (_, i) => ({
      key: `site${i}.example`,
      signals: (i % 2 ? { "no-https": "warning", "http-status": "info", "domain-age": "warning" } : { "domain-age": "ok" }) as Record<string, string>,
      riskScore: i % 2 ? 40 : 5,
      ruleFlagged: false,
      y: (i % 2) as 0 | 1,
    }));
    const { model } = fit(rows, null);
    expect(model.features.some((f) => f.startsWith("no-https") || f.startsWith("http-status"))).toBe(false);
    expect(model.features).toContain("domain-age:warning");
  });
});
