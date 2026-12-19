// Supabase Edge Function: POST { "url": "..." } -> ScanReport JSON.
// Deploy: supabase functions deploy scan-url --no-verify-jwt
// Secrets: supabase secrets set WEB_RISK_API_KEY=... URLHAUS_AUTH_KEY=...
import { runScan } from "../_shared/scan/index.ts";

const corsHeaders = {
  "access-control-allow-origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "content-type": "application/json" } });

// Best-effort per-instance rate limit. Each instance is short-lived, so this only stops bursts.
const recent = new Map<string, number[]>();
const LIMIT = 20;
const WINDOW_MS = 60_000;
function rateLimited(key: string): boolean {
  const now = Date.now();
  const hits = (recent.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  hits.push(now);
  recent.set(key, hits);
  return hits.length > LIMIT;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);

  const client = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  if (rateLimited(client)) return json({ error: "Too many checks. Wait a minute and try again." }, 429);

  let url: unknown;
  try {
    ({ url } = await request.json());
  } catch {
    return json({ error: "Send JSON like {\"url\": \"example.com\"}." }, 400);
  }
  if (typeof url !== "string") return json({ error: "Missing url." }, 400);

  try {
    const report = await runScan(
      url,
      {
        WEB_RISK_API_KEY: Deno.env.get("WEB_RISK_API_KEY"),
        SAFE_BROWSING_API_KEY: Deno.env.get("SAFE_BROWSING_API_KEY"),
        URLHAUS_AUTH_KEY: Deno.env.get("URLHAUS_AUTH_KEY"),
      },
      { fetch },
    );
    return json(report);
  } catch (error) {
    // parseTarget errors are written for people, so pass them through.
    return json({ error: error instanceof Error ? error.message : "Scan failed." }, 400);
  }
});
