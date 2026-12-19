/**
 * Database access for the checks, through Supabase's REST API (PostgREST).
 * Plain fetch only, so it runs in Edge Functions, Node scripts and tests alike.
 * The tables and functions it calls are defined in supabase/migrations.
 */
import type { FetchLike } from "./scan/types.ts";

export type BlockStatus = "pending" | "confirmed" | "rejected";
export type BlockSource = "community" | "ct_log" | "manual";

export interface BlockEntry {
  domain: string;
  status: BlockStatus;
  source: BlockSource;
  reason: string | null;
  reporters: number;
  safe_votes?: number;
  first_seen: string;
}

export interface CommunityReport {
  url: string;
  domain: string;
  kind: "scam" | "safe";
  note: string | null;
  reporter: string;
}

export interface FeedbackRow {
  tool: "website" | "news" | "reviews";
  subject: string | null;
  verdict: string;
  correct: boolean;
  comment?: string | null;
  signals: Record<string, string>;
  version: string;
  reporter: string;
}

export interface StoredFactCheck {
  claim: string;
  claimant: string | null;
  publisher: string;
  publisher_site: string | null;
  url: string;
  title: string | null;
  rating: string;
  rating_text: string;
  review_date: string | null;
  language: string | null;
  similarity?: number;
}

export interface ImageMatch {
  hash: string;
  distance: number;
  label: string;
  source_url: string;
  publisher: string | null;
  rating: string | null;
}

export interface EvalSample {
  input: string;
  label: "phishing" | "benign";
  source: string | null;
  verdict: string;
  risk_score: number;
  signals: Record<string, string>;
  run_date?: string;
}

export interface Store {
  /** Blocklist entries for any of these domains. */
  blocklist(domains: string[]): Promise<BlockEntry[]>;
  /** Queue a domain for review. Never changes an entry that already exists (e.g. one already reviewed). */
  addBlockCandidate(entry: { domain: string; source: BlockSource; reason: string }): Promise<void>;
  addReport(report: CommunityReport): Promise<void>;
  addFeedback(row: FeedbackRow): Promise<void>;
  /** Fact-checks whose claim embedding is close to this one (cosine similarity). */
  matchFactChecks(embedding: number[], minSimilarity: number, count: number): Promise<StoredFactCheck[]>;
  saveFactChecks(rows: Array<StoredFactCheck & { embedding: number[] | null }>): Promise<void>;
  /** Known fact-checked images within this Hamming distance of a 64-bit hash. */
  matchImage(hash: string, maxDistance: number): Promise<ImageMatch[]>;
  addEvalSamples(rows: EvalSample[]): Promise<void>;
  /** Labelled samples from the last N days, newest first. */
  evalSamples(days: number): Promise<EvalSample[]>;
  /** Website feedback rows from the last N days. */
  feedback(days: number, tool?: FeedbackRow["tool"]): Promise<FeedbackRow[]>;
  /** Counts one hit against a shared limit; true when the caller is over it. */
  rateLimited(key: string, limit: number, windowSeconds: number): Promise<boolean>;
}

