// Supabase Edge Function: POST { "url": "..." } or { "text": "..." } -> NewsReport JSON.
// Deploy: supabase functions deploy check-news --no-verify-jwt
// Secrets: supabase secrets set FACTCHECK_API_KEY=...
import { runNewsCheck } from "../_shared/news/index.ts";

const corsHeaders = {
  "access-control-allow-origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "content-type": "application/json" } });

const recent = new Map<string, number[]>();
function rateLimited(key: string): boolean {
  const now = Date.now();
  const hits = (recent.get(key) ?? []).filter((t) => now - t < 60_000);
  hits.push(now);
  recent.set(key, hits);
  return hits.length > 10;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);
  const client = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  if (rateLimited(client)) return json({ error: "Too many checks. Wait a minute and try again." }, 429);

  let body: { url?: unknown; text?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: "Send JSON like {\"url\": \"...\"} or {\"text\": \"...\"}." }, 400);
  }
  const url = typeof body.url === "string" ? body.url : undefined;
  const text = typeof body.text === "string" ? body.text : undefined;
  try {
    return json(await runNewsCheck({ url, text }, { FACTCHECK_API_KEY: Deno.env.get("FACTCHECK_API_KEY") }, { fetch }));
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Check failed." }, 400);
  }
});
