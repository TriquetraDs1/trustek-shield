/**
 * Database access for the checks, through Supabase's REST API (PostgREST).
 * Plain fetch only, so it runs in Edge Functions, Node scripts and tests alike.
 * The tables and functions it calls are defined in supabase/migrations.
 */
import type { FetchLike } from "./scan/types.ts";
import type { Headline } from "./news/headlines.ts";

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

/** Where the nightly accuracy test (scripts/eval/website-eval.ts) gets its links. */
export const NIGHTLY_SOURCES = { phishing: "OpenPhish", curated: "curated list", popular: "Tranco top sites" } as const;
export type NightlyResult = Pick<EvalSample, "label" | "verdict" | "run_date">;

export interface SharedReport {
  id: string;
  tool: "website" | "news" | "reviews" | "message";
  report: unknown;
  created_at?: string;
}

export interface IdentifierReport {
  kind: "phone" | "upi" | "email";
  value_hash: string;
  category: string | null;
  note: string | null;
  reporter: string;
}

export interface IdentifierStats {
  reporters: number;
  last_report: string | null;
  categories: string[] | null;
}

export interface Appeal {
  domain: string;
  url: string;
  contact: string;
  note: string | null;
  reporter: string;
}

/** How many people who used the appeal form are waiting for an answer. */
export interface WaitingAppeals {
  count: number;
  oldest: string | null;
  newestId: number | null;
}

export interface ScamStat {
  day: string;
  category: string;
  hits: number;
}

export interface BrandWatch {
  domain: string;
  label: string;
  contact: string;
  token: string;
  verified: boolean;
}

export interface BrandAlert {
  id?: number;
  brand: string;
  lookalike: string;
  reason: string | null;
  notified?: boolean;
  created_at?: string;
}

export interface KnownScam {
  host: string;
  name: string;
  source: string;
  reached: boolean;
}

export type ScamCategory = "phishing" | "scam" | "fraud" | "betting";

/** An address seen on a public list today, saved by the daily agent without opening the page. */
export interface ListedScam {
  host: string;
  name: string;
  source: string;
  category: ScamCategory;
}

/** One bulk-scanned site. No label: being on the list doesn't make a site safe or a scam. */
export interface SiteScan {
  host: string;
  country: string;
  /** Sort of site: bank, government, education, shop... (scripts/agent/india/sites.ts) */
  kind: string;
  source: string;
  verdict: string;
  risk_score: number;
  /** What the server answered with. 400 and up means the page itself couldn't be read. */
  http_status: number;
  signals: Record<string, string>;
  scanner_version: string;
  scanned_at: string;
  /** Kept by the site agents (scripts/agent/sites). Bulk imports leave these out. */
  standing?: SiteStanding;
  first_scanned?: string;
  clean_since?: string | null;
  scans?: number;
  misses?: number;
  next_check?: string;
}

/** What the site agents think of a site. The rules are in scripts/agent/sites/standing.ts. */
export type SiteStanding = "scam" | "flagged" | "trusted" | "unproven" | "gone";

/** What the database already knows about an address. All null when it knows nothing. */
export interface SiteFacts {
  host: string;
  standing: SiteStanding | null;
  clean_since: string | null;
  first_scanned: string | null;
  scans: number | null;
  misses: number | null;
  /** The kind of public list it's on, if any. */
  listed: ScamCategory | null;
}

export interface ScanTotals {
  /** Scans done, counting a site again each time it's looked at. */
  checked: number;
  checkedToday: number;
  sites: number;
  trusted: number;
  flagged: number;
  scams: number;
  scamsOnline: number;
  since: string | null;
}

export interface KnownScamMatch {
  host: string;
  source: string;
  /** Missing on rows saved before categories existed; treat as phishing. */
  category?: ScamCategory;
  first_seen: string;
  /** 1 for the same address, lower for a similar name. */
  similarity: number;
}

/** An example scam message from data/scam-messages. */
export interface ScamMessage {
  words: string;
  kind: string;
  lang: string;
  origin: "reported" | "written";
  message: string;
}

export interface ScamMessageMatch {
  kind: string;
  origin: ScamMessage["origin"];
  /** 0 to 1: the share of three-letter pieces the two texts have in common. */
  similarity: number;
}

/** One kind of scam going around in India, kept by the scam research agents (scripts/agent/scams). */
export interface ScamFindingRow {
  kind: string;
  title: string;
  status: "confirmed" | "watch";
  summary: string;
  publishers: number;
  official: boolean;
  evidence: unknown[];
  objections: unknown[];
  trustek_type: string | null;
  lures_tried: number;
  lures_caught: number;
  last_seen: string | null;
  updated_at: string;
}

