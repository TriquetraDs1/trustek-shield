/**
 * Agent 1, the finder: decides what this round looks at, and splits it between the scanners.
 *
 *   npx tsx scripts/agent/sites/find.ts <folder> [--max 3000] [--shards 3] [--dry-run]
 *
 * In order: listed scam addresses, newly registered names that copy a known brand, sites due for
 * another look, and with the room left, Indian sites never scanned before. Opens no web page, only
 * public lists:
 *   - Chrome's list of the million sites people in India visit most (CrUX, CC BY-SA 4.0), this month's and last year's
 *   - Newly registered domains from WhoisDS, through github.com/cenk/nrd (free to reuse; has no .in names)
 *   - Trustek's own database: listed scams, and sites whose next check is due
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { findLookalike } from "../../../supabase/functions/_shared/scan/checks/lookalike.ts";
import { parseTarget } from "../../../supabase/functions/_shared/scan/url.ts";
import { memoryStore, type Store } from "../../../supabase/functions/_shared/store.ts";
import { arg, storeFromEnv } from "../../lib/env-store.ts";
import { classify } from "../india/sites.ts";
import type { QueueItem } from "./types.ts";

const RAW = "https://raw.githubusercontent.com";
const NEW_DOMAINS = `${RAW}/cenk/nrd/main/nrd-last-10-days.txt`;
/** The free database holds 500 MB. No new sites past this many, or past this size; the known ones still get checked. */
export const MAX_SITES = 250_000;
const MAX_DATABASE = 400_000_000;
/** Comparing a name with every brand takes about 0.4 ms, so each round takes an eighth of the 700,000. */
const SLICES = 8;

export interface Lists {
  /** Sites on Chrome's Indian list this month. */
  visited: string[];
  /** Those that were also on it a year ago. */
  longUsed: Set<string>;
  newDomains: string[];
}

const bare = (origin: string) => origin.replace(/^https?:\/\//, "").replace(/^www\./, "");
const shuffle = <T,>(items: T[]) => items.map((v) => [Math.random(), v] as const).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

async function lines(url: string): Promise<string[] | null> {
  const response = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  return new TextDecoder().decode(url.endsWith(".gz") ? gunzipSync(bytes) : bytes).split(/\r?\n/).filter(Boolean);
}

/** "202611" for a date, moved back by some months. */
export function monthBefore(date: Date, back: number): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - back, 1));
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export async function loadLists(now: Date, notes: string[]): Promise<Lists> {
  const chrome = async (month: string) => (await lines(`${RAW}/zakird/crux-top-lists/main/data/country/in/${month}.csv.gz`))?.slice(1).map((l) => bare(l.split(",")[0])) ?? null;
  const lists: Lists = { visited: [], longUsed: new Set(), newDomains: [] };
  try {
    // A month's list comes out in the middle of the next one.
    for (let back = 1; back <= 4 && !lists.visited.length; back++) {
      const visited = await chrome(monthBefore(now, back));
      if (!visited) continue;
      lists.visited = visited;
      const yearAgo = new Set((await chrome(monthBefore(now, back + 12))) ?? []);
      lists.longUsed = new Set(visited.filter((h) => yearAgo.has(h)));
    }
    if (!lists.visited.length) notes.push("Chrome's list of Indian sites has no recent month");
  } catch (error) {
    notes.push(`Chrome's list of Indian sites is unavailable (${(error as Error).message})`);
  }
  try {
    lists.newDomains = ((await lines(NEW_DOMAINS)) ?? []).filter((l) => !l.startsWith("#"));
    if (!lists.newDomains.length) notes.push("the list of newly registered domains is empty");
  } catch (error) {
    notes.push(`the list of newly registered domains is unavailable (${(error as Error).message})`);
  }
  return lists;
}

/** Newly registered names that copy a brand Trustek knows. */
export function lookalikes(domains: string[]): string[] {
  return domains.filter((domain) => {
    try {
      return findLookalike(parseTarget(domain))?.severity === "danger";
    } catch {
      return false;
    }
  });
}

