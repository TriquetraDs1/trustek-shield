// Supabase Edge Function: POST { text } (pasted reviews) or { reviews: [...] } (browser extension),
// optional productTitle and pageUrl -> ReviewReport JSON.
// Optional secrets: GEMINI_API_KEY (short summary of real complaints), GEMINI_MODEL.
import { getStore, json, overLimit, servePost, signed } from "../_shared/http.ts";
import { runReviewCheck } from "../_shared/reviews/index.ts";

const store = getStore();
const str = (value: unknown) => (typeof value === "string" ? value : undefined);

servePost(async (body, request) => {
  const limited = await overLimit(store, request, "reviews", 10);
  if (limited) return json({ error: limited }, 429);
  const source = body.source === "extension" || body.source === "screenshot" ? body.source : "paste";
  const report = await runReviewCheck(
    { text: str(body.text), reviews: Array.isArray(body.reviews) ? body.reviews : undefined, productTitle: str(body.productTitle), pageUrl: str(body.pageUrl), source },
    {
      GEMINI_API_KEY: Deno.env.get("GEMINI_API_KEY"),
      GEMINI_MODEL: Deno.env.get("GEMINI_MODEL"),
      WEB_RISK_API_KEY: Deno.env.get("WEB_RISK_API_KEY"),
      SAFE_BROWSING_API_KEY: Deno.env.get("SAFE_BROWSING_API_KEY"),
    },
    { fetch, store, checkShop: true },
  );
  return json(await signed(report));
});
