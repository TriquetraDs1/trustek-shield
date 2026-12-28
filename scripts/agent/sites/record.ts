/**
 * Agents 3 and 4, the judge and the record keeper: decide each site's standing (standing.ts), save it,
 * set the date of its next check, and bring the totals up to date.
 *
 *   npx tsx scripts/agent/sites/record.ts <queue folder> <results folder> [--dry-run]
 *
 * Has the database key, so it opens no web page and trusts nothing in the hand-over beyond its shape:
 * a result counts only for an address the finder put in the queue.
 */
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parseTarget } from "../../../supabase/functions/_shared/scan/url.ts";
import { memoryStore, type BlockStatus, type ScanTotals, type SiteScan, type Store } from "../../../supabase/functions/_shared/store.ts";
import { storeFromEnv } from "../../lib/env-store.ts";
import { judge } from "./standing.ts";
import type { QueueItem, ScanResult } from "./types.ts";

const VERDICTS = new Set(["dangerous", "suspicious", "no_red_flags", "incomplete"]);

function readAll<T>(folder: string): T[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder).sort().flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return readAll<T>(path);
    return name.endsWith(".json") ? (JSON.parse(readFileSync(path, "utf8")) as T[]) : [];
  });
}

/** Keep only well-formed results for addresses that were in the queue, one each. */
export function checkResults(queue: QueueItem[], results: unknown[]): Map<string, ScanResult["scan"]> {
  const wanted = new Set(queue.map((q) => q.host));
  const good = new Map<string, ScanResult["scan"]>();
  for (const raw of results) {
    const { host, scan } = (raw ?? {}) as Partial<ScanResult>;
    if (typeof host !== "string" || !wanted.has(host) || good.has(host)) continue;
    if (scan === null) good.set(host, null);
    if (!scan || !VERDICTS.has(scan.verdict) || !Number.isInteger(scan.risk_score) || !Number.isInteger(scan.http_status) || Number.isNaN(Date.parse(scan.scanned_at))) continue;
    const signals = Object.fromEntries(Object.entries(scan.signals ?? {}).filter(([id, status]) => /^[a-z0-9-]{1,40}$/.test(id) && (status === "warning" || status === "danger")));
    good.set(host, {
      verdict: scan.verdict,
      risk_score: Math.min(100, Math.max(0, scan.risk_score)),
      http_status: scan.http_status,
      signals,
      scanner_version: String(scan.scanner_version).slice(0, 20),
      scanned_at: new Date(scan.scanned_at).toISOString(),
    });
  }
  return good;
}

export interface Round {
  opened: number;
  answered: number;
  newSites: number;
  scamsOpened: number;
  scamsOnline: number;
  /** Sites whose standing changed, as "from > to". */
  changes: Record<string, number>;
  totals: ScanTotals;
}

export async function recordRound(store: Store, queue: QueueItem[], results: unknown[], now = new Date()): Promise<Round> {
  const scans = checkResults(queue, results);
  if (!scans.size) throw new Error("The scanners handed over no usable result.");
  const done = queue.filter((q) => scans.has(q.host));

  const scams = done.filter((q) => q.reason === "listed").map((q) => ({ host: q.host, online: scans.get(q.host) !== null }));
  await store.markScamsChecked(scams);

  const sites = done.filter((q) => q.reason !== "listed");
  const facts = await store.siteFacts(sites.map((q) => q.host));
  const domainOf = (host: string) => {
    const target = parseTarget(host);
    return target.platform ? host : (target.registrableDomain ?? host);
  };
  const names = [...new Set(sites.flatMap((q) => [q.host, domainOf(q.host)]))];
  const blocked = new Map<string, BlockStatus>();
  for (let i = 0; i < names.length; i += 100) for (const entry of await store.blocklist(names.slice(i, i + 100))) blocked.set(entry.domain, entry.status);

  const changes: Record<string, number> = {};
  let newSites = 0;
  const rows = sites.map((q): SiteScan => {
    const scan = scans.get(q.host) ?? null;
    const known = facts.get(q.host);
    const block = [q.host, domainOf(q.host)].map((d) => blocked.get(d)).sort((a, b) => Number(b === "confirmed") - Number(a === "confirmed") || Number(b === "pending") - Number(a === "pending"))[0];
    const verdict = judge({ host: q.host, scan, longUsed: q.longUsed }, known, block, now);
    if (!known?.standing) newSites++;
    if (known?.standing !== verdict.standing) {
      const change = `${known?.standing ?? "new"} > ${verdict.standing}`;
      changes[change] = (changes[change] ?? 0) + 1;
    }
    return {
      host: q.host,
      country: q.country,
      kind: q.kind,
      source: q.source,
      ...(scan ?? { verdict: "incomplete", risk_score: 0, http_status: 0, signals: {}, scanner_version: "none", scanned_at: now.toISOString() }),
      first_scanned: known?.first_scanned ?? now.toISOString(),
      scans: (known?.scans ?? 0) + 1,
      ...verdict,
    };
  });
  for (let i = 0; i < rows.length; i += 500) await store.saveSiteScans(rows.slice(i, i + 500));

  const answered = [...scans.values()].filter(Boolean).length;
  // Everything above is saved by now. A failed count changes nothing, so it's safe to ask again.
  const finish = () => store.finishScanRound({ checked: scans.size, answered, newSites });
  const totals = await finish().catch(() => new Promise((r) => setTimeout(r, 20_000)).then(finish));
  return { opened: scans.size, answered, newSites, scamsOpened: scams.length, scamsOnline: scams.filter((s) => s.online).length, changes, totals };
}

const n = (value: number) => value.toLocaleString("en-IN");

/** For the public run page, so it gives numbers only and never names a site. */
export function summary(round: Round, dryRun: boolean): string {
  const { totals } = round;
  return [
    `## Judge and record keeper${dryRun ? " (dry run, nothing saved)" : ""}`,
    "",
    "| This round | |",
    "| --- | --- |",
    `| Addresses opened | ${n(round.opened)} (${n(round.answered)} answered) |`,
    `| Listed scams opened | ${n(round.scamsOpened)} (${n(round.scamsOnline)} still online) |`,
    `| Sites added | ${n(round.newSites)} |`,
    ...Object.entries(round.changes).sort((a, b) => b[1] - a[1]).map(([change, count]) => `| ${change} | ${n(count)} |`),
    "",
    "| Totals | |",
    "| --- | --- |",
    `| Links scanned | ${n(totals.checked)} (${n(totals.checkedToday)} today) |`,
    `| Known scam addresses | ${n(totals.scams)} (${n(totals.scamsOnline)} found online in the last 7 days) |`,
    `| Trustworthy sites | ${n(totals.trusted)} |`,
    `| Suspicious sites | ${n(totals.flagged)} |`,
    `| Sites on record | ${n(totals.sites)} |`,
    "",
  ].join("\n");
}

async function main() {
  const [, , queueFolder, resultsFolder] = process.argv;
  if (!queueFolder || !resultsFolder) throw new Error("Usage: npx tsx scripts/agent/sites/record.ts <queue folder> <results folder> [--dry-run]");
  const dryRun = process.argv.includes("--dry-run");
  const live = dryRun ? undefined : storeFromEnv();
  if (!live && !dryRun) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or use --dry-run.");
  const round = await recordRound(live ?? memoryStore().store, readAll<QueueItem>(queueFolder), readAll<unknown>(resultsFolder));
  const md = summary(round, dryRun);
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
}

if (process.argv[1]?.endsWith("record.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
