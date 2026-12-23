/**
 * Loads the 100,000 most visited sites from the Tranco list (https://tranco-list.eu, free, research-grade
 * ranking that is hard to manipulate) into the popular_domains table. Website check uses it for the
 * "widely used" note. Runs weekly from .github/workflows/weekly.yml.
 *
 *   npx tsx scripts/sync/tranco.ts [--top 100000] [--dry-run]
 */
import { arg, storeFromEnv } from "../lib/env-store.ts";

const TOP = Math.min(Number(arg("top", "100000")), 1_000_000);

/** Parse Tranco's "rank,domain" CSV. Exported for tests. */
export function parseTranco(csv: string, limit = TOP): Array<{ domain: string; rank: number }> {
  const rows: Array<{ domain: string; rank: number }> = [];
  for (const line of csv.split(/\r?\n/)) {
    const [rank, domain] = line.split(",");
    const n = Number(rank);
    if (!domain || !Number.isInteger(n) || n < 1) continue;
    rows.push({ domain: domain.trim().toLowerCase(), rank: n });
    if (rows.length >= limit) break;
  }
  return rows;
}

async function main() {
  const latest = await fetch("https://tranco-list.eu/api/lists/date/latest", { signal: AbortSignal.timeout(30_000) });
  if (!latest.ok) throw new Error(`Tranco list info: HTTP ${latest.status}`);
  const info = (await latest.json()) as { list_id: string; download: string; created_on?: string };
  const csv = await fetch(info.download.replace(/\/download\/(\w+)\/.*$/, `/download/$1/${TOP}`), { signal: AbortSignal.timeout(120_000) });
  if (!csv.ok) throw new Error(`Tranco download: HTTP ${csv.status}`);
  const rows = parseTranco(await csv.text());
  console.log(`Tranco list ${info.list_id} (${info.created_on ?? "latest"}): ${rows.length} domains`);
  if (rows.length < 1000) throw new Error("The list looks too short; not saving it.");
  const store = process.argv.includes("--dry-run") ? undefined : storeFromEnv();
  if (store) await store.savePopular(rows);
  else console.log("Not saved (no database settings or --dry-run).");
}

if (process.argv[1]?.endsWith("tranco.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
