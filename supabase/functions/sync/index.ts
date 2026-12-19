// Supabase Edge Function for scheduled jobs, called by .github/workflows/background.yml.
// POST { "job": "fact-checks" } with header x-cron-secret: <CRON_SECRET>.
// Pulls recent fact-checks from Indian fact-checkers, embeds each claim with gte-small
// and saves them, so News check can match reworded versions of the same claim later.
import { embed, getStore, json, servePost } from "../_shared/http.ts";
import { normalizeRating } from "../_shared/news/factcheck.ts";
import { isDevanagari } from "../_shared/news/text.ts";
import { FACT_CHECK_SITES } from "../_shared/news/sources.ts";

const store = getStore();

interface ApiClaim {
  text?: string;
  claimant?: string;
  claimReview?: Array<{ publisher?: { name?: string; site?: string }; url?: string; title?: string; reviewDate?: string; textualRating?: string; languageCode?: string }>;
}

servePost(async (body, request) => {
  const secret = Deno.env.get("CRON_SECRET");
  if (!secret || request.headers.get("x-cron-secret") !== secret) return json({ error: "Not allowed." }, 403);
  if (!store) return json({ error: "No database." }, 503);
  const key = Deno.env.get("FACTCHECK_API_KEY");
  if (body.job !== "fact-checks") return json({ error: "Unknown job." }, 400);
  if (!key) return json({ error: "FACTCHECK_API_KEY isn't set." }, 400);

  const maxAgeDays = String(Math.min(Number(body.maxAgeDays) || 3, 30));
  const rows = [];
  const failures: string[] = [];
  for (const site of FACT_CHECK_SITES) {
    const params = new URLSearchParams({ reviewPublisherSiteFilter: site, maxAgeDays, pageSize: "50", key });
    const response = await fetch(`https://factchecktools.googleapis.com/v1alpha1/claims:search?${params}`);
    if (!response.ok) {
      failures.push(`${site}: HTTP ${response.status}`);
      continue;
    }
    const data = (await response.json()) as { claims?: ApiClaim[] };
    for (const claim of data.claims ?? []) {
      for (const review of claim.claimReview ?? []) {
        if (!review.url) continue;
        const text = claim.text ?? review.title ?? "";
        const language = review.languageCode ?? (isDevanagari(text) ? "hi" : "en");
        rows.push({
          claim: text,
          claimant: claim.claimant ?? null,
          publisher: review.publisher?.name ?? site,
          publisher_site: review.publisher?.site ?? site,
          url: review.url,
          title: review.title ?? null,
          rating: normalizeRating(review.textualRating ?? ""),
          rating_text: review.textualRating ?? "",
          review_date: review.reviewDate ?? null,
          language,
          // gte-small is English-only; other languages are still saved for image and keyword matching.
          embedding: language.startsWith("en") && text ? await embed(text) : null,
        });
      }
    }
  }
  await store.saveFactChecks(rows);
  return json({ saved: rows.length, failures });
});
