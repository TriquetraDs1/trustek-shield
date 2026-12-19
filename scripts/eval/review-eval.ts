/**
 * Accuracy test for Review check.
 *
 *   npx tsx scripts/eval/review-eval.ts [--data reviews.jsonl] [--max-false-alarms 0.1]
 *
 * Always runs the saved batches in fixtures/reviews (each must get the verdict in expected.json).
 * With --data, also scores a labelled JSONL file review by review (format in scripts/lib/review-dataset.ts).
 * Writes a Markdown summary and exits non-zero if a saved batch gets the wrong verdict
 * or real reviews get flagged more often than --max-false-alarms.
 */
import { appendFileSync, readFileSync } from "node:fs";
import { runReviewCheck } from "../../supabase/functions/_shared/reviews/index.ts";
import { arg } from "../lib/env-store.ts";
import { loadDataset, pct, rates, scoreDataset } from "../lib/review-dataset.ts";

const DATA = arg("data", "");
const MAX_FALSE_ALARMS = Number(arg("max-false-alarms", "0.1"));
const NOW = new Date("2026-12-19T06:00:00Z"); // the saved batches were written relative to this date
const offline = (async () => {
  throw new TypeError("offline");
}) as typeof fetch;

async function main() {
  const lines: string[] = ["## Review check accuracy", ""];
  let failed = false;

  const expected = JSON.parse(readFileSync("fixtures/reviews/expected.json", "utf8")) as Record<string, { verdict: string; productTitle?: string } | string>;
  lines.push("| Saved batch | Expected | Got | Flagged |", "| --- | --- | --- | --- |");
  for (const [file, want] of Object.entries(expected)) {
    if (typeof want === "string") continue;
    const text = readFileSync(`fixtures/reviews/${file}`, "utf8");
    const report = await runReviewCheck({ text, productTitle: want.productTitle }, {}, { fetch: offline, now: () => NOW, model: null, checkShop: false });
    const ok = report.verdict === want.verdict;
    failed ||= !ok;
    lines.push(`| ${file} | ${want.verdict} | ${ok ? "" : "❌ "}${report.verdict} | ${report.counts.flagged} of ${report.counts.reviews} |`);
  }

  if (DATA) {
    const scored = await scoreDataset(loadDataset(DATA));
    const r = rates(scored, (s) => s.ruleFlagged);
    const fake = scored.filter((s) => s.y === 1).length;
    lines.push(
      "",
      `Labelled data: ${scored.length} reviews (${fake} fake, ${scored.length - fake} genuine) in ${new Set(scored.map((s) => s.product)).size} batches.`,
      "",
      "| Per review | Rate |",
      "| --- | --- |",
      `| Fake reviews flagged | ${pct(r.detectionRate)} |`,
      `| Genuine reviews flagged | ${pct(r.falseAlarmRate)} |`,
    );
    if (r.falseAlarmRate > MAX_FALSE_ALARMS) {
      failed = true;
      lines.push("", `Genuine reviews flagged more than ${pct(MAX_FALSE_ALARMS)}.`);
    }
  }

  const md = `${lines.join("\n")}\n`;
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  if (failed) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
