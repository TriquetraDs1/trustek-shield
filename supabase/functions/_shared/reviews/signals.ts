import type { Signal } from "../scan/types.ts";
import { jaccard, productTypes, reviewedTypes, sentiment, shingles, SPECIFICS, words } from "./text.ts";
import type { Review } from "./types.ts";

/** Per-review findings. Each adds to that review's suspicion score. */
export interface ReviewFlag {
  id: string;
  reason: string;
  weight: number;
}

const INCENTIVE = /\b(received (this|the|a) (product|item) (for )?(free|at a discount(ed price)?|in exchange)|in exchange for (my |an )?(honest|unbiased) (review|opinion)|free (product|sample) (for|in exchange)|got (it|this) (for )?free|cashback (for|after) (the |my )?review|refund (after|for) (the |my )?review|vine (customer|voice)|sponsored review|gifted by)\b|रिव्यू के बदले|फ्री में मिला|review ke badle|free me mila/i;
const GENERIC = /^(very |so |really |super |too )*(nice|good|great|excellent|awesome|amazing|best|superb|wonderful|perfect|fantastic|osm|nyc|gud|value for money|paisa vasool|must buy|go for it|loved it|love it|worth it|best product|good product|nice product|awesome product|bahut badhiya|bahut accha|mast)( product| quality| item| one)?( ?(?:[!.👍❤🔥😍]|\uFE0F)*)?$/iu;
const CONTACT = /(\+?91[\s-]?)?\b[6-9]\d{9}\b|\bwhats ?app\b|\bt\.me\/|\btelegram\b|https?:\/\/|\bwww\.\w/i;
const COMPETITOR = /\b(buy|go for|choose|prefer|try)\s+([A-Z][\w-]+)\s+(instead|rather)|\b([A-Z][\w-]+)\s+is (much |far )?better( than this)?\b|\bdon'?t buy this,? buy\b/;
const PROMO = /\b(must buy|buy now|best (product|purchase) ever|highly recommended!{2,}|100% (genuine|original|recommended)|5 stars? (is|are) not enough|deserves? (more than )?5 stars)\b/i;

export function reviewFlags(review: Review, productTitle: string | null): ReviewFlag[] {
  const flags: ReviewFlag[] = [];
  const text = `${review.title ?? ""} ${review.text}`.trim();
  const wordCount = words(review.text).length;

  if (review.freeProduct || INCENTIVE.test(text)) {
    flags.push({ id: "incentive", reason: "Says the product was free or rewarded for the review", weight: 35 });
  }
  if (CONTACT.test(review.text)) flags.push({ id: "contact", reason: "Contains a phone number, link or chat app", weight: 30 });
  if (COMPETITOR.test(review.text)) flags.push({ id: "competitor", reason: "Pushes another brand", weight: 15 });
  if (PROMO.test(text)) flags.push({ id: "promo", reason: "Reads like an advert", weight: 15 });
  if (review.stars === 5 && (GENERIC.test(review.text.trim()) || (wordCount <= 6 && !SPECIFICS.test(text)))) {
    flags.push({ id: "generic", reason: "Short 5-star praise with nothing specific about the product", weight: 10 });
  } else if (review.stars === 5 && wordCount >= 30 && !SPECIFICS.test(text)) {
    flags.push({ id: "no-specifics", reason: "Long praise that never mentions how the product was used", weight: 10 });
  }
  if (productTitle) {
    const titleWords = new Set(words(productTitle).filter((w) => w.length > 3));
    const repeats = words(review.text).filter((w) => titleWords.has(w)).length;
    if (titleWords.size >= 3 && repeats >= Math.max(4, titleWords.size)) flags.push({ id: "keyword-stuffing", reason: "Repeats the product's full listing name", weight: 15 });
    const listed = productTypes(productTitle);
    const mentioned = reviewedTypes(text);
    if (listed.length && mentioned.length && !mentioned.some((t) => listed.includes(t))) {
      flags.push({ id: "wrong-product", reason: `Describes a different product (${mentioned[0]})`, weight: 20 });
    }
  }
  if (review.stars != null && wordCount >= 4) {
    const mood = sentiment(text);
    if (review.stars >= 5 && mood <= -0.6) flags.push({ id: "mismatch", reason: "5 stars, but the text is negative", weight: 10 });
    if (review.stars <= 1 && mood >= 0.8 && !/\b(but|however|except|only)\b/i.test(text)) flags.push({ id: "mismatch", reason: "1 star, but the text is all praise", weight: 10 });
  }
  if (review.verified === false && review.stars === 5) flags.push({ id: "unverified-5", reason: "5 stars without a verified purchase", weight: 8 });
  if (review.reviewer?.totalReviews === 1 && review.stars === 5) flags.push({ id: "one-review-account", reason: "The reviewer's only review", weight: 5 });
  return flags;
}