export interface Store {
  scamFindings(): Promise<ScamFindingRow[]>;
  /** Save findings, replacing the row for the same kind. Its first-seen date is kept. */
  saveScamFindings(rows: ScamFindingRow[]): Promise<void>;
  /** Remember scam addresses from public lists. Ones already saved keep their first-seen date. */
  saveKnownScams(rows: KnownScam[]): Promise<void>;
  /** Add or refresh addresses from today's lists (updates category, source and last seen). */
  listKnownScams(rows: ListedScam[]): Promise<void>;
  /** Forget addresses no list has shown for keepDays, then the oldest above maxRows. Returns rows left. */
  pruneKnownScams(keepDays: number, maxRows: number): Promise<number>;
  /** Delete agent-collected training samples older than keepDays. Returns how many went. */
  pruneAgentSamples(keepDays: number): Promise<number>;
  /** Every saved address (for the daily agent; up to 500,000). */
  allKnownScamHosts(): Promise<Set<string>>;
  /** Replace all example scam messages with these. */
  replaceScamMessages(rows: ScamMessage[]): Promise<void>;
  /** The closest reported and the closest written example, if at least this similar. */
  matchScamMessage(words: string, minSimilarity: number): Promise<ScamMessageMatch[]>;
  /** Save bulk scans. A site scanned again replaces its earlier row. */
  saveSiteScans(rows: SiteScan[]): Promise<void>;
  siteScanCount(country?: string): Promise<number>;
  /** Sites whose next check is due, longest overdue first. */
  dueSites(max: number): Promise<Array<Pick<SiteScan, "host" | "country" | "kind" | "source">>>;
  /** Which of these addresses have never been scanned. */
  unscannedHosts(hosts: string[]): Promise<string[]>;
  siteFacts(hosts: string[]): Promise<Map<string, SiteFacts>>;
  /** Listed scam addresses (not betting) to open: ones never opened, newest first, or ones that were online over three days ago. */
  scamsToOpen(which: "new" | "online", max: number): Promise<string[]>;
  markScamsChecked(rows: Array<{ host: string; online: boolean }>): Promise<void>;
  /** Add a round to today's numbers. Returns the new totals. */
  finishScanRound(round: { checked: number; answered: number; newSites: number }): Promise<ScanTotals>;
  /** The totals after the last round, or null before the first. */
  scanTotals(): Promise<{ totals: ScanTotals; updated_at: string } | null>;
  /** Save recent news headlines. Ones already saved are left alone. */
  saveHeadlines(rows: Headline[]): Promise<void>;
  /** Headlines sharing at least minShared words with these, best first (up to 100). */
  matchHeadlines(words: string[], minShared: number): Promise<Headline[]>;
  /** When the oldest and newest saved headlines were seen, or null when there are none. */
  headlineRange(): Promise<{ oldest: string; newest: string } | null>;
  /** Delete headlines older than keepDays, then the oldest above maxRows. Returns rows left. */
  pruneHeadlines(keepDays: number, maxRows: number): Promise<number>;
  /** Size of the whole database in bytes. The free plan stops accepting writes at 500 MB. */
  databaseSize(): Promise<number>;
  /** Bytes per table, indexes included. */
  tableSizes(): Promise<Record<string, number>>;
  /** The saved headline of one of these addresses, or null. */
  headlineAt(urls: string[]): Promise<string | null>;
  /** One part of the list of every listed scam address (scan/scam-index.ts), or null when there is none. */
  scamIndexPart(part: number): Promise<string | null>;
  saveScamIndex(rows: Array<{ part: number; data: string }>): Promise<void>;
  /** Which of these hosts are already saved. */
  knownScamHosts(hosts: string[]): Promise<Set<string>>;
  /** The same address, or the closest name above the limit. */
  matchKnownScam(host: string, name: string, minSimilarity: number): Promise<KnownScamMatch | null>;
  /** How many links the training agent has handled since a date. */
  trainingProgress(since: string): Promise<{ scams: number; real: number }>;
  /** Blocklist entries for any of these domains. */
  blocklist(domains: string[]): Promise<BlockEntry[]>;
  /** Queue a domain for review. Never changes an entry that already exists (e.g. one already reviewed). */
  addBlockCandidate(entry: { domain: string; source: BlockSource; reason: string }): Promise<void>;
  addReport(report: CommunityReport): Promise<void>;
  addFeedback(row: FeedbackRow): Promise<void>;
  /** Fact-checks whose claim embedding is close to this one (cosine similarity). */
  matchFactChecks(embedding: number[], minSimilarity: number, count: number): Promise<StoredFactCheck[]>;
  saveFactChecks(rows: Array<StoredFactCheck & { embedding: number[] | null }>): Promise<void>;
  /** Which of these fact-check addresses are already in the archive. */
  savedFactChecks(urls: string[]): Promise<Set<string>>;
  /** Known fact-checked images within this Hamming distance of a 64-bit hash. */
  matchImage(hash: string, maxDistance: number): Promise<ImageMatch[]>;
  addEvalSamples(rows: EvalSample[]): Promise<void>;
  /** Labelled samples from the last N days, newest first. */
  evalSamples(days: number): Promise<EvalSample[]>;
  /** Only the nightly test's results, without the evidence: evalSamples also holds the daily agent's, too many for a web request. */
  nightlyResults(days: number): Promise<NightlyResult[]>;
  /** Website feedback rows from the last N days. */
  feedback(days: number, tool?: FeedbackRow["tool"]): Promise<FeedbackRow[]>;
  /** Counts one hit against a shared limit; true when the caller is over it. */
  rateLimited(key: string, limit: number, windowSeconds: number): Promise<boolean>;
  /** Rank in the Tranco top-sites list, or null when the domain isn't in the top 100,000. */
  popularity(domain: string): Promise<number | null>;
  savePopular(rows: Array<{ domain: string; rank: number }>): Promise<void>;
  saveShared(row: SharedReport): Promise<void>;
  /** A shared report that hasn't expired, or null. */
  getShared(id: string): Promise<SharedReport | null>;
  addIdentifierReport(row: IdentifierReport): Promise<void>;
  /** How many different people reported this phone number, UPI ID or email in the last 180 days. */
  identifierStats(valueHash: string): Promise<IdentifierStats>;
  addAppeal(row: Appeal): Promise<void>;
  waitingAppeals(): Promise<WaitingAppeals>;
  /** Adds one to today's count for each scam type. */
  bumpScamStats(categories: string[]): Promise<void>;
  scamStats(days: number): Promise<ScamStat[]>;
  /** Reviewed scam sites first seen in the last N days. */
  recentBlocklist(days: number): Promise<BlockEntry[]>;
  getBrand(domain: string): Promise<BrandWatch | null>;
  /** Registers a brand, or replaces an unverified registration. */
  saveBrand(row: BrandWatch): Promise<void>;
  verifiedBrands(): Promise<BrandWatch[]>;
  /** Records a lookalike for a brand. True when it is new. */
  addBrandAlert(row: BrandAlert): Promise<boolean>;
  unnotifiedBrandAlerts(): Promise<BrandAlert[]>;
  markBrandAlertsNotified(ids: number[]): Promise<void>;
}

