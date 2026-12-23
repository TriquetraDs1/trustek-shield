/**
 * Combine the runners' results, print a summary, and load them into the site_scans table.
 *
 *   npx tsx scripts/agent/india/import.ts <folder> [--dry-run] [--out all.json]
 *
 * Safe to run twice: a site already saved is replaced, not repeated.
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { SiteScan, Store } from "../../../supabase/functions/_shared/store.ts";
import { arg, storeFromEnv } from "../../lib/env-store.ts";

const BATCH = 500;
/** The free plan's database stops accepting writes at 500 MB. Leave room for everything else. */
const MAX_DATABASE = 400_000_000;

interface Part {
  tried: number;
  skipped: Record<string, number>;
  rows: SiteScan[];
}

export function readParts(folder: string): Part {
  const all: Part = { tried: 0, skipped: {}, rows: [] };
  const byHost = new Map<string, SiteScan>();
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/^sites-\d+\.json$/.test(name)) {
        const part = JSON.parse(readFileSync(path, "utf8")) as Part;
        all.tried += part.tried;
        for (const [k, n] of Object.entries(part.skipped)) all.skipped[k] = (all.skipped[k] ?? 0) + n;
        for (const row of part.rows) byHost.set(row.host, row);
      }
    }
  };
  if (existsSync(folder)) walk(folder);
  all.rows = [...byHost.values()];
  return all;
}

export function summary({ tried, skipped, rows }: Part): string {
  const flagged = (r: SiteScan) => r.verdict === "dangerous" || r.verdict === "suspicious";
  const kinds = [...new Set(rows.map((r) => r.kind))].sort();
  const line = (name: string, list: SiteScan[]) => {
    const n = list.filter(flagged).length;
    return `| ${name} | ${list.length} | ${list.filter((r) => r.http_status < 400).length} | ${n} (${((100 * n) / (list.length || 1)).toFixed(1)}%) |`;
  };
  return [
    "## Indian sites scan",
    "",
    `**${rows.length.toLocaleString("en-US")} sites scanned** out of ${tried.toLocaleString("en-US")} tried.`,
    "",
    "| Kind | Scanned | Page readable | Flagged |",
    "| --- | --- | --- | --- |",
    ...kinds.map((k) => line(k, rows.filter((r) => r.kind === k))),
    line("**All**", rows),
    "",
    `Left out: ${Object.entries(skipped).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(", ") || "none"}.`,
    "",
  ].join("\n");
}

/** For the log: what raised warnings, and every flagged site outside the scam list, to look for false alarms. */
export function details(rows: SiteScan[]): string {
  const raised = (r: SiteScan) => Object.keys(r.signals).filter((id) => r.signals[id] === "warning" || r.signals[id] === "danger");
  const totals = new Map<string, number>();
  for (const r of rows) if (r.kind !== "scam_list") for (const id of raised(r)) totals.set(id, (totals.get(id) ?? 0) + 1);
  return [
    `Warnings on sites not on a scam list: ${[...totals].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${id} ${n}`).join(", ")}`,
    ...rows.filter((r) => r.kind !== "scam_list" && (r.verdict === "dangerous" || r.verdict === "suspicious")).map((r) => `FLAGGED ${r.kind} ${r.host} ${r.verdict} ${r.risk_score} ${raised(r).join(",")}`),
  ].join("\n");
}

export async function importSites(store: Store, rows: SiteScan[]): Promise<number> {
  const size = await store.databaseSize();
  if (size > MAX_DATABASE) throw new Error(`The database is already ${Math.round(size / 1e6)} MB. The free plan stops at 500 MB, so nothing was added.`);
  for (let i = 0; i < rows.length; i += BATCH) await store.saveSiteScans(rows.slice(i, i + BATCH));
  return store.siteScanCount("in");
}

async function main() {
  const folder = process.argv[2];
  if (!folder) throw new Error("Usage: npx tsx scripts/agent/india/import.ts <folder> [--dry-run] [--out all.json]");
  const all = readParts(folder);
  console.log(summary(all));
  const out = arg("out", "");
  if (out) writeFileSync(out, JSON.stringify(all.rows));
  if (process.argv.includes("--dry-run")) return console.error(details(all.rows));
  if (!all.rows.length) throw new Error("No results found in that folder.");
  const store = storeFromEnv();
  if (!store) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  const total = await importSites(store, all.rows);
  console.log(`Saved. The database now holds ${total.toLocaleString("en-US")} scanned Indian sites and is ${Math.round((await store.databaseSize()) / 1e6)} MB of the free 500 MB.`);
}

if (process.argv[1]?.endsWith("import.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
