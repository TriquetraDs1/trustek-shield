/**
 * What the labels from the "Review labelling" page say about Review check.
 *
 *   npx tsx scripts/eval/review-labels-eval.ts [--written labels/written.jsonl] [--pages labels/pages.jsonl]
 *
 * Written pairs answer: does Review check catch made-up reviews today, and could a model learn to?
 * It compares two models by cross-validation, always testing on pairs (or writers) left out of training:
 * - clues: what train-review-model.ts uses today, the rule findings plus stars and length
 * - words: the review's own words
 * Judged pages answer: how often do the rules agree with a person who had a reason?
 * Prints counts only, never review text. Changes nothing.
 */
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { readsLikeAi } from "../../supabase/functions/_shared/reviews/ai-text.ts";
import { runReviewCheck } from "../../supabase/functions/_shared/reviews/index.ts";
import { words } from "../../supabase/functions/_shared/reviews/text.ts";
import { predict, train, type TrainedModel } from "../../supabase/functions/_shared/scan/model.ts";
import { fromPages, fromWritten, readExport, type JudgedPage, type WrittenPair, type WrittenReview } from "../label/from-page.ts";
import { arg } from "../lib/env-store.ts";
import { pct, scoreDataset } from "../lib/review-dataset.ts";

const FOLDS = 10;
const MIN_WRITERS = 5;
const offline = (async () => {
  throw new TypeError("offline");
}) as typeof fetch;

/** Words and word pairs, scaled so long reviews don't count for more. */
export function wordFeatures(text: string): Map<string, number> {
  const w = words(text);
  const seen = new Set<string>();
  w.forEach((word, i) => {
    seen.add(word);
    if (i) seen.add(`${w[i - 1]} ${word}`);
  });
  const value = 5 / Math.sqrt(seen.size || 1);
  return new Map([...seen].map((k) => [k, value]));
}

/** Share of reviews labelled correctly when their group was left out of training. */
export function crossValidate(rows: Array<{ x: Map<string, number>; y: 0 | 1; group: string }>, folds = FOLDS): number {
  const groups = [...new Set(rows.map((r) => r.group))];
  const fold = new Map(groups.map((g, i) => [g, i % folds]));
  let right = 0;
  for (let f = 0; f < Math.min(folds, groups.length); f++) {
    const model = { ...train(rows.filter((r) => fold.get(r.group) !== f)), threshold: 0.5 } as TrainedModel;
    for (const r of rows) if (fold.get(r.group) === f && (predict(model, r.x) >= 0.5 ? 1 : 0) === r.y) right++;
  }
  return right / rows.length;
}

/** 95% margin of error for a share measured on n reviews. */
export const margin = (share: number, n: number) => 1.96 * Math.sqrt((share * (1 - share)) / n);

export async function writtenReport(reviews: WrittenReview[]): Promise<string[]> {
  const scored = await scoreDataset(reviews);
  const at = new Map(scored.map((s) => [s.product, s]));
  const writers = new Set(reviews.map((r) => r.writer));
  // With enough writers, test on people the model has never read; otherwise at least on unseen pairs.
  const byWriter = writers.size >= MIN_WRITERS;
  const group = (r: WrittenReview) => (byWriter ? r.writer : r.product.replace(/-(real|fake)$/, ""));
  const y = (r: WrittenReview) => (r.label === "fake" ? (1 as const) : (0 as const));
  const clues = crossValidate(reviews.map((r) => ({ x: at.get(r.product)!.x, y: y(r), group: group(r) })));
  const text = crossValidate(reviews.map((r) => ({ x: wordFeatures(r.text), y: y(r), group: group(r) })));
  const flagged = (label: string, test: (r: WrittenReview) => boolean) => {
    const of = reviews.filter((r) => r.label === label);
    return `${of.filter(test).length} of ${of.length}`;
  };
  const rule = (r: WrittenReview) => at.get(r.product)!.ruleFlagged;
  const ai = (r: WrittenReview) => readsLikeAi(r.text) === true;
  return [
    `### Written reviews: ${reviews.length} from ${writers.size} ${writers.size === 1 ? "person" : "people"}`,
    "",
    "| Today | Made-up flagged | True flagged |",
    "| --- | --- | --- |",
    `| Rules | ${flagged("fake", rule)} | ${flagged("genuine", rule)} |`,
    `| Reads like AI | ${flagged("fake", ai)} | ${flagged("genuine", ai)} |`,
    "",
    `| Model, tested on ${byWriter ? "people" : "pairs"} it never saw | Right | Guessing |`,
    "| --- | --- | --- |",
    `| Clues (today's trainer) | ${pct(clues)} ± ${pct(margin(clues, reviews.length))} | 50% |`,
    `| Words | ${pct(text)} ± ${pct(margin(text, reviews.length))} | 50% |`,
    "",
  ];
}

export async function pagesReport(pages: ReturnType<typeof fromPages>, now = new Date()): Promise<string[]> {
  const counts = { fake: [0, 0], genuine: [0, 0] };
  for (const page of pages) {
    if (!page.judged.length) continue;
    const reviews = page.reviews.map(({ label: _label, why: _why, ...r }) => ({ ...r, text: r.text || r.title || "" }));
    const report = await runReviewCheck({ reviews }, {}, { fetch: offline, now: () => now, model: null, checkShop: false });
    const flagged = new Set(report.flagged.map((f) => f.index));
    for (const j of page.judged) {
      const c = counts[j.fake ? "fake" : "genuine"];
      c[1]++;
      if (flagged.has(j.index)) c[0]++;
    }
  }
  return [
    `### Judged product pages: ${pages.length}`,
    "",
    `Rules flagged ${counts.fake[0]} of ${counts.fake[1]} reviews marked fake, and ${counts.genuine[0]} of ${counts.genuine[1]} marked genuine.`,
    "",
  ];
}

async function main() {
  const load = (name: string) => {
    const path = arg(name, `labels/${name}.jsonl`);
    return existsSync(path) ? readFileSync(path, "utf8") : "";
  };
  const written = fromWritten(readExport<WrittenPair>(load("written")));
  const pages = fromPages(readExport<JudgedPage>(load("pages")));
  if (written.length < 4 && !pages.length) throw new Error("No labels found. Export the labelling page to labels/written.jsonl and labels/pages.jsonl first.");
  console.log([...(written.length >= 4 ? await writtenReport(written) : []), ...(pages.length ? await pagesReport(pages) : [])].join("\n"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
