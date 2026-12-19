// Supabase Edge Function: POST { "url": "..." } -> ScanReport JSON.
// Secrets: WEB_RISK_API_KEY, URLHAUS_AUTH_KEY, optional SCREENSHOT_WORKER_URL/SECRET, USE_MODEL. See DEPLOY.md.
import { clientId, getStore, json, rateLimited, servePost } from "../_shared/http.ts";
import { runScan } from "../_shared/scan/index.ts";

const store = getStore();

servePost(async (body, request) => {
  if (await rateLimited(store, `scan:${await clientId(request)}`, 20)) return json({ error: "Too many checks. Wait a minute and try again." }, 429);
  if (typeof body.url !== "string") return json({ error: "Missing url." }, 400);
  const report = await runScan(
    body.url,
    {
      WEB_RISK_API_KEY: Deno.env.get("WEB_RISK_API_KEY"),
      SAFE_BROWSING_API_KEY: Deno.env.get("SAFE_BROWSING_API_KEY"),
      URLHAUS_AUTH_KEY: Deno.env.get("URLHAUS_AUTH_KEY"),
      SCREENSHOT_WORKER_URL: Deno.env.get("SCREENSHOT_WORKER_URL"),
      SCREENSHOT_WORKER_SECRET: Deno.env.get("SCREENSHOT_WORKER_SECRET"),
      USE_MODEL: Deno.env.get("USE_MODEL"),
    },
    { fetch, store },
  );
  return json(report);
});
