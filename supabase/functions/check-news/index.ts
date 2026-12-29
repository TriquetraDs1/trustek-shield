// Supabase Edge Function: POST { "url" } or { "text" } and/or { "imageHash" } -> NewsReport JSON.
// Checks the limits and leaves the work to news-worker, so a check that runs out of processor time still gets
// an answer. { "quick": true } asks for the lighter check straight away.
import { getStore, json, overLimit, servePost, SIGNING_SECRET } from "../_shared/http.ts";
import { askWorker } from "../_shared/news/front.ts";
import { internalToken } from "../_shared/sign.ts";

const store = getStore();
const str = (value: unknown) => (typeof value === "string" ? value : undefined);

servePost(async (body, request) => {
  const limited = await overLimit(store, request, "news", 10);
  if (limited) return json({ error: limited }, 429);
  const input = { url: str(body.url), text: str(body.text), imageHash: str(body.imageHash) };
  const headers = {
    "content-type": "application/json",
    apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "",
    "x-trustek-internal": await internalToken("news-worker", SIGNING_SECRET),
  };
  const ask = (quick: boolean) =>
    fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/news-worker`, { method: "POST", headers, body: JSON.stringify({ ...input, quick }), signal: AbortSignal.timeout(60_000) });
  const answer = await askWorker(ask, body.quick === true);
  return json(answer.body, answer.status);
});
