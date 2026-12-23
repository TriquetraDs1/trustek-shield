/**
 * Meaning-based claim matching. Fact-checks are often worded differently from the forward
 * being checked ("ATMs closed for a week" vs "banks shutting cash machines"), which word
 * overlap misses. On Supabase this uses the built-in gte-small model (English only, free);
 * Hindi text falls back to word overlap.
 */
import type { StoredFactCheck, Store } from "../store.ts";
import type { FactCheck, Rating } from "./factcheck.ts";

export type Embedder = (text: string) => Promise<number[]>;

/**
 * gte-small similarities sit high even for unrelated claims on the same topic (0.85+ is common
 * between two different Indian political claims), so similarity alone over-matches. A match needs
 * meaning AND shared content words: score = similarity + 0.1 x word overlap, and a score of 1.005
 * maps to the 0.5 relevance needed to count as "about this claim".
 *
 * Tuned with scripts/eval/news-match-eval.ts on real fact-checks (Dec 2026, held-out half):
 * similarity >= 0.86 alone wrongly matched 55% of unrelated claims; this rule ~3%, while still
 * finding ~42% of reworded copies (many of the remaining "wrong" matches were the same claim).
 *
 * That test used 1,400 stored fact-checks. With 40,000 there is more to confuse a claim with: on 420
 * hand-labelled claims 0.98 gave 63 right and 31 wrong matches, and 1.005 gives 52 right and 7 wrong.
 * A wrong "rated false" does more harm than a missed match, so the stricter cut-off wins.
 */
export const SEMANTIC_MATCH = 1.005;
export const WORD_WEIGHT = 0.1;
/** Lowest similarity that can still reach SEMANTIC_MATCH, for the database pre-filter. */
export const MIN_SIMILARITY = SEMANTIC_MATCH - WORD_WEIGHT;
export const semanticRelevance = (similarity: number, overlap = 0) => Math.min(1, Math.max(0, (similarity + WORD_WEIGHT * overlap - (SEMANTIC_MATCH - 0.06)) / 0.12));

const STOP = new Set(
  ("the and but for with from that this these those was were are been being has have had will would can could should may might " +
    "not about into over after before under again says said say report reports according news latest breaking video videos watch read " +
    "today now here there what when where who why how all any some such only own same other shows show shown claim claims claimed viral " +
    "image images photo photos picture post posts posted social media shared sharing share").split(" "),
);
const contentWords = (text: string) =>
  new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length >= 3 && !STOP.has(w)).map((w) => w.slice(0, 6)));

/** Share of the shorter text's content words that the other text also has (0-1). Crude stemming: first 6 letters. */
export function wordOverlap(a: string, b: string): number {
  const A = contentWords(a);
  const B = contentWords(b);
  if (!A.size || !B.size) return 0;
  let shared = 0;
  for (const w of A) if (B.has(w)) shared++;
  return shared / Math.min(A.size, B.size);
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

const fromStored = (row: StoredFactCheck, claims: string[]): FactCheck => ({
  claim: row.claim,
  claimant: row.claimant,
  publisher: row.publisher,
  publisherSite: row.publisher_site,
  url: row.url,
  title: row.title,
  rating: row.rating as Rating,
  ratingText: row.rating_text,
  reviewDate: row.review_date,
  relevance: semanticRelevance(row.similarity ?? 0, Math.max(0, ...claims.map((c) => wordOverlap(c, row.claim)))),
});

/**
 * Re-score fact-checks by meaning, add close matches from Trustek's own fact-check archive,
 * and save new ones to the archive for next time.
 */
export async function semanticMatch(
  embed: Embedder,
  claims: string[],
  found: FactCheck[],
  store: Store | undefined,
  language: string,
): Promise<FactCheck[]> {
  const claimVectors = await Promise.all(claims.map((c) => embed(c)));
  const byUrl = new Map(found.map((f) => [f.url, f]));
  const newRows: Array<StoredFactCheck & { embedding: number[] | null }> = [];

  for (const f of found) {
    const vector = await embed(f.claim || f.title || "");
    const text = f.claim || f.title || "";
    const best = Math.max(0, ...claimVectors.map((v, i) => cosine(v, vector) + WORD_WEIGHT * wordOverlap(claims[i], text)));
    // Replaces the word-overlap guess, which is right only about half the time on similar claims.
    f.relevance = semanticRelevance(best);
    newRows.push({
      claim: f.claim, claimant: f.claimant, publisher: f.publisher, publisher_site: f.publisherSite, url: f.url, title: f.title,
      rating: f.rating, rating_text: f.ratingText, review_date: f.reviewDate, language, embedding: vector,
    });
  }

  if (store) {
    const archived = await Promise.all(claimVectors.map((v) => store.matchFactChecks(v, MIN_SIMILARITY, 10).catch(() => [])));
    for (const row of archived.flat()) {
      const existing = byUrl.get(row.url);
      const candidate = fromStored(row, claims);
      if (!existing) byUrl.set(row.url, candidate);
      else existing.relevance = Math.max(existing.relevance, candidate.relevance);
    }
    await store.saveFactChecks(newRows).catch(() => undefined);
  }
  return [...byUrl.values()].sort((a, b) => b.relevance - a.relevance).slice(0, 8);
}
