// Supabase Edge Function: does the work for check-news, which calls it and nobody else can.
// A News check can use more processor time than Supabase allows, and then this function is stopped without
// an answer. check-news lives on and asks again for the lighter check. POST { url | text | imageHash, quick }.
// Secrets: FACTCHECK_API_KEY; optional GEMINI_API_KEY for News check v2 (claim picking and a plain-words summary). See DEPLOY.md.
import { sameSecret } from "../_shared/caller.ts";
import { embed, getStore, json, servePost, signed, SIGNING_SECRET } from "../_shared/http.ts";
import { runNewsCheck } from "../_shared/news/index.ts";
import { internalToken } from "../_shared/sign.ts";

const store = getStore();
const str = (value: unknown) => (typeof value === "string" ? value : undefined);

servePost(async (body, request) => {
  if (!(await sameSecret(request.headers.get("x-trustek-internal"), await internalToken("news-worker", SIGNING_SECRET)))) return json({ error: "Use check-news." }, 403);
  const report = await runNewsCheck(
    { url: str(body.url), text: str(body.text), imageHash: str(body.imageHash)?.toLowerCase() },
    { FACTCHECK_API_KEY: Deno.env.get("FACTCHECK_API_KEY"), GEMINI_API_KEY: Deno.env.get("GEMINI_API_KEY"), GEMINI_MODEL: Deno.env.get("GEMINI_MODEL") },
    { fetch, store, embed, deep: body.quick !== true },
  );
  return json(await signed(report));
});