/** Groups of reviews that share most of their wording. */
export function duplicateGroups(reviews: Review[]): number[][] {
  const sets = reviews.map((r) => shingles(r.text));
  const parent = reviews.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < reviews.length; i++) {
    if (sets[i].size < 6) continue; // need 8+ words; short texts like "Nice product" repeat naturally
    for (let j = i + 1; j < reviews.length; j++) {
      if (sets[j].size < 6) continue;
      if (jaccard(sets[i], sets[j]) >= 0.5) parent[find(j)] = find(i);
    }
  }
  const groups = new Map<number, number[]>();
  reviews.forEach((_, i) => {
    const root = find(i);
    groups.set(root, [...(groups.get(root) ?? []), i]);
  });
  return [...groups.values()].filter((g) => g.length >= 2);
}

/** Five-word phrases that several different reviews share (templates handed to paid reviewers). */
export function sharedPhrases(reviews: Review[], minReviews = 3): string[] {
  const seen = new Map<string, Set<number>>();
  reviews.forEach((r, i) => {
    for (const phrase of shingles(r.text, 5)) {
      if (!seen.has(phrase)) seen.set(phrase, new Set());
      seen.get(phrase)!.add(i);
    }
  });
  return [...seen].filter(([, ids]) => ids.size >= minReviews).sort((a, b) => b[1].size - a[1].size).map(([p]) => p);
}

export interface BatchFacts {
  burstDays: Array<{ date: string; count: number; fiveStar: number }>;
}

