/**
 * Pull new fact-checks into the archive, a few per call: the sync function can only embed a handful
 * before Supabase stops it (HTTP 546), so this calls it until nothing is left.
 *
 *   npx tsx scripts/sync/fact-checks.ts [--days 3]
 *
 * Needs SUPABASE_URL and CRON_SECRET. Runs from .github/workflows/background.yml.
 */
import { arg } from "../lib/env-store.ts";

export interface SyncAnswer { saved: number; left: number; sites: number; failures: string[] }

const MAX_CALLS = 60;

/** Call until nothing is left. One refused call is tried again; three in a row, or a call that saves nothing, is a failure. */
export async function pullAll(call: () => Promise<SyncAnswer>, pause = 3000): Promise<{ saved: number; failures: string[] }> {
  let saved = 0;
  let refused = 0;
  for (let i = 0; i < MAX_CALLS; i++) {
    let answer: SyncAnswer;
    try {
      answer = await call();
    } catch (error) {
      if (++refused === 3) throw error;
      console.warn(`${(error as Error).message}. Trying again.`);
      await new Promise((r) => setTimeout(r, pause));
      continue;
    }
    refused = 0;
    saved += answer.saved;
    // A site that refuses now and then is caught up on the next run, which looks back three days.
    if (answer.failures.length > answer.sites / 4) throw new Error(`Saved ${saved}, but ${answer.failures.length} of ${answer.sites} fact-check sites couldn't be read: ${answer.failures.join(", ")}`);
    if (!answer.left) return { saved, failures: answer.failures };
    if (!answer.saved) throw new Error(`${answer.left} fact-checks are waiting, but none could be saved.`);
  }
  throw new Error(`Still not finished after ${MAX_CALLS} calls (${saved} saved).`);
}

async function main() {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const secret = process.env.CRON_SECRET;
  if (!url || !secret) throw new Error("Set SUPABASE_URL and CRON_SECRET.");
  const { saved, failures } = await pullAll(async () => {
    const response = await fetch(`${url}/functions/v1/sync`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-cron-secret": secret },
      body: JSON.stringify({ job: "fact-checks", maxAgeDays: Number(arg("days", "3")) }),
      signal: AbortSignal.timeout(120_000),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`Sync function: HTTP ${response.status} ${text.slice(0, 200)}`);
    return JSON.parse(text) as SyncAnswer;
  });
  console.log(`Saved ${saved} new fact-checks.`);
  if (failures.length) console.log(`::warning::Couldn't read ${failures.join(", ")}`);
}

if (process.argv[1]?.endsWith("fact-checks.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
