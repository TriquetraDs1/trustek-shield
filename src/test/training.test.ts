// @vitest-environment node
import { describe, expect, it } from "vitest";
import { semanticRelevance, wordOverlap } from "../../supabase/functions/_shared/news/semantic.ts";
import { detectLanguage, parseFeed } from "../../scripts/lib/claimreview.ts";
import { fromFeedback } from "../../scripts/train/train-review-model.ts";

describe("claim matching rule", () => {
  it("needs shared content words, not just similar meaning", () => {
    const a = "Video shows PM Modi pushing away CM Yogi Adityanath";
    const b = "PM Narendra Modi pushed Yogi Adityanath away, viral video";
    const c = "Rahul Gandhi said Hanuman didn't set Lanka on fire";
    expect(wordOverlap(a, b)).toBeGreaterThan(0.5);
    expect(wordOverlap(a, c)).toBe(0);
    // A similarity of 0.9 alone (common between unrelated claims on one topic) isn't a match...
    expect(semanticRelevance(0.9, 0)).toBeLessThan(0.5);
    // ...but the same similarity with most words shared is.
    expect(semanticRelevance(0.9, 0.8)).toBeGreaterThanOrEqual(0.5);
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
