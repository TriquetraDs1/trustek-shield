// Supabase Edge Function: POST { "url" } or { "text" } and/or { "imageHash" } -> NewsReport JSON.
// Secrets: FACTCHECK_API_KEY. See DEPLOY.md.
import { clientId, embed, getStore, json, rateLimited, servePost } from "../_shared/http.ts";
import { runNewsCheck } from "../_shared/news/index.ts";

const store = getStore();
const str = (value: unknown) => (typeof value === "string" ? value : undefined);

servePost(async (body, request) => {
  if (await rateLimited(store, `news:${await clientId(request)}`, 10)) return json({ error: "Too many checks. Wait a minute and try again." }, 429);
  const report = await runNewsCheck(
    { url: str(body.url), text: str(body.text), imageHash: str(body.imageHash)?.toLowerCase() },
    { FACTCHECK_API_KEY: Deno.env.get("FACTCHECK_API_KEY") },
    { fetch, store, embed },
  );
  return json(report);
});