/** Store backed by Supabase REST. Use the service-role key only on the server. */
export function restStore(fetchFn: FetchLike, supabaseUrl: string, serviceKey: string): Store {
  const base = `${supabaseUrl.replace(/\/$/, "")}/rest/v1`;
  // New-style secret keys (sb_secret_...) aren't JWTs and go only in the apikey header; legacy service_role keys also go in Authorization.
  const headers: Record<string, string> = { apikey: serviceKey, "content-type": "application/json", ...(serviceKey.startsWith("eyJ") ? { authorization: `Bearer ${serviceKey}` } : {}) };

  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetchFn(`${base}${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> | undefined) } });
    const text = await response.text();
    if (!response.ok) {
      // For the logs: which table or function, and Postgres's error code. Never the rows themselves.
      const cause = `${path.split("?")[0]} ${text.match(/"code":\s*"(\w+)"/)?.[1] ?? ""}`.trim();
      throw Object.assign(new Error(`Database request failed (HTTP ${response.status})`), { cause });
    }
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

  /** Supabase returns at most 1,000 rows a request, whatever the limit says, so read page by page. */
  async function pages<T>(path: string, max = 60000): Promise<T[]> {
    const all: T[] = [];
    while (all.length < max) {
      const page = await call<T[]>(`${path}&limit=1000&offset=${all.length}`);
      all.push(...page);
      if (page.length < 1000) break;
    }
    return all;
  }
  async function count(path: string): Promise<number> {
    const response = await fetchFn(`${base}${path}`, { method: "HEAD", headers: { ...headers, prefer: "count=exact" } });
    if (!response.ok) throw new Error(`Database request failed (HTTP ${response.status})`);
    return Number(response.headers.get("content-range")?.split("/")[1] ?? 0);
  }

  return {
    saveKnownScams: (rows) => (rows.length ? insert("known_scams?on_conflict=host", rows, "ignore").then(() => undefined) : Promise.resolve()),
    listKnownScams: (rows) => {
      const now = new Date().toISOString();
      return rows.length ? insert("known_scams?on_conflict=host", rows.map((row) => ({ ...row, last_seen: now })), "merge").then(() => undefined) : Promise.resolve();
    },
    pruneKnownScams: async (keepDays, maxRows) => Number(await rpc<number>("prune_known_scams", { keep_days: keepDays, max_rows: maxRows })),
    allKnownScamHosts: async () => new Set((await pages<{ host: string }>("/known_scams?select=host&order=host", 500000)).map((r) => r.host)),
    pruneAgentSamples: async (keepDays) => Number(await rpc<number>("prune_agent_samples", { keep_days: keepDays })),
    saveSiteScans: (rows) => (rows.length ? insert("site_scans?on_conflict=host", rows, "merge").then(() => undefined) : Promise.resolve()),
    siteScanCount: (country) => count(`/site_scans?select=host${country ? `&country=eq.${encodeURIComponent(country)}` : ""}`),
    dueSites: async (max) => (await pages<Pick<SiteScan, "host" | "country" | "kind" | "source">>(`/site_scans?select=host,country,kind,source&next_check=lte.${new Date().toISOString()}&order=next_check,host`, max)).slice(0, max),
    unscannedHosts: async (hosts) => {
      const fresh: string[] = [];
      for (let i = 0; i < hosts.length; i += 1000) fresh.push(...(await rpc<string[]>("unscanned_hosts", { hosts: hosts.slice(i, i + 1000) })));
      return fresh;
    },
    siteFacts: async (hosts) => {
      const facts = new Map<string, SiteFacts>();
      for (let i = 0; i < hosts.length; i += 1000) for (const row of await rpc<SiteFacts[]>("site_facts", { hosts: hosts.slice(i, i + 1000) })) facts.set(row.host, row);
      return facts;
    },
    scamsToOpen: async (which, max) => {
      const filter = which === "new" ? "checked_at=is.null&order=first_seen.desc,host" : `reached=is.true&checked_at=lt.${new Date(Date.now() - 3 * 864e5).toISOString()}&order=checked_at,host`;
      return (await pages<{ host: string }>(`/known_scams?select=host&category=neq.betting&${filter}`, max)).slice(0, max).map((r) => r.host);
    },
    markScamsChecked: async (rows) => {
      for (let i = 0; i < rows.length; i += 1000) {
        const batch = rows.slice(i, i + 1000);
        await rpc<null>("mark_scams_checked", { hosts: batch.map((r) => r.host), online: batch.map((r) => r.online) });
      }
    },
    finishScanRound: ({ checked, answered, newSites }) => rpc<ScanTotals>("finish_scan_round", { add_checked: checked, add_answered: answered, add_new: newSites }),
    scanTotals: async () => (await call<Array<{ totals: ScanTotals; updated_at: string }>>("/scan_totals?select=totals,updated_at"))[0] ?? null,
    saveHeadlines: (rows) => (rows.length ? insert("headlines?on_conflict=url", rows, "ignore").then(() => undefined) : Promise.resolve()),
    matchHeadlines: (words, minShared) => rpc<Headline[]>("match_headlines", { query_words: words, min_shared: minShared }),
    headlineRange: async () => {
      const [oldest, newest] = await Promise.all(["asc", "desc"].map((order) => call<Array<{ seen: string }>>(`/headlines?select=seen&seen=lte.${new Date().toISOString()}&order=seen.${order}&limit=1`)));
      return oldest[0] && newest[0] ? { oldest: oldest[0].seen, newest: newest[0].seen } : null;
    },
    headlineAt: async (urls) => {
      const all = [...new Set(urls.flatMap((url) => [url, url.split("?")[0]]))];
      return (await call<Array<{ title: string }>>(`/headlines?select=title&url=in.${encodeURIComponent(list(all))}&limit=1`))[0]?.title ?? null;
    },
    scamIndexPart: async (part) => (await call<Array<{ data: string }>>(`/scam_index?part=eq.${part}&select=data`))[0]?.data ?? null,
    saveScamIndex: async (rows) => {
      for (let i = 0; i < rows.length; i += 256) await insert("scam_index?on_conflict=part", rows.slice(i, i + 256), "merge");
    },
    pruneHeadlines: async (keepDays, maxRows) => Number(await rpc<number>("prune_headlines", { keep_days: keepDays, max_rows: maxRows })),
    databaseSize: () => rpc<number>("database_size", {}),
    tableSizes: () => rpc<Record<string, number>>("table_sizes", {}),
    scamFindings: () => call<ScamFindingRow[]>("/scam_findings?select=*&order=kind"),
    saveScamFindings: (rows) => (rows.length ? insert("scam_findings?on_conflict=kind", rows, "merge").then(() => undefined) : Promise.resolve()),
    knownScamHosts: async (hosts) => {
      const found = new Set<string>();
      for (let i = 0; i < hosts.length; i += 100) {
        const rows = await call<Array<{ host: string }>>(`/known_scams?select=host&host=in.${encodeURIComponent(list(hosts.slice(i, i + 100)))}`);
        for (const row of rows) found.add(row.host);
      }
      return found;
    },
    replaceScamMessages: async (rows) => {
      const loaded_at = new Date().toISOString();
      for (let i = 0; i < rows.length; i += 500) await insert("scam_messages?on_conflict=words", rows.slice(i, i + 500).map((row) => ({ ...row, loaded_at })), "merge");
      // Only after everything is saved, so a failed load never leaves the table empty.
      await call<null>(`/scam_messages?loaded_at=lt.${encodeURIComponent(loaded_at)}`, { method: "DELETE", headers: { prefer: "return=minimal" } });
    },
    matchScamMessage: (words, minSimilarity) => rpc<ScamMessageMatch[]>("match_scam_message", { query_words: words, min_similarity: minSimilarity }),
    matchKnownScam: async (host, name, minSimilarity) =>
      (await rpc<KnownScamMatch[]>("match_known_scam", { query_host: host, query_name: name, min_similarity: minSimilarity }))[0] ?? null,
    trainingProgress: async (since) => {
      const [scams, real] = await Promise.all([
        count(`/known_scams?select=host&first_seen=gte.${since}`),
        count(`/eval_samples?select=id&label=eq.benign&source=like.agent*&run_date=gte.${since}`),
      ]);
      return { scams, real };
    },
    blocklist: (domains) =>
      domains.length ? call<BlockEntry[]>(`/blocklist_view?domain=in.${encodeURIComponent(list(domains))}&select=*`) : Promise.resolve([]),
    addBlockCandidate: (entry) => insert("blocklist?on_conflict=domain", { ...entry, status: "pending" }, "ignore").then(() => undefined),
    addReport: (report) => insert("community_reports", report).then(() => undefined),
    addFeedback: (row) => insert("feedback", row).then(() => undefined),
    matchFactChecks: (embedding, minSimilarity, count) =>
      rpc<StoredFactCheck[]>("match_fact_checks", { query_embedding: embedding, min_similarity: minSimilarity, match_count: count }),
    saveFactChecks: (rows) => (rows.length ? insert("fact_checks?on_conflict=url", rows, "merge").then(() => undefined) : Promise.resolve()),
    savedFactChecks: async (urls) => {
      const found = new Set<string>();
      for (let i = 0; i < urls.length; i += 20) {
        const rows = await call<Array<{ url: string }>>(`/fact_checks?select=url&url=in.${encodeURIComponent(list(urls.slice(i, i + 20)))}`);
        for (const row of rows) found.add(row.url);
      }
      return found;
    },
    matchImage: (hash, maxDistance) => rpc<ImageMatch[]>("match_image", { query_hash: hexToSigned64(hash), max_distance: maxDistance }),
    addEvalSamples: (rows) => (rows.length ? insert("eval_samples", rows).then(() => undefined) : Promise.resolve()),
    evalSamples: (days) =>
      pages<EvalSample>(`/eval_samples?select=input,label,source,verdict,risk_score,signals,run_date&run_date=gte.${new Date(Date.now() - days * 864e5).toISOString().slice(0, 10)}&order=run_date.desc,id.desc`),
    nightlyResults: (days) =>
      pages<NightlyResult>(`/eval_samples?select=label,verdict,run_date&run_date=gte.${new Date(Date.now() - days * 864e5).toISOString().slice(0, 10)}&source=in.${encodeURIComponent(list(Object.values(NIGHTLY_SOURCES)))}&order=run_date.desc,id.desc`),
    feedback: (days, tool = "website") =>
      pages<FeedbackRow>(`/feedback?select=tool,subject,verdict,correct,signals,version,reporter&tool=eq.${tool}&created_at=gte.${new Date(Date.now() - days * 864e5).toISOString()}&order=id.desc`),
    rateLimited: (key, limit, windowSeconds) => rpc<boolean>("hit_rate_limit", { key_name: key, max_hits: limit, window_seconds: windowSeconds }),
    popularity: async (domain) => {
      const rows = await call<Array<{ rank: number }>>(`/popular_domains?domain=eq.${encodeURIComponent(domain)}&select=rank`);
      return rows[0]?.rank ?? null;
    },
    savePopular: async (rows) => {
      for (let i = 0; i < rows.length; i += 5000) {
        const now = new Date().toISOString();
        await insert("popular_domains?on_conflict=domain", rows.slice(i, i + 5000).map((r) => ({ ...r, updated_at: now })), "merge");
      }
    },
    saveShared: (row) => insert("shared_reports", row).then(() => undefined),
    getShared: async (id) => {
      const rows = await call<SharedReport[]>(`/shared_reports?id=eq.${encodeURIComponent(id)}&expires_at=gt.${new Date().toISOString()}&select=id,tool,report,created_at`);
      return rows[0] ?? null;
    },
    addIdentifierReport: (row) => insert("identifier_reports", row).then(() => undefined),
    identifierStats: async (valueHash) => {
      const rows = await rpc<IdentifierStats[]>("identifier_report_count", { hash: valueHash });
      return rows[0] ?? { reporters: 0, last_report: null, categories: null };
    },
    addAppeal: (row) => insert("appeals", row).then(() => undefined),
    waitingAppeals: async () => {
      const rows = await pages<{ id: number; created_at: string }>("/appeals?status=eq.open&select=id,created_at&order=id");
      return { count: rows.length, oldest: rows[0]?.created_at ?? null, newestId: rows.at(-1)?.id ?? null };
    },
    bumpScamStats: (categories) => (categories.length ? rpc<null>("bump_scam_stats", { categories }).then(() => undefined) : Promise.resolve()),
    scamStats: (days) => call<ScamStat[]>(`/scam_stats?day=gte.${new Date(Date.now() - days * 864e5).toISOString().slice(0, 10)}&select=day,category,hits&order=day.desc&limit=2000`),
    recentBlocklist: (days) =>
      call<BlockEntry[]>(`/blocklist_view?first_seen=gte.${new Date(Date.now() - days * 864e5).toISOString()}&status=eq.confirmed&select=*&order=first_seen.desc&limit=100`),
    getBrand: async (domain) => (await call<BrandWatch[]>(`/brand_watch?domain=eq.${encodeURIComponent(domain)}&select=domain,label,contact,token,verified`))[0] ?? null,
    saveBrand: (row) =>
      call<null>(`/brand_watch?on_conflict=domain`, {
        method: "POST",
        body: JSON.stringify({ ...row, verified_at: row.verified ? new Date().toISOString() : null }),
        headers: { prefer: "resolution=merge-duplicates,return=minimal" },
      }).then(() => undefined),
    verifiedBrands: () => call<BrandWatch[]>(`/brand_watch?verified=is.true&select=domain,label,contact,token,verified`),
    addBrandAlert: async (row) => {
      const created = await call<BrandAlert[]>(`/brand_alerts?on_conflict=brand,lookalike`, {
        method: "POST",
        body: JSON.stringify(row),
        headers: { prefer: "resolution=ignore-duplicates,return=representation" },
      });
      return Array.isArray(created) && created.length > 0;
    },
    unnotifiedBrandAlerts: () => call<BrandAlert[]>(`/brand_alerts?notified=is.false&select=id,brand,lookalike,reason,created_at&order=created_at&limit=500`),
    markBrandAlertsNotified: (ids) =>
      ids.length ? call<null>(`/brand_alerts?id=in.(${ids.map(Number).join(",")})`, { method: "PATCH", body: JSON.stringify({ notified: true }) }).then(() => undefined) : Promise.resolve(),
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
export function memoryStore(seed: Partial<{ blocklist: BlockEntry[]; factChecks: Array<StoredFactCheck & { embedding: number[] }>; images: ImageMatch[]; popular: Record<string, number> }> = {}) {
  const state = {
    blocklist: [...(seed.blocklist ?? [])],
    reports: [] as CommunityReport[],
    feedback: [] as FeedbackRow[],
    factChecks: [...(seed.factChecks ?? [])],
    images: [...(seed.images ?? [])],
    hits: new Map<string, number[]>(),
    evalSamples: [] as EvalSample[],
    popular: new Map<string, number>(Object.entries(seed.popular ?? {})),
    shared: new Map<string, SharedReport>(),
    identifierReports: [] as Array<IdentifierReport & { created_at: string }>,
    appeals: [] as Appeal[],
    scamStats: new Map<string, number>(),
    brands: new Map<string, BrandWatch>(),
    brandAlerts: [] as BrandAlert[],
    siteScans: new Map<string, SiteScan>(),
    scamChecks: new Map<string, boolean>(),
    scanTotals: null as { totals: ScanTotals; updated_at: string } | null,
    scamFindings: new Map<string, ScamFindingRow>(),
    headlines: new Map<string, Headline>(),
    scamIndex: new Map<number, string>(),
    scamMessages: { rows: [] as ScamMessage[], sizes: [] as number[], byGram: new Map<string, number[]>() },
    knownScams: [] as Array<KnownScam & { first_seen: string; last_seen?: string; category?: ListedScam["category"] }>,
  };
  const trigrams = (text: string) => new Set(text.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).flatMap((w) => Array.from({ length: w.length + 1 }, (_, i) => `  ${w} `.slice(i, i + 3))));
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
    saveKnownScams: async (rows) => {
      for (const row of rows) if (!state.knownScams.some((k) => k.host === row.host)) state.knownScams.push({ ...row, first_seen: new Date().toISOString() });
    },
    listKnownScams: async (rows) => {
      const now = new Date().toISOString();
      for (const row of rows) {
        const existing = state.knownScams.find((k) => k.host === row.host);
        if (existing) Object.assign(existing, row, { last_seen: now });
        else state.knownScams.push({ ...row, reached: false, first_seen: now, last_seen: now });
      }
    },
    pruneKnownScams: async (keepDays, maxRows) => {
      const cutoff = Date.now() - keepDays * 864e5;
      state.knownScams = state.knownScams.filter((k) => new Date(k.last_seen ?? k.first_seen).getTime() >= cutoff);
      state.knownScams.sort((a, b) => (b.last_seen ?? b.first_seen).localeCompare(a.last_seen ?? a.first_seen));
      state.knownScams.length = Math.min(state.knownScams.length, maxRows);
      return state.knownScams.length;
    },
    pruneAgentSamples: async () => 0,
    allKnownScamHosts: async () => new Set(state.knownScams.map((k) => k.host)),
    saveSiteScans: async (rows) => rows.forEach((row) => state.siteScans.set(row.host, row)),
    siteScanCount: async (country) => [...state.siteScans.values()].filter((r) => !country || r.country === country).length,
    dueSites: async (max) => [...state.siteScans.values()].filter((r) => (r.next_check ?? "") <= new Date().toISOString()).slice(0, max),
    unscannedHosts: async (hosts) => hosts.filter((h) => !state.siteScans.has(h)),
    siteFacts: async (hosts) =>
      new Map(
        hosts.map((host) => {
          const s = state.siteScans.get(host);
          const scam = state.knownScams.find((k) => k.host === host);
          return [host, { host, standing: s?.standing ?? null, clean_since: s?.clean_since ?? null, first_scanned: s?.first_scanned ?? null, scans: s?.scans ?? null, misses: s?.misses ?? null, listed: scam ? (scam.category ?? "phishing") : null }];
        }),
      ),
    scamsToOpen: async (which, max) => (which === "new" ? state.knownScams.filter((k) => k.category !== "betting" && !state.scamChecks.has(k.host)).slice(0, max).map((k) => k.host) : []),
    markScamsChecked: async (rows) => rows.forEach((r) => state.scamChecks.set(r.host, r.online)),
    finishScanRound: async ({ checked }) => {
      const having = (standing: SiteStanding) => [...state.siteScans.values()].filter((r) => r.standing === standing).length;
      const totals: ScanTotals = {
        checked: (state.scanTotals?.totals.checked ?? 0) + checked,
        checkedToday: checked,
        sites: state.siteScans.size - having("gone"),
        trusted: having("trusted"),
        flagged: having("flagged"),
        scams: new Set([...state.knownScams.filter((k) => k.category !== "betting").map((k) => k.host), ...[...state.siteScans.values()].filter((r) => r.standing === "scam").map((r) => r.host)]).size,
        scamsOnline: [...state.scamChecks.values()].filter(Boolean).length,
        since: null,
      };
      state.scanTotals = { totals, updated_at: new Date().toISOString() };
      return totals;
    },
    scanTotals: async () => state.scanTotals,
    saveHeadlines: async (rows) => rows.forEach((row) => state.headlines.has(row.url) || state.headlines.set(row.url, row)),
    matchHeadlines: async (words, minShared) =>
      [...state.headlines.values()]
        .map((row) => ({ row, shared: row.words.filter((w) => words.includes(w)).length }))
        .filter(({ shared }) => shared >= minShared)
        .sort((a, b) => b.shared - a.shared || b.row.seen.localeCompare(a.row.seen))
        .slice(0, 100)
        .map(({ row }) => row),
    headlineRange: async () => {
      const seen = [...state.headlines.values()].map((row) => row.seen).sort();
      return seen.length ? { oldest: seen[0], newest: seen[seen.length - 1] } : null;
    },
    headlineAt: async (urls) => urls.map((url) => state.headlines.get(url)?.title).find(Boolean) ?? null,
    scamIndexPart: async (part) => state.scamIndex.get(part) ?? null,
    saveScamIndex: async (rows) => rows.forEach((row) => state.scamIndex.set(row.part, row.data)),
    pruneHeadlines: async (keepDays, maxRows) => {
      const cutoff = new Date(Date.now() - keepDays * 864e5).toISOString();
      const kept = [...state.headlines.values()].filter((row) => row.seen >= cutoff).sort((a, b) => b.seen.localeCompare(a.seen)).slice(0, maxRows);
      state.headlines = new Map(kept.map((row) => [row.url, row]));
      return kept.length;
    },
    databaseSize: async () => 0,
    tableSizes: async () => ({}),
    scamFindings: async () => [...state.scamFindings.values()],
    saveScamFindings: async (rows) => rows.forEach((row) => state.scamFindings.set(row.kind, row)),
    knownScamHosts: async (hosts) => new Set(hosts.filter((h) => state.knownScams.some((k) => k.host === h))),
    replaceScamMessages: async (rows) => {
      const byGram = new Map<string, number[]>();
      const sizes = rows.map((row, i) => {
        const grams = trigrams(row.words);
        for (const gram of grams) {
          const found = byGram.get(gram);
          if (found) found.push(i);
          else byGram.set(gram, [i]);
        }
        return grams.size;
      });
      state.scamMessages = { rows, sizes, byGram };
    },
    matchScamMessage: async (words, minSimilarity) => {
      const { rows, sizes, byGram } = state.scamMessages;
      const mine = trigrams(words);
      const shared = new Uint16Array(rows.length);
      for (const gram of mine) for (const i of byGram.get(gram) ?? []) shared[i]++;
      const best = new Map<string, ScamMessageMatch>();
      rows.forEach(({ kind, origin }, i) => {
        const similarity = shared[i] / (mine.size + sizes[i] - shared[i] || 1);
        if (similarity >= minSimilarity && similarity > (best.get(origin)?.similarity ?? 0)) best.set(origin, { kind, origin, similarity });
      });
      return [...best.values()];
    },
    matchKnownScam: async (host, name, minSimilarity) => {
      const mine = trigrams(name);
      const scored = state.knownScams.map((k) => {
        const theirs = trigrams(k.name);
        const shared = [...mine].filter((t) => theirs.has(t)).length;
        const similar = name.length >= 10 && k.category !== "betting" ? shared / (mine.size + theirs.size - shared || 1) : 0;
        return { host: k.host, source: k.source, category: k.category ?? "phishing", first_seen: k.first_seen, similarity: k.host === host ? 1 : similar };
      });
      return scored.filter((k) => k.similarity >= minSimilarity).sort((a, b) => b.similarity - a.similarity)[0] ?? null;
    },
    trainingProgress: async () => ({ scams: state.knownScams.length, real: state.evalSamples.filter((s) => s.label === "benign" && s.source?.startsWith("agent")).length }),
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
    nightlyResults: async () => state.evalSamples.filter((s) => (Object.values(NIGHTLY_SOURCES) as Array<string | null>).includes(s.source)).map(({ label, verdict, run_date }) => ({ label, verdict, run_date })),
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
    savedFactChecks: async (urls) => new Set(urls.filter((url) => state.factChecks.some((row) => row.url === url))),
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
    popularity: async (domain) => state.popular.get(domain) ?? null,
    savePopular: async (rows) => rows.forEach((r) => state.popular.set(r.domain, r.rank)),
    saveShared: async (row) => {
      if (state.shared.has(row.id)) throw new Error("duplicate id");
      state.shared.set(row.id, { ...row, created_at: new Date().toISOString() });
    },
    getShared: async (id) => state.shared.get(id) ?? null,
    addIdentifierReport: async (row) => void state.identifierReports.push({ ...row, created_at: new Date().toISOString() }),
    identifierStats: async (valueHash) => {
      const rows = state.identifierReports.filter((r) => r.value_hash === valueHash);
      return {
        reporters: new Set(rows.map((r) => r.reporter)).size,
        last_report: rows.at(-1)?.created_at ?? null,
        categories: [...new Set(rows.map((r) => r.category).filter((c): c is string => Boolean(c)))],
      };
    },
    addAppeal: async (row) => void state.appeals.push(row),
    waitingAppeals: async () => ({ count: state.appeals.length, oldest: state.appeals.length ? new Date().toISOString() : null, newestId: state.appeals.length || null }),
    bumpScamStats: async (categories) => {
      const day = new Date().toISOString().slice(0, 10);
      for (const c of categories) state.scamStats.set(`${day}|${c}`, (state.scamStats.get(`${day}|${c}`) ?? 0) + 1);
    },
    scamStats: async () => [...state.scamStats].map(([key, hits]) => ({ day: key.split("|")[0], category: key.split("|")[1], hits })),
    recentBlocklist: async () => state.blocklist.filter((e) => e.status === "confirmed"),
    getBrand: async (domain) => state.brands.get(domain) ?? null,
    saveBrand: async (row) => void state.brands.set(row.domain, row),
    verifiedBrands: async () => [...state.brands.values()].filter((b) => b.verified),
    addBrandAlert: async (row) => {
      if (state.brandAlerts.some((a) => a.brand === row.brand && a.lookalike === row.lookalike)) return false;
      state.brandAlerts.push({ ...row, id: state.brandAlerts.length + 1, notified: false, created_at: new Date().toISOString() });
      return true;
    },
    unnotifiedBrandAlerts: async () => state.brandAlerts.filter((a) => !a.notified),
    markBrandAlertsNotified: async (ids) => state.brandAlerts.forEach((a) => ids.includes(a.id ?? -1) && (a.notified = true)),
  };
  return { store, state };
}
