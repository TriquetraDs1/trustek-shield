/**
 * Load the results of a parallel training run (collect.ts --dry-run on many runners) into the
 * database: scam addresses into known_scams, scanned links into eval_samples.
 *
 *   npx tsx scripts/agent/import.ts <folder> [--dry-run]
 *
 * <folder> holds one subfolder per runner (at any depth), each with agent-known-scams.json and agent-samples.json.
 * Running it twice is safe for known_scams (same address, one row); eval_samples would get the
 * links twice, so it's meant to run once per training run.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { EvalSample, KnownScam, Store } from "../../supabase/functions/_shared/store.ts";
import { storeFromEnv } from "../lib/env-store.ts";

const BATCH = 500;

export function readRun(folder: string): { scams: KnownScam[]; samples: EvalSample[] } {
  const dirs: string[] = [];
  const walk = (dir: string) => {
    dirs.push(dir);
    for (const d of readdirSync(dir)) if (statSync(join(dir, d)).isDirectory()) walk(join(dir, d));
  };
  walk(folder);
  const scams = new Map<string, KnownScam>();
  const samples = new Map<string, EvalSample>();
  for (const dir of dirs) {
    const scamFile = join(dir, "agent-known-scams.json");
    const sampleFile = join(dir, "agent-samples.json");
    if (existsSync(scamFile)) for (const row of JSON.parse(readFileSync(scamFile, "utf8")) as KnownScam[]) scams.set(row.host, row);
    if (existsSync(sampleFile)) {
      const { results } = JSON.parse(readFileSync(sampleFile, "utf8")) as { results: Array<EvalSample & { riskScore?: number }> };
      for (const { riskScore: _drop, ...s } of results) samples.set(s.input, s);
    }
  }
  return { scams: [...scams.values()], samples: [...samples.values()] };
}

export async function importRun(store: Store, run: { scams: KnownScam[]; samples: EvalSample[] }): Promise<void> {
  for (let i = 0; i < run.scams.length; i += BATCH) await store.saveKnownScams(run.scams.slice(i, i + BATCH));
  for (let i = 0; i < run.samples.length; i += BATCH) await store.addEvalSamples(run.samples.slice(i, i + BATCH));
}

async function main() {
  const folder = process.argv[2];
  if (!folder) throw new Error("Usage: npx tsx scripts/agent/import.ts <folder> [--dry-run]");
  const run = readRun(folder);
  const real = run.samples.filter((s) => s.label === "benign").length;
  console.log(`${run.scams.length} scam addresses, ${run.samples.length} scanned links (${run.samples.length - real} scam pages online, ${real} real sites)`);
  if (process.argv.includes("--dry-run")) return;
  const store = storeFromEnv();
  if (!store) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  await importRun(store, run);
  console.log("Saved.");
}

if (process.argv[1]?.endsWith("import.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
