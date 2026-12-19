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
 * gte-small similarities sit high even for unrelated sentences (around 0.75), so the scale
 * is stretched: 0.86 maps to the 0.5 relevance needed to count as "about this claim".
 * Tune with the news accuracy cases as they grow.
 */
export const SEMANTIC_MATCH = 0.86;
export const semanticRelevance = (similarity: number) => Math.min(1, Math.max(0, (similarity - 0.8) / 0.12));

export function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

const fromStored = (row: StoredFactCheck): FactCheck => ({
  claim: row.claim,
  claimant: row.claimant,
  publisher: row.publisher,
  publisherSite: row.publisher_site,
  url: row.url,
  title: row.title,
  rating: row.rating as Rating,
  ratingText: row.rating_text,
  reviewDate: row.review_date,
  relevance: semanticRelevance(row.similarity ?? 0),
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
    const best = Math.max(0, ...claimVectors.map((v) => cosine(v, vector)));
    f.relevance = Math.max(f.relevance, semanticRelevance(best));
    newRows.push({
      claim: f.claim, claimant: f.claimant, publisher: f.publisher, publisher_site: f.publisherSite, url: f.url, title: f.title,
      rating: f.rating, rating_text: f.ratingText, review_date: f.reviewDate, language, embedding: vector,
    });
  }

  if (store) {
    const archived = await Promise.all(claimVectors.map((v) => store.matchFactChecks(v, SEMANTIC_MATCH - 0.04, 5).catch(() => [])));
    for (const row of archived.flat()) {
      const existing = byUrl.get(row.url);
      const candidate = fromStored(row);
      if (!existing) byUrl.set(row.url, candidate);
      else existing.relevance = Math.max(existing.relevance, candidate.relevance);
    }
    await store.saveFactChecks(newRows).catch(() => undefined);
  }
  return [...byUrl.values()].sort((a, b) => b.relevance - a.relevance).slice(0, 8);
}
