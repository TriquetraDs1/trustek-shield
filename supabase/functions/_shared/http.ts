// Helpers shared by the Edge Functions (Deno only).
import { anonymize, restStore, type Store } from "./store.ts";

// ALLOWED_ORIGIN: comma-separated list of sites (and the extension's chrome-extension:// origin) that may call
// the functions from a browser. Unset means any origin, which is fine for local testing only.
const ALLOWED = (Deno.env.get("ALLOWED_ORIGIN") ?? "*").split(",").map((o) => o.trim()).filter(Boolean);

export function corsHeaders(request?: Request): Record<string, string> {
  const origin = request?.headers.get("origin") ?? "";
  const allow = ALLOWED.includes("*") ? "*" : ALLOWED.includes(origin) ? origin : ALLOWED[0];
  return {
    "access-control-allow-origin": allow,
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
    vary: "origin",
  };
}

/** JSON response. servePost adds the CORS headers for the calling site. */
export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function withCors(response: Response, request: Request): Response {
  for (const [key, value] of Object.entries(corsHeaders(request))) response.headers.set(key, value);
  return response;
}

/** Supabase gives every function its project URL and service key, so the database is on when deployed. */
export function getStore(): Store | undefined {
  const url = Deno.env.get("SUPABASE_URL");
  const key = secretKey();
  return url && key ? restStore(fetch, url, key) : undefined;
}

/** The project's secret key: the new-style key when Supabase provides one, else the legacy service_role key. */
function secretKey(): string | undefined {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) {
    try {
      const parsed = JSON.parse(keys) as unknown;
      const first = typeof parsed === "string" ? parsed : Object.values(parsed as Record<string, unknown>).find((v) => typeof v === "string");
      if (typeof first === "string" && first) return first;
    } catch {
      if (keys.startsWith("sb_secret_")) return keys;
    }
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? undefined;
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
  Deno.serve(async (request) => withCors(await handle(request), request));
  async function handle(request: Request): Promise<Response> {
    if (request.method === "OPTIONS") return new Response(null, { status: 204 });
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
  }
}

declare const Supabase: { ai: { Session: new (model: string) => { run(input: string, options: { mean_pool: boolean; normalize: boolean }): Promise<number[]> } } };

let session: { run(input: string, options: { mean_pool: boolean; normalize: boolean }): Promise<number[]> } | null = null;
/** gte-small embeddings, built into Supabase Edge Functions at no extra cost. */
export async function embed(text: string): Promise<number[]> {
  session ??= new Supabase.ai.Session("gte-small");
  return Array.from(await session.run(text.slice(0, 2000), { mean_pool: true, normalize: true }));
}