/** Store backed by Supabase REST. Use the service-role key only on the server. */
export function restStore(fetchFn: FetchLike, supabaseUrl: string, serviceKey: string): Store {
  const base = `${supabaseUrl.replace(/\/$/, "")}/rest/v1`;
  // New-style secret keys (sb_secret_...) aren't JWTs and go only in the apikey header; legacy service_role keys also go in Authorization.
  const headers: Record<string, string> = { apikey: serviceKey, "content-type": "application/json", ...(serviceKey.startsWith("eyJ") ? { authorization: `Bearer ${serviceKey}` } : {}) };

  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetchFn(`${base}${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> | undefined) } });
    if (!response.ok) throw new Error(`Database request failed (HTTP ${response.status})`);
    const text = await response.text();
    return (text ? JSON.parse(text) : null) as T;
  }
  const rpc = <T>(name: string, args: unknown) => call<T>(`/rpc/${name}`, { method: "POST", body: JSON.stringify(args) });
  const insert = (table: string, rows: unknown, onConflict: "error" | "merge" | "ignore" = "error") =>
    call<null>(`/${table}`, {
      method: "POST",
      body: JSON.stringify(rows),
      headers: { prefer: onConflict === "error" ? "return=minimal" : `resolution=${onConflict === "merge" ? "merge" : "ignore"}-duplicates,return=minimal` },
    });
  const list = (values: string[]) => `(${values.map((v) => `"${v.replace(/["\\]/g, "")}"`).join(",")})`;

  return {
    blocklist: (domains) =>
      domains.length ? call<BlockEntry[]>(`/blocklist_view?domain=in.${encodeURIComponent(list(domains))}&select=*`) : Promise.resolve([]),
    addBlockCandidate: (entry) => insert("blocklist?on_conflict=domain", { ...entry, status: "pending" }, "ignore").then(() => undefined),
    addReport: (report) => insert("community_reports", report).then(() => undefined),
    addFeedback: (row) => insert("feedback", row).then(() => undefined),
    matchFactChecks: (embedding, minSimilarity, count) =>
      rpc<StoredFactCheck[]>("match_fact_checks", { query_embedding: embedding, min_similarity: minSimilarity, match_count: count }),
    saveFactChecks: (rows) => (rows.length ? insert("fact_checks?on_conflict=url", rows, "merge").then(() => undefined) : Promise.resolve()),
    matchImage: (hash, maxDistance) => rpc<ImageMatch[]>("match_image", { query_hash: hexToSigned64(hash), max_distance: maxDistance }),
    addEvalSamples: (rows) => (rows.length ? insert("eval_samples", rows).then(() => undefined) : Promise.resolve()),
    evalSamples: (days) =>
      call<EvalSample[]>(`/eval_samples?select=input,label,source,verdict,risk_score,signals,run_date&run_date=gte.${new Date(Date.now() - days * 864e5).toISOString().slice(0, 10)}&order=run_date.desc&limit=20000`),
    feedback: (days, tool = "website") =>
      call<FeedbackRow[]>(`/feedback?select=tool,subject,verdict,correct,signals,version,reporter&tool=eq.${tool}&created_at=gte.${new Date(Date.now() - days * 864e5).toISOString()}&limit=20000`),
    rateLimited: (key, limit, windowSeconds) => rpc<boolean>("hit_rate_limit", { key_name: key, max_hits: limit, window_seconds: windowSeconds }),
  };
}

/** Postgres bigint is signed, so a 64-bit hash is stored as its two's-complement value. */
export function hexToSigned64(hex: string): string {
  return BigInt.asIntN(64, BigInt(`0x${hex}`)).toString();
}

export function signed64ToHex(value: string | number): string {
  return BigInt.asUintN(64, BigInt(value)).toString(16).padStart(16, "0");
}

/** Number of differing bits between two 64-bit hex hashes. */
export function hammingDistance(a: string, b: string): number {
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let count = 0;
  while (x) {
    count += Number(x & 1n);
    x >>= 1n;
  }
  return count;
}

/** One-way hash of a client address, so rate limits and reports never store raw IPs. */
export async function anonymize(value: string, salt: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${value}`));
  return [...new Uint8Array(bytes)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** In-memory store for tests and local development without a database. */
export function memoryStore(seed: Partial<{ blocklist: BlockEntry[]; factChecks: Array<StoredFactCheck & { embedding: number[] }>; images: ImageMatch[] }> = {}) {
  const state = {
    blocklist: [...(seed.blocklist ?? [])],
    reports: [] as CommunityReport[],
    feedback: [] as FeedbackRow[],
    factChecks: [...(seed.factChecks ?? [])],
    images: [...(seed.images ?? [])],
    hits: new Map<string, number[]>(),
    evalSamples: [] as EvalSample[],
  };
  const cosine = (a: number[], b: number[]) => {
    let dot = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      na += a[i] * a[i];
      nb += b[i] * b[i];
    }
    return na && nb ? dot / Math.sqrt(na * nb) : 0;
  };
  const store: Store = {
    blocklist: async (domains) => state.blocklist.filter((e) => domains.includes(e.domain)),
    addBlockCandidate: async (entry) => {
      if (!state.blocklist.some((e) => e.domain === entry.domain)) {
        state.blocklist.push({ ...entry, status: "pending", reporters: 0, first_seen: new Date().toISOString() });
      }
    },
    addReport: async (report) => {
      state.reports.push(report);
      const reporters = new Set(state.reports.filter((r) => r.domain === report.domain && r.kind === "scam").map((r) => r.reporter)).size;
      const existing = state.blocklist.find((e) => e.domain === report.domain);
      if (existing) existing.reporters = reporters;
      else if (report.kind === "scam") state.blocklist.push({ domain: report.domain, status: "pending", source: "community", reason: report.note, reporters, first_seen: new Date().toISOString() });
    },
    addFeedback: async (row) => void state.feedback.push(row),
    addEvalSamples: async (rows) => void state.evalSamples.push(...rows),
    evalSamples: async () => [...state.evalSamples],
    feedback: async (_days, tool = "website") => state.feedback.filter((f) => f.tool === tool),
    matchFactChecks: async (embedding, minSimilarity, count) =>
      state.factChecks
        .map(({ embedding: e, ...row }) => ({ ...row, similarity: cosine(embedding, e) }))
        .filter((r) => r.similarity >= minSimilarity)
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, count),
    saveFactChecks: async (rows) => {
      for (const row of rows) {
        if (!row.embedding) continue;
        state.factChecks = state.factChecks.filter((r) => r.url !== row.url);
        state.factChecks.push({ ...row, embedding: row.embedding });
      }
    },
    matchImage: async (hash, maxDistance) =>
      state.images
        .map((img) => ({ ...img, distance: hammingDistance(hash, img.hash) }))
        .filter((m) => m.distance <= maxDistance)
        .sort((a, b) => a.distance - b.distance),
    rateLimited: async (key, limit, windowSeconds) => {
      const now = Date.now();
      const hits = (state.hits.get(key) ?? []).filter((t) => now - t < windowSeconds * 1000);
      hits.push(now);
      state.hits.set(key, hits);
      return hits.length > limit;
    },
  };
  return { store, state };
}
