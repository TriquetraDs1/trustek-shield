// Supabase Edge Function: POST { kind: "auto" | "message" | "email" | "identifier", text } -> MessageReport JSON.
// Checks SMS and WhatsApp messages, emails, phone numbers and UPI IDs. Uses the same secrets as scan-url.
import { clientId, embed, getStore, hashValue, json, overLimit, rateLimited, servePost, signed } from "../_shared/http.ts";
import { isDemoMessage } from "../_shared/message/demo.ts";
import { isTrial } from "../_shared/site/alerts.ts";
import { runAutoCheck, runEmailCheck, runIdentifierCheck, runMessageCheck } from "../_shared/message/index.ts";

const store = getStore();

servePost(async (body, request) => {
  const limited = await overLimit(store, request, "message", 15);
  if (limited) return json({ error: limited }, 429);
  if (typeof body.text !== "string") return json({ error: "Send text." }, 400);
  const env = {
    SAFE_BROWSING_API_KEY: Deno.env.get("SAFE_BROWSING_API_KEY"),
    SCREENSHOT_WORKER_URL: Deno.env.get("SCREENSHOT_WORKER_URL"),
    SCREENSHOT_WORKER_SECRET: Deno.env.get("SCREENSHOT_WORKER_SECRET"),
    USE_MODEL: Deno.env.get("USE_MODEL"),
  };
  const deps = { fetch, store, hash: hashValue, embed, background: true };
  const report =
    body.kind === "email" ? await runEmailCheck(body.text, env, deps)
    : body.kind === "identifier" ? await runIdentifierCheck(body.text, deps)
    : body.kind === "message" ? await runMessageCheck(body.text, env, deps)
    : await runAutoCheck(body.text, env, deps);
  // Only the scam types are counted (for the Scam alerts page), never the message.
  // Each person counts once a day for each type, and our own examples and tests don't count.
  if (store && report.scamTypes.length && !isTrial(body) && !isDemoMessage(body.text)) {
    const caller = await clientId(request);
    const first = await Promise.all(report.scamTypes.map(async (type) => !(await rateLimited(store, `stat:${type}:${caller}`, 1, 86400))));
    await store.bumpScamStats(report.scamTypes.filter((_, i) => first[i])).catch((e) => console.error("scam stats:", e));
  }
  return json(await signed(report));
});