export async function buildQueue(store: Store, lists: Lists, max: number, notes: string[] = []): Promise<QueueItem[]> {
  const queue = new Map<string, QueueItem>();
  const add = (host: string, item: Omit<QueueItem, "host" | "longUsed">) => {
    if (queue.size < max && !queue.has(host)) queue.set(host, { host, ...item, longUsed: lists.longUsed.has(host) });
  };

  const scamRoom = Math.round(max * 0.2);
  const online = await store.scamsToOpen("online", Math.round(scamRoom / 2));
  const fresh = await store.scamsToOpen("new", scamRoom - online.length);
  for (const host of [...online, ...fresh]) add(host, { reason: "listed", country: "any", kind: "scam_list", source: "known-scams" });

  for (const host of await store.unscannedHosts(lookalikes(lists.newDomains))) add(host, { reason: "lookalike", country: "any", kind: "lookalike", source: "new-domains" });

  for (const { host, country, kind, source } of await store.dueSites(Math.round(max * 0.45))) add(host, { reason: "again", country, kind, source });

  const [sites, size] = [await store.siteScanCount(), await store.databaseSize()];
  const full = sites >= MAX_SITES || size > MAX_DATABASE;
  if (full) notes.push(`new Indian sites (${sites.toLocaleString("en-US")} on record, database ${Math.round(size / 1e6)} MB of the free 500 MB)`);
  else {
    // Long-used sites come first: they are the ones that can earn trust.
    const candidates = shuffle(lists.visited)
      .map((host) => classify(`https://${host}`, () => false))
      .filter((c) => c !== null && !c.needsProof)
      .map((c) => c!)
      .sort((a, b) => Number(lists.longUsed.has(b.host)) - Number(lists.longUsed.has(a.host)));
    for (let i = 0; i < candidates.length && queue.size < max; i += 5000) {
      const batch = candidates.slice(i, i + 5000);
      const unseen = new Set(await store.unscannedHosts(batch.map((c) => c.host)));
      for (const c of batch) if (unseen.has(c.host)) add(c.host, { reason: "new", country: "in", kind: c.kind, source: c.source });
    }
  }
  return [...queue.values()];
}

async function main() {
  const out = process.argv[2];
  if (!out || out.startsWith("--")) throw new Error("Usage: npx tsx scripts/agent/sites/find.ts <folder> [--max 3000] [--shards 3] [--dry-run]");
  const dryRun = process.argv.includes("--dry-run");
  const live = dryRun ? undefined : storeFromEnv();
  if (!live && !dryRun) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or use --dry-run.");
  const store = live ?? memoryStore().store;
  const max = Number(arg("max", "3000"));
  const shards = Number(arg("shards", "3"));
  const notes: string[] = [];

  const now = new Date();
  const lists = await loadLists(now, notes);
  const slice = Math.floor(now.getTime() / (3 * 3600_000)) % SLICES;
  lists.newDomains = lists.newDomains.filter((_, i) => i % SLICES === slice);
  const queue = await buildQueue(store, lists, max, notes);
  if (!queue.length) throw new Error(`Nothing to scan. ${notes.join("; ")}`);

  mkdirSync(out, { recursive: true });
  const mixed = shuffle(queue);
  for (let i = 0; i < shards; i++) writeFileSync(join(out, `part-${i}.json`), JSON.stringify(mixed.filter((_, n) => n % shards === i)));
  const count = (reason: QueueItem["reason"]) => queue.filter((q) => q.reason === reason).length;
  console.log(
    [
      "## Finder",
      "",
      `${queue.length} addresses this round: ${count("listed")} listed scams, ${count("lookalike")} new names that copy a brand, ${count("again")} due for another look, ${count("new")} Indian sites never scanned before.`,
      ...(notes.length ? ["", `Skipped: ${notes.join("; ")}.`] : []),
      "",
    ].join("\n"),
  );
}

if (process.argv[1]?.endsWith("find.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