/** Signals about the whole batch. Returns the signals plus facts used for per-review scoring. */
export function batchSignals(reviews: Review[], groups: number[][]): { signals: Signal[]; facts: BatchFacts } {
  const signals: Signal[] = [];
  const add = (s: Omit<Signal, "category">) => signals.push({ category: "content", ...s });
  const n = reviews.length;

  // Copied text
  const copied = groups.reduce((sum, g) => sum + g.length, 0);
  const phrases = sharedPhrases(reviews);
  if (copied >= 3 || (copied >= 2 && n <= 10)) {
    add({ id: "copied-text", label: "Copied or templated text", status: copied / n >= 0.15 || copied >= 5 ? "danger" : "warning", weight: copied / n >= 0.15 ? 55 : 30, summary: `${copied} reviews share most of their wording with another review.`, details: { groups: groups.length } });
  } else if (phrases.length >= 2) {
    add({ id: "copied-text", label: "Copied or templated text", status: "warning", weight: 25, summary: `Several reviews use the same phrases, for example "${phrases[0]}".`, details: { phrases: phrases.slice(0, 5) } });
  } else if (n >= 5) {
    add({ id: "copied-text", label: "Copied or templated text", status: "ok", summary: "No copied wording between reviews." });
  }

  // Timing
  const dated = reviews.filter((r) => r.date);
  const facts: BatchFacts = { burstDays: [] };
  if (dated.length >= 10) {
    const byDay = new Map<string, { count: number; fiveStar: number }>();
    for (const r of dated) {
      const day = byDay.get(r.date!) ?? { count: 0, fiveStar: 0 };
      day.count++;
      if (r.stars === 5) day.fiveStar++;
      byDay.set(r.date!, day);
    }
    const dates = [...byDay.keys()].sort();
    const spanDays = Math.max(1, (Date.parse(dates[dates.length - 1]) - Date.parse(dates[0])) / 864e5 + 1);
    const perDay = dated.length / spanDays;
    const bursts = [...byDay].filter(([, d]) => d.count >= 4 && d.count >= Math.max(3, perDay * 5) && d.count / dated.length >= 0.15);
    facts.burstDays = bursts.map(([date, d]) => ({ date, ...d }));
    const fiveStarBurst = facts.burstDays.find((d) => d.fiveStar / d.count >= 0.8);
    if (fiveStarBurst) {
      add({ id: "burst", label: "Burst of 5-star reviews", status: "danger", weight: 45, summary: `${fiveStarBurst.count} reviews on ${fiveStarBurst.date}, ${fiveStarBurst.fiveStar} of them 5-star, compared with ${perDay < 1 ? "less than one a day" : `about ${perDay.toFixed(1)} a day`} on other days.` });
    } else if (facts.burstDays.length) {
      const d = facts.burstDays[0];
      add({ id: "burst", label: "Burst of reviews", status: "warning", weight: 15, summary: `${d.count} reviews on ${d.date}, far more than usual. Sales or launches can cause this too.` });
    } else {
      add({ id: "burst", label: "Review timing", status: "ok", summary: `Reviews are spread over ${Math.round(spanDays)} days with no sudden bursts.` });
    }
  } else {
    add({ id: "burst", label: "Review timing", status: "skipped", summary: "Not enough dated reviews to check timing (need 10)." });
  }

  // Star shape
  const starred = reviews.filter((r) => r.stars);
  if (starred.length >= 10) {
    const share = (s: number) => starred.filter((r) => r.stars === s).length / starred.length;
    const five = share(5), one = share(1), middle = share(2) + share(3) + share(4);
    if (five >= 0.7 && one >= 0.1 && middle <= 0.1) {
      add({ id: "star-shape", label: "Star pattern", status: "warning", weight: 25, summary: `${Math.round(five * 100)}% 5-star and ${Math.round(one * 100)}% 1-star with almost nothing between: a pattern common when positive reviews are bought.` });
    } else if (five >= 0.9) {
      add({ id: "star-shape", label: "Star pattern", status: "info", weight: 10, summary: `${Math.round(five * 100)}% of reviews are 5-star. Real products usually get a spread of ratings.` });
    } else {
      add({ id: "star-shape", label: "Star pattern", status: "ok", summary: "Ratings are spread the way real reviews usually are." });
    }
    const fiveStar = starred.filter((r) => r.stars === 5);
    const shortFive = fiveStar.filter((r) => words(r.text).length <= 6).length;
    if (fiveStar.length >= 8 && shortFive / fiveStar.length >= 0.5) {
      add({ id: "short-five", label: "Short 5-star reviews", status: "warning", weight: 20, summary: `${shortFive} of ${fiveStar.length} 5-star reviews are six words or fewer.` });
    }
  }

  // Verified purchases
  const known = reviews.filter((r) => r.verified !== null && r.verified !== undefined);
  if (known.length >= 10) {
    const unverified = known.filter((r) => !r.verified);
    const share = unverified.length / known.length;
    const fiveUnverified = unverified.filter((r) => r.stars === 5).length;
    if (share >= 0.4) {
      add({ id: "unverified", label: "Verified purchases", status: "warning", weight: 25, summary: `${Math.round(share * 100)}% of reviews aren't from verified buyers${fiveUnverified ? `, ${fiveUnverified} of them 5-star` : ""}.` });
    } else {
      add({ id: "unverified", label: "Verified purchases", status: "ok", summary: `${Math.round((1 - share) * 100)}% of reviews are from verified buyers.` });
    }
  }

  // Reviewer accounts (extension only)
  const withHistory = reviews.filter((r) => r.reviewer?.totalReviews != null);
  if (withHistory.length >= 5) {
    const single = withHistory.filter((r) => r.reviewer!.totalReviews === 1 && r.stars === 5).length;
    if (single / withHistory.length >= 0.4) {
      add({ id: "new-accounts", label: "Reviewer accounts", status: "warning", weight: 20, summary: `${single} of ${withHistory.length} 5-star reviewers have never reviewed anything else.` });
    }
  }
  return { signals, facts };
}
