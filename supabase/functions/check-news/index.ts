// Supabase Edge Function: POST { "url" } or { "text" } and/or { "imageHash" } -> NewsReport JSON.
// Secrets: FACTCHECK_API_KEY; optional GEMINI_API_KEY for News check v2 (claim picking and a plain-words summary). See DEPLOY.md.
import { embed, getStore, json, overLimit, servePost, signed } from "../_shared/http.ts";
import { runNewsCheck } from "../_shared/news/index.ts";

const store = getStore();
const str = (value: unknown) => (typeof value === "string" ? value : undefined);

servePost(async (body, request) => {
  const limited = await overLimit(store, request, "news", 10);
  if (limited) return json({ error: limited }, 429);
  const report = await runNewsCheck(
    { url: str(body.url), text: str(body.text), imageHash: str(body.imageHash)?.toLowerCase() },
    { FACTCHECK_API_KEY: Deno.env.get("FACTCHECK_API_KEY"), GEMINI_API_KEY: Deno.env.get("GEMINI_API_KEY"), GEMINI_MODEL: Deno.env.get("GEMINI_MODEL") },
    { fetch, store, embed, deep: body.quick !== true },
  );
  return json(await signed(report));
});
