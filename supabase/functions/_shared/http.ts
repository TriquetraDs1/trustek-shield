// Helpers shared by the Edge Functions (Deno only).
import { anonymize, restStore, type Store } from "./store.ts";

export const corsHeaders = {
  "access-control-allow-origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  vary: "origin",
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "content-type": "application/json" } });

/** Supabase gives every function its project URL and service key, so the database is on when deployed. */
export function getStore(): Store | undefined {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  return url && key ? restStore(fetch, url, key) : undefined;
}

const SALT = Deno.env.get("HASH_SALT") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "trustek-local";

/** A salted hash of the caller's address. Raw addresses are never stored. */
export const clientId = (request: Request) =>
  anonymize(request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? request.headers.get("cf-connecting-ip") ?? "unknown", SALT);

const recent = new Map<string, number[]>();
function localLimit(key: string, limit: number, windowSeconds: number): boolean {
  const now = Date.now();
  const hits = (recent.get(key) ?? []).filter((t) => now - t < windowSeconds * 1000);
  hits.push(now);
  recent.set(key, hits);
  return hits.length > limit;
}

/** Shared limit in the database when there is one; per-instance burst limit otherwise. */
export async function rateLimited(store: Store | undefined, key: string, limit: number, windowSeconds = 60): Promise<boolean> {
  if (localLimit(key, limit, windowSeconds)) return true;
  if (!store) return false;
  return store.rateLimited(key, limit, windowSeconds).catch(() => false);
}

/** Wrap a POST handler with CORS, method checks and JSON parsing. */
export function servePost(handler: (body: Record<string, unknown>, request: Request) => Promise<Response>) {
  Deno.serve(async (request) => {
    if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
    if (request.method !== "POST") return json({ error: "Use POST." }, 405);
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Send a JSON body." }, 400);
    }
    if (!body || typeof body !== "object") return json({ error: "Send a JSON object." }, 400);
    try {
      return await handler(body as Record<string, unknown>, request);
    } catch (error) {
      console.error(error);
      return json({ error: error instanceof Error ? error.message : "Something went wrong." }, 400);
    }
  });
}

declare const Supabase: { ai: { Session: new (model: string) => { run(input: string, options: { mean_pool: boolean; normalize: boolean }): Promise<number[]> } } };

let session: { run(input: string, options: { mean_pool: boolean; normalize: boolean }): Promise<number[]> } | null = null;
/** gte-small embeddings, built into Supabase Edge Functions at no extra cost. */
export async function embed(text: string): Promise<number[]> {
  session ??= new Supabase.ai.Session("gte-small");
  return Array.from(await session.run(text.slice(0, 2000), { mean_pool: true, normalize: true }));
}
