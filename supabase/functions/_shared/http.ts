// Helpers shared by the Edge Functions (Deno only).
import { UserError } from "./errors.ts";
import { callerNetwork } from "./caller.ts";
import { signReport } from "./sign.ts";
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

/** Key for signing reports (see sign.ts). Falls back to HASH_SALT so no new secret is needed. */
export const SIGNING_SECRET = Deno.env.get("SHARE_SECRET") ?? `share:${SALT}`;

/** A report with Trustek's signature, so it can be shared later. */
export const signed = <T extends object>(report: T) => signReport(report, SIGNING_SECRET);

/** Salted one-way hash of a phone number or UPI ID. */
export const hashValue = (value: string) => anonymize(value.toLowerCase(), `id:${SALT}`);

/** A salted hash of the caller's network. Raw addresses are never stored. */
export const clientId = (request: Request) =>
  anonymize(callerNetwork(request.headers.get("x-forwarded-for")?.split(",")[0].trim() || request.headers.get("cf-connecting-ip") || "unknown"), SALT);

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
  return store.rateLimited(key, limit, windowSeconds).catch((error) => {
    // Let the check through so a database hiccup doesn't take the site down, but leave a trace in the logs.
    console.error(`rate limit lookup failed for ${key.split(":")[0]}:`, error instanceof Error ? error.message : error);
    return false;
  });
}

/**
 * Per-caller limits (a minute, a day) plus a site-wide daily cap for one tool. The daily cap keeps a flood of requests
 * (from many addresses at once) inside the free quotas of Google's threat lists, Fact Check and Gemini.
 * Set DAILY_CHECK_LIMIT to change the cap (default 3000 checks per tool per day).
 */
export async function overLimit(store: Store | undefined, request: Request, tool: string, perMinute: number): Promise<string | null> {
  const caller = await clientId(request);
  if (await rateLimited(store, `${tool}:${caller}`, perMinute)) return "Too many checks. Wait a minute and try again.";
  const daily = Number(Deno.env.get("DAILY_CHECK_LIMIT")) || 3000;
  // Without this, one caller could use up everyone's checks for the day in a few hours.
  if (await rateLimited(store, `${tool}-day:${caller}`, Math.ceil(daily / 5), 86400)) return "You've used today's checks. Please try again tomorrow.";
  if (await rateLimited(store, `${tool}:all`, daily, 86400)) return "Trustek has hit today's limit for free checks. Please try again tomorrow.";
  return null;
}

/** Largest request body the functions accept. Reviews and articles are text, so 1 MB is plenty. */
const MAX_BODY_BYTES = 1_000_000;

async function readBody(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get("content-length"));
  if (declared > MAX_BODY_BYTES) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    all.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(all);
}

/** Wrap a POST handler with CORS, method checks and JSON parsing. */
export function servePost(handler: (body: Record<string, unknown>, request: Request) => Promise<Response>) {
  Deno.serve(async (request) => withCors(await handle(request), request));
  async function handle(request: Request): Promise<Response> {
    if (request.method === "OPTIONS") return new Response(null, { status: 204 });
    if (request.method !== "POST") return json({ error: "Use POST." }, 405);
    const raw = await readBody(request);
    if (raw === null) return json({ error: "That's too much text for one check." }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ error: "Send a JSON body." }, 400);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Send a JSON object." }, 400);
    try {
      return await handler(body as Record<string, unknown>, request);
    } catch (error) {
      // Only messages written for people go back word for word; anything else stays in the logs.
      if (error instanceof UserError) return json({ error: error.message }, 400);
      console.error(error);
      return json({ error: "Something went wrong on our side. Please try again in a minute." }, 500);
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
