/**
 * Load fact-checks from the Data Commons ClaimReview feed into News check's archive,
 * so a forwarded claim can be matched to an existing fact-check even when it's reworded.
 *
 *   npx tsx scripts/sync/claimreview-import.ts [--days 45] [--max 30000] [--feed path] [--dry-run]
 *
 * Only English claims get a meaning vector (gte-small is English-only); they are the ones matched.
 * Hindi and other languages are kept out for now to save database space (free plan: 500 MB).
 * --days limits to fact-checks published in the last N days (for monthly top-ups); 0 = all.
 */
import { appendFileSync } from "node:fs";
import { arg, storeFromEnv } from "../lib/env-store.ts";
import { loadFeed, nodeEmbedder } from "../lib/claimreview.ts";

const DAYS = Number(arg("days", "0"));
const MAX = Number(arg("max", "30000"));
const FEED = arg("feed", "eval-results/claimreview.json");
const DRY = process.argv.includes("--dry-run");
const BATCH = 64;

async function main() {
  const all = await loadFeed(FEED);
  const since = DAYS ? new Date(Date.now() - DAYS * 86_400_000).toISOString().slice(0, 10) : "";
  const rows = all
    .filter((r) => r.language === "en" && r.rating !== "unrated" && (!since || (r.review_date ?? "") >= since))
    .sort((a, b) => (b.review_date ?? "").localeCompare(a.review_date ?? ""))
    .slice(0, MAX);
  const ratings: Record<string, number> = {};
  for (const r of rows) ratings[r.rating] = (ratings[r.rating] ?? 0) + 1;
  const lines = [
    "## Fact-check archive import",
    "",
    `Feed: ${all.length} fact-checks. Importing ${rows.length} English ones${since ? ` since ${since}` : ""} (${Object.entries(ratings).map(([k, v]) => `${k} ${v}`).join(", ")}).`,
  ];
  const store = storeFromEnv();
  if (DRY || !store) {
    lines.push("", DRY ? "Dry run: nothing saved." : "No database set (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY): nothing saved.");
  } else {
    const embed = await nodeEmbedder();
    let saved = 0;
    for (let i = 0; i < rows.length; i += BATCH) {
      const batch = rows.slice(i, i + BATCH);
      const vectors = await embed(batch.map((r) => r.claim));
      await store.saveFactChecks(batch.map(({ appearances: _a, ...r }, j) => ({ ...r, embedding: vectors[j] })));
      saved += batch.length;
      if (saved % 2048 < BATCH) console.log(`${saved} / ${rows.length}`);
    }
    lines.push("", `Saved ${saved}.`);
  }
  const md = `${lines.join("\n")}\n`;
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
