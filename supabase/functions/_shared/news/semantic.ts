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
 * meaning AND shared words: similarity + 0.05 x word overlap + 0.1 x the share of the visitor's words
 * found in the fact-check's claim or web address. The address ("video-of-bird-flock-is-not-from-turkey")
 * often names the subject in words the claim leaves out. A score of 1.02 maps to the 0.5 relevance
 * needed to count as "about this claim".
 *
 * Tuned Dec 2026 on 31,500 stored fact-checks and 513 other claims, with the closest matches read by
 * hand: this finds 98 right and 13 wrong, where similarity + 0.1 x overlap found 88 right and 11 wrong.
 * Trained matchers (including one taught by Nemotron) did no better than that older rule.
 * A wrong "rated false" does more harm than a missed match, so the cut-off stays strict.
 */
export const SEMANTIC_MATCH = 1.02;
/**
 * Fact-checks from here up to SEMANTIC_MATCH are shown as "a similar claim" for the visitor to compare.
 * Roughly a third are the same claim, so they never change the verdict.
 */
export const CLOSE_MATCH = 0.98;
const OVERLAP_WEIGHT = 0.05;
const FOUND_WEIGHT = 0.1;
/** Lowest similarity that can still reach CLOSE_MATCH, for the database pre-filter. */
export const MIN_SIMILARITY = CLOSE_MATCH - OVERLAP_WEIGHT - FOUND_WEIGHT;
export const semanticRelevance = (score: number) => Math.min(1, Math.max(0, (score - (SEMANTIC_MATCH - 0.06)) / 0.12));

const isClose = (score: number) => score >= CLOSE_MATCH && score < SEMANTIC_MATCH;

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

/** Words every fact-check's address has, which say nothing about the claim. */
const ADDRESS_STOP = new Set("fact check fake false mislea news factch html old claim https php englis articl".split(" "));

/** The words in a web address after the site name. */
function addressWords(url: string): Set<string> {
  let path = url.replace(/^https?:\/\/[^/]+/, "");
  try {
    path = decodeURIComponent(path);
  } catch {
    // Badly encoded address: read it as it is.
  }
  return new Set([...contentWords(path.replace(/_/g, " "))].filter((w) => !ADDRESS_STOP.has(w)));
}

/** How well a stored fact-check matches what the visitor pasted. Compare with SEMANTIC_MATCH. */
export function matchScore(similarity: number, pasted: string, stored: { claim: string; url: string }): number {
  const words = contentWords(pasted);
  const known = new Set([...contentWords(stored.claim), ...addressWords(stored.url)]);
  const found = words.size ? [...words].filter((w) => known.has(w)).length / words.size : 0;
  return similarity + OVERLAP_WEIGHT * wordOverlap(pasted, stored.claim) + FOUND_WEIGHT * found;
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

const fromStored = (row: StoredFactCheck, score: number): FactCheck => ({
  claim: row.claim,
  claimant: row.claimant,
  publisher: row.publisher,
  publisherSite: row.publisher_site,
  url: row.url,
  title: row.title,
  rating: row.rating as Rating,
  ratingText: row.rating_text,
  reviewDate: row.review_date,
  relevance: semanticRelevance(score),
  close: isClose(score),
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
    const best = Math.max(0, ...claimVectors.map((v, i) => matchScore(cosine(v, vector), claims[i], { claim: text, url: f.url })));
    // Replaces the word-overlap guess, which is right only about half the time on similar claims.
    f.relevance = semanticRelevance(best);
    f.close = isClose(best);
    newRows.push({
      claim: f.claim, claimant: f.claimant, publisher: f.publisher, publisher_site: f.publisherSite, url: f.url, title: f.title,
      rating: f.rating, rating_text: f.ratingText, review_date: f.reviewDate, language, embedding: vector,
    });
  }

  if (store) {
    const archived = await Promise.all(claimVectors.map((v) => store.matchFactChecks(v, MIN_SIMILARITY, 10).catch(() => [])));
    // Each row is scored against the pasted claim it was found for.
    for (const { row, claim } of archived.flatMap((rows, i) => rows.map((row) => ({ row, claim: claims[i] })))) {
      const existing = byUrl.get(row.url);
      const candidate = fromStored(row, matchScore(row.similarity ?? 0, claim, row));
      if (!existing || candidate.relevance > existing.relevance) byUrl.set(row.url, candidate);
    }
    await store.saveFactChecks(newRows).catch(() => undefined);
  }
  return [...byUrl.values()].sort((a, b) => b.relevance - a.relevance).slice(0, 8);
}
