/**
 * TEST ONLY: how Review check's per-review checks do on public research datasets of fake reviews.
 *
 *   npm install --no-save hyparquet && npx tsx scripts/eval/review-research-eval.ts
 *
 * The AI-wording model (scripts/train/reviews) learned from these reviews, so it is left out here.
 * These datasets are downloaded at run time and never stored in the repo.
 * Both label "fake" as
 * machine-written reviews (GPT-2 era in Salminen et al. 2022; a 2026 LLM in "modern-fake-reviews"),
 * which is a different kind of fake from the paid or copied reviews Review check looks for.
 * There are no dates, reviewers or product pages, so only the single-review checks can run.
 */
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { reviewFlags } from "../../supabase/functions/_shared/reviews/signals.ts";
import { pct, rates } from "../lib/review-dataset.ts";

const DIR = "eval-results/research";
const DATASETS = [
  { name: "Salminen et al. 2022 (GPT-2 fakes)", repo: "theArijitDas/Fake-Reviews-Dataset", file: "data/train-00000-of-00001.parquet", text: "text", fake: (l: unknown) => Number(l) === 1 },
  { name: "Modern LLM fakes (2026)", repo: "Flowerly/modern-fake-reviews", file: "data/test-00000-of-00001.parquet", text: "text_", fake: (l: unknown) => l === "CG" },
];

async function download(repo: string, file: string): Promise<string> {
  mkdirSync(DIR, { recursive: true });
  const path = `${DIR}/${repo.replace("/", "_")}.parquet`;
  if (!existsSync(path)) {
    const response = await fetch(`https://huggingface.co/datasets/${repo}/resolve/main/${file}`, { signal: AbortSignal.timeout(300_000) });
    if (!response.ok) throw new Error(`${repo}: HTTP ${response.status}`);
    writeFileSync(path, Buffer.from(await response.arrayBuffer()));
  }
  return path;
}

async function main() {
  const name = "hyparquet";
  const { asyncBufferFromFile, parquetReadObjects } = (await import(name)) as {
    asyncBufferFromFile: (p: string) => Promise<unknown>;
    parquetReadObjects: (o: { file: unknown }) => Promise<Array<Record<string, unknown>>>;
  };
  const lines = ["## Review check on research datasets (test only)", "", "| Dataset | Reviews | Fakes flagged | Genuine flagged | Most common reason on fakes |", "| --- | --- | --- | --- | --- |"];
  for (const d of DATASETS) {
    const rows = await parquetReadObjects({ file: await asyncBufferFromFile(await download(d.repo, d.file)) });
    const reasons = new Map<string, number>();
    const scored = rows.map((r) => {
      const stars = Number(r.rating);
      const flags = reviewFlags({ text: String(r[d.text] ?? ""), stars: stars >= 1 && stars <= 5 ? Math.round(stars) : null }, null);
      const y = d.fake(r.label) ? 1 : 0;
      if (y) for (const f of flags) reasons.set(f.id, (reasons.get(f.id) ?? 0) + 1);
      return { y: y as 0 | 1, flagged: flags.reduce((s, f) => s + f.weight, 0) >= 30 };
    });
    const r = rates(scored, (s) => s.flagged);
    const top = [...reasons].sort((a, b) => b[1] - a[1])[0];
    lines.push(`| ${d.name} | ${scored.length} | ${pct(r.detectionRate)} | ${pct(r.falseAlarmRate)} | ${top ? `${top[0]} (${top[1]})` : "none"} |`);
  }
  lines.push("", "Single-review checks only: no batch checks (copies, bursts, star shape), which is where Review check finds most coordinated reviews.", "");
  const md = lines.join("\n");
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
