/**
 * Agent 2, the scanners: several of these run side by side, each opening its share of the queue.
 *
 *   npx tsx scripts/agent/sites/open.ts <part.json> <results.json> [--concurrency 32] [--minutes 12]
 *
 * The only agent that opens web pages, so it has no keys and touches no database. It uses the same
 * scan as the bulk run of Indian sites, which never asks Google or the certificate logs.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { arg } from "../../lib/env-store.ts";
import { politeRegistry, scanSite } from "../india/scan.ts";
// Not called scan.ts: the file imported above runs itself when the script has that name.
import type { QueueItem, ScanResult } from "./types.ts";

/** Scans can hang on odd servers; past this the site counts as not answering. */
const LONGEST_SCAN = 120_000;

async function main() {
  const [, , input, output] = process.argv;
  if (!input || !output) throw new Error("Usage: npx tsx scripts/agent/sites/open.ts <part.json> <results.json>");
  const queue = JSON.parse(readFileSync(input, "utf8")) as QueueItem[];
  const deadline = Date.now() + Number(arg("minutes", "12")) * 60_000;
  const registry = politeRegistry(fetch);
  const results: ScanResult[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Number(arg("concurrency", "32")) }, async () => {
      while (next < queue.length && Date.now() < deadline) {
        const { host } = queue[next++];
        const site = { host, url: `https://${host}/`, kind: "general", source: "chrome-india", needsProof: false } as const;
        const outcome = await Promise.race([
          scanSite(site, fetch, registry),
          new Promise<null>((r) => setTimeout(() => r(null), LONGEST_SCAN).unref()),
        ]).catch(() => null);
        if (!outcome || !("row" in outcome)) {
          results.push({ host, scan: null });
          continue;
        }
        const { verdict, risk_score, http_status, signals, scanner_version, scanned_at } = outcome.row;
        // Only what counted against the site is worth keeping.
        const found = Object.fromEntries(Object.entries(signals).filter(([, status]) => status === "warning" || status === "danger"));
        results.push({ host, scan: { verdict, risk_score, http_status, signals: found, scanner_version, scanned_at } });
      }
    }),
  );
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, JSON.stringify(results));
  console.log(`${results.length} of ${queue.length} opened, ${results.filter((r) => r.scan).length} answered`);
  process.exit(0); // Don't wait for slow connections that were given up on.
}

if (process.argv[1]?.endsWith("sites/open.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
