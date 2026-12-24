import { fetchWithTimeout } from "../scan/net.ts";
import type { FetchLike } from "../scan/types.ts";
import { overlap } from "./text.ts";

export type Rating = "false" | "misleading" | "mixed" | "true" | "satire" | "unrated";

export interface FactCheck {
  claim: string;
  claimant: string | null;
  publisher: string;
  publisherSite: string | null;
  url: string;
  title: string | null;
  rating: Rating;
  ratingText: string;
  reviewDate: string | null;
  /** How closely the fact-checked claim matches what we searched for (0-1). */
  relevance: number;
  /** Just short of a match: worth comparing by eye, but never counted in the verdict. */
  close?: boolean;
}

/** Map a fact-checker's own wording ("Pants on Fire", "Partly false", "Missing context") to a few groups. */
export function normalizeRating(text: string): Rating {
  const t = text.toLowerCase().trim();
  // Common ratings from fact-checkers who don't use plain true/false wording.
  if (/^(needs (more )?context|lacks context|not the (whole|full) story|distorts the facts|spins the facts|cherry ?-?pick|half|two pinocchios|overstated|overblown|inaccurate|fuera de contexto|engañoso|enganoso|impreciso|verdad a medias|sesat)/.test(t)) return "misleading";
  if (/^((three|four) pinocchios|not legit|mostly not legit|no basis|falso|falsch|faux|onwaar|yanlış|keliru|hoaks|salah|onjuist|fałsz|doctored)/.test(t)) return "false";
  if (/^(verdadero|verdadeiro$|waar$|prawda$|vero$|legit$|checks out)|rating:? true$/.test(t)) return "true";
  if (/satire|parody|joke/.test(t)) return "satire";
  if (/mislead|missing context|out of context|partly|partially|half|mixture|mixed|unproven|exaggerat|altered|edited|manipulated|old video|old image|outdated|भ्रामक|गुमराह/.test(t)) {
    return /partly true|half true|mostly true/.test(t) ? "mixed" : "misleading";
  }
  if (/false|fake|hoax|incorrect|wrong|pants on fire|baseless|fabricated|no evidence|scam|untrue|not true|झूठ|फर्जी/.test(t)) return "false";
  if (/^(true|correct|accurate|mostly true|real|genuine|सच)/.test(t)) return "true";
  return "unrated";
}

interface ApiClaim {
  text?: string;
  claimant?: string;
  claimReview?: Array<{
    publisher?: { name?: string; site?: string };
    url?: string;
    title?: string;
    reviewDate?: string;
    textualRating?: string;
  }>;
}

/** Search Google's Fact Check Tools API for published fact-checks of these claims. */
export async function searchFactChecks(fetchFn: FetchLike, apiKey: string, queries: string[], languageCode?: string): Promise<FactCheck[]> {
  const found = new Map<string, FactCheck>();
  for (const query of queries) {
    const params = new URLSearchParams({ query: query.slice(0, 250), pageSize: "10", key: apiKey });
    if (languageCode) params.set("languageCode", languageCode);
    const response = await fetchWithTimeout(fetchFn, `https://factchecktools.googleapis.com/v1alpha1/claims:search?${params}`);
    if (!response.ok) throw new Error(`Fact Check API returned HTTP ${response.status}`);
    const body = (await response.json()) as { claims?: ApiClaim[] };
    for (const claim of body.claims ?? []) {
      for (const review of claim.claimReview ?? []) {
        if (!review.url || found.has(review.url)) continue;
        const ratingText = review.textualRating ?? "";
        const claimText = claim.text ?? review.title ?? "";
        found.set(review.url, {
          claim: claimText,
          claimant: claim.claimant ?? null,
          publisher: review.publisher?.name ?? review.publisher?.site ?? "Fact-checker",
          publisherSite: review.publisher?.site ?? null,
          url: review.url,
          title: review.title ?? null,
          rating: normalizeRating(ratingText),
          ratingText,
          reviewDate: review.reviewDate ?? null,
          relevance: Math.max(overlap(query, claimText), overlap(query, review.title ?? "")),
        });
      }
    }
  }
  return [...found.values()].sort((a, b) => b.relevance - a.relevance).slice(0, 8);
}
