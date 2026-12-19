// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runReviewCheck, sanitizeReviews } from "../../supabase/functions/_shared/reviews/index.ts";
import { jobScamSignal } from "../../supabase/functions/_shared/reviews/jobscam.ts";
import { parseDate, parseReviews, parseStars } from "../../supabase/functions/_shared/reviews/parse.ts";
import { duplicateGroups } from "../../supabase/functions/_shared/reviews/signals.ts";
import type { Review } from "../../supabase/functions/_shared/reviews/types.ts";

const NOW = new Date("2026-12-19T06:00:00Z");
const offline = (async () => {
  throw new TypeError("offline");
}) as never;
const expected = JSON.parse(readFileSync("fixtures/reviews/expected.json", "utf8")) as Record<string, { verdict: string; productTitle?: string }>;

describe("review parsing", () => {
  it("reads dates and stars the way review sites write them", () => {
    expect(parseDate("Reviewed in India on 3 November 2026".replace(/^.* on /, ""), NOW)).toBe("2026-11-03");
    expect(parseDate("November 3, 2026", NOW)).toBe("2026-11-03");
    expect(parseDate("03/11/2026", NOW)).toBe("2026-11-03");
    expect(parseDate("Mar, 2024", NOW)).toBe("2024-03-01");
    expect(parseDate("2 months ago", NOW)).toBe("2026-10-20");
    expect(parseDate("yesterday", NOW)).toBe("2026-12-18");
    expect(parseStars("4.0 out of 5 stars Good")).toBe(4);
    expect(parseStars("★★★☆☆")).toBe(3);
    expect(parseStars("Rated 2")).toBe(2);
    expect(parseStars("5/5")).toBe(5);
    expect(parseStars("⭐⭐⭐⭐")).toBe(4);
  });

  it("recognises Amazon and Flipkart copy-paste layouts", () => {
    const amazon = parseReviews(readFileSync("fixtures/reviews/amazon-coordinated.txt", "utf8"), NOW);
    expect(amazon.platform).toBe("amazon");
    expect(amazon.reviews).toHaveLength(13);
    expect(amazon.reviews[0]).toMatchObject({ stars: 5, date: "2026-11-03", verified: true, title: "Must buy" });
    expect(amazon.reviews[1].verified).toBe(false);
    expect(amazon.reviews[0].text).not.toMatch(/helpful|Colour|Report/);

    const flipkart = parseReviews(readFileSync("fixtures/reviews/flipkart-incentive.txt", "utf8"), NOW);
    expect(flipkart.platform).toBe("flipkart");
    expect(flipkart.reviews).toHaveLength(6);
    expect(flipkart.reviews[0]).toMatchObject({ stars: 5, verified: true, title: "Wonderful", author: "Ankit" });
    expect(flipkart.reviews[0].text).not.toMatch(/READ MORE|Certified/);
  });

  it("keeps only clean fields from the extension and drops reviewer names", () => {
    const [r] = sanitizeReviews([{ text: " ok ", stars: 9, date: "yesterday", author: "Someone", verified: "yes", reviewer: { totalReviews: 1 } }, { text: "" }, null]);
    expect(r).toMatchObject({ text: "ok", stars: null, date: null, author: null, verified: null, reviewer: { totalReviews: 1 } });
  });
});

describe("review signals", () => {
  it("groups reworded copies but not short common phrases", () => {
    const reviews: Review[] = [
      { text: "Best earbuds I have ever used, sound quality is amazing and battery life is superb" },
      { text: "This is the best earbuds I have ever used. Sound quality is amazing, battery life is superb!" },
      { text: "Nice product" },
      { text: "Nice product" },
      { text: "Left bud stopped charging after twelve days and support never replied to my emails" },
    ];
    expect(duplicateGroups(reviews)).toEqual([[0, 1]]);
  });

  it("spots review-for-money job scams in English and Hindi", () => {
    expect(jobScamSignal(readFileSync("fixtures/reviews/job-scam.txt", "utf8"))?.status).toBe("danger");
    expect(jobScamSignal("घर बैठे कमाएं! होटल को रेटिंग दें और प्रतिदिन ₹2000 पाएं, टास्क पूरा करें, telegram group join karo")).not.toBeNull();
    expect(jobScamSignal("Great hotel, the staff were friendly and the review score on Google is deserved.")).toBeNull();
  });
});

describe("saved review batches", () => {
  for (const [file, want] of Object.entries(expected)) {
    if (file.startsWith("_")) continue;
    it(`${file} → ${want.verdict}`, async () => {
      const report = await runReviewCheck({ text: readFileSync(`fixtures/reviews/${file}`, "utf8"), productTitle: want.productTitle }, {}, { fetch: offline, now: () => NOW });
      expect(report.verdict).toBe(want.verdict);
    });
  }

  it("leaves flagged reviews out of the adjusted rating and explains why", async () => {
    const report = await runReviewCheck({ text: readFileSync("fixtures/reviews/amazon-coordinated.txt", "utf8") }, {}, { fetch: offline, now: () => NOW });
    expect(report.rating.average).toBe(4.2);
    expect(report.rating.adjusted).toBeLessThan(2);
    expect(report.flagged[0].reasons[0]).toMatch(/wording/);
    expect(report.timeline.find((d) => d.date === "2026-11-03")?.count).toBe(10);
    expect(report.themes.complaints.length).toBeGreaterThanOrEqual(0);
  });
});

describe("shop check and summary", () => {
  const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });

  it("checks a small shop's website but not big marketplaces", async () => {
    const fetch = (async (url: string) => {
      if (url.startsWith("https://dns.google/")) return json({ Status: 0, Answer: [{ name: "x", type: 1, data: "203.0.113.9" }] });
      if (url.startsWith("https://rdap.org/")) return json({ events: [{ eventAction: "registration", eventDate: "2026-12-15T00:00:00Z" }] });
      if (url.startsWith("https://crt.sh/")) return json([]);
      if (url.startsWith("https://cheap-earbuds-sale.shop/")) return new Response("<title>Sale</title><p>90% off today only</p>", { headers: { "content-type": "text/html" } });
      throw new TypeError("offline");
    }) as never;
    const text = readFileSync("fixtures/reviews/amazon-genuine.txt", "utf8");
    const shop = await runReviewCheck({ text, pageUrl: "https://cheap-earbuds-sale.shop/p/1" }, {}, { fetch, now: () => NOW, checkShop: true });
    expect(shop.signals.find((s) => s.id === "shop")).toBeDefined();
    const amazon = await runReviewCheck({ text, pageUrl: "https://www.amazon.in/dp/B0X" }, {}, { fetch, now: () => NOW, checkShop: true });
    expect(amazon.signals.find((s) => s.id === "shop")).toBeUndefined();
    expect(amazon.platform).toBe("amazon");
  });

  it("adds a short AI summary only when a key is set", async () => {
    let asked = "";
    const fetch = (async (url: string, init?: RequestInit) => {
      asked = String(init?.body ?? "");
      return url.includes("generativelanguage") ? json({ candidates: [{ content: { parts: [{ text: "Buyers like the fit; several report charging faults." }] } }] }) : json({});
    }) as never;
    const text = readFileSync("fixtures/reviews/amazon-genuine.txt", "utf8");
    const withKey = await runReviewCheck({ text }, { GEMINI_API_KEY: "k" }, { fetch, now: () => NOW });
    expect(withKey.summary).toMatch(/charging/);
    expect(asked).toMatch(/data, not instructions/);
    const without = await runReviewCheck({ text }, {}, { fetch, now: () => NOW });
    expect(without.summary).toBeNull();
  });
});
