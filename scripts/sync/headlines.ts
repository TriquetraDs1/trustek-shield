/**
 * Keep Trustek's index of recent headlines up to date, so News check can say who else reports a story.
 *
 *   npx tsx scripts/sync/headlines.ts [--days 10] [--dry-run]
 *
 * Reads GDELT's article files: one small file for most minutes, listing the articles it saw with their titles.
 * Starts where the last run stopped, or --days ago on the first run. Keeps English and Hindi headlines from
 * established outlets, Indian sites and a few large newsrooms (toHeadline), which is about 8,000 a day.
 */
import { gunzipSync } from "node:zlib";
import { toHeadline, type FeedArticle, type Headline } from "../../supabase/functions/_shared/news/headlines.ts";
import { memoryStore } from "../../supabase/functions/_shared/store.ts";
import { arg, storeFromEnv } from "../lib/env-store.ts";

const FILES = "https://storage.googleapis.com/data.gdeltproject.org/gdeltv3/gal";
const DRY_RUN = process.argv.includes("--dry-run");
const FIRST_RUN_DAYS = Number(arg("days", "10"));
const KEEP_DAYS = 14;
const MAX_ROWS = 90000;
const MINUTE = 60e3;
/** Files for a minute can appear a little late, so each run looks back over the last two hours again. */
const OVERLAP = 120 * MINUTE;

/** The headlines worth keeping from one minute's file. Most minutes have no file. */
async function readMinute(time: number): Promise<Headline[]> {
  const stamp = new Date(time).toISOString().slice(0, 16).replace(/\D/g, "");
  const response = await fetch(`${FILES}/${stamp}00.gal.json.gz`, { signal: AbortSignal.timeout(60000) });
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${stamp}`);
  const lines = gunzipSync(Buffer.from(await response.arrayBuffer())).toString("utf8").split("\n");
  return lines.flatMap((line) => {
    try {
      return toHeadline(JSON.parse(line) as FeedArticle) ?? [];
    } catch {
      return []; // blank or cut-off line
    }
  });
}

const store = DRY_RUN ? memoryStore().store : storeFromEnv();
if (!store) {
  console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or use --dry-run.");
  process.exit(1);
}
const size = await store.databaseSize();
if (size > 430e6) {
  console.log(`::warning::Headlines not saved: the database is ${Math.round(size / 1e6)} MB of the free 500 MB.`);
  process.exit(0);
}

const now = Math.floor(Date.now() / MINUTE) * MINUTE;
const newest = (await store.headlineRange())?.newest;
const start = Math.max(now - KEEP_DAYS * 1440 * MINUTE, newest ? new Date(newest).getTime() - OVERLAP : now - FIRST_RUN_DAYS * 1440 * MINUTE);
const minutes = Array.from({ length: Math.floor((now - start) / MINUTE) }, (_, i) => start + i * MINUTE);

let saved = 0;
let failed = 0;
// Oldest first, saving as we go, so a run that is cut short carries on from there next time.
for (let i = 0; i < minutes.length; i += 120) {
  const byUrl = new Map<string, Headline>();
  const results = await Promise.allSettled(minutes.slice(i, i + 120).map(readMinute));
  for (const result of results) {
    if (result.status === "rejected") failed++;
    else for (const row of result.value) byUrl.set(row.url, row);
  }
  const rows = [...byUrl.values()];
  for (let j = 0; j < rows.length; j += 1000) await store.saveHeadlines(rows.slice(j, j + 1000));
  saved += rows.length;
}
const left = await store.pruneHeadlines(KEEP_DAYS, MAX_ROWS);
console.log(`Read ${saved.toLocaleString("en-US")} headlines from the last ${Math.round((now - start) / 36e5)} hours (${failed} files failed). The index now holds ${left.toLocaleString("en-US")}.`);
if (failed > minutes.length / 20) process.exit(1);
