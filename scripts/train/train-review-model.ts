/**
 * Train the Review check per-review model from a labelled JSONL file (format in scripts/lib/review-dataset.ts).
 *
 *   npx tsx scripts/train/train-review-model.ts --data reviews.jsonl [--min-samples 500]
 *   npx tsx scripts/train/train-review-model.ts --feedback [--days 180] [--min-answers 200]
 *
 * --data: per-review model from labelled reviews (your own hand labels, or data whose licence allows it).
 * --feedback: per-batch model from users' "Was this right?" answers (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY).
 * Either model only adds a "model estimate" line to the report (shadow mode); it never changes the verdict.
 * Writes supabase/functions/_shared/reviews/model-weights.ts only when, on held-out data, the model flags more
 * than the rules without flagging more than 10% of genuine reviews (or fine batches).
 */
import { appendFileSync, writeFileSync } from "node:fs";
import { features, predict, train, type TrainedModel } from "../../supabase/functions/_shared/scan/model.ts";
import { REVIEW_BATCH_MODEL, REVIEW_MODEL } from "../../supabase/functions/_shared/reviews/model-weights.ts";
import type { FeedbackRow } from "../../supabase/functions/_shared/store.ts";
import { arg, storeFromEnv } from "../lib/env-store.ts";
import { loadDataset, pct, rates, scoreDataset, type ScoredReview } from "../lib/review-dataset.ts";

const DATA = arg("data", "");
const FEEDBACK = process.argv.includes("--feedback");
const DAYS = Number(arg("days", "180"));
const MIN_SAMPLES = Number(arg(FEEDBACK ? "min-answers" : "min-samples", FEEDBACK ? "200" : "500"));
const OUT = "supabase/functions/_shared/reviews/model-weights.ts";
const MAX_FALSE_ALARMS = 0.1;

/** Stable 80/20 split by product, so one product's batch never lands in both halves. */
const isTest = (product: string) => {
  let h = 2166136261;
  for (const c of product) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) % 5 === 0;
};

export function fit(rows: ScoredReview[]): { model: TrainedModel; ok: boolean; reason: string } {
  const trainRows = rows.filter((r) => !isTest(r.product));
  const testRows = rows.filter((r) => isTest(r.product));
  const fitted = train(trainRows.map((r) => ({ x: r.x, y: r.y })));
  const draft: TrainedModel = { ...fitted, version: "", trainedAt: "", threshold: 0.5, metrics: {} as TrainedModel["metrics"] };
  const ruleFalseAlarms = rates(trainRows, (r) => r.ruleFlagged).falseAlarmRate;
  let threshold = 0.95;
  for (let t = 0.5; t <= 0.95; t += 0.05) {
    if (rates(trainRows, (r) => r.ruleFlagged || predict(draft, r.x) >= t).falseAlarmRate <= ruleFalseAlarms + 0.03) {
      threshold = Number(t.toFixed(2));
      break;
    }
  }
  draft.threshold = threshold;
  const combined = rates(testRows, (r) => r.ruleFlagged || predict(draft, r.x) >= threshold);
  const rule = rates(testRows, (r) => r.ruleFlagged);
  const date = new Date().toISOString();
  const model: TrainedModel = {
    ...draft,
    version: `r${date.slice(0, 10).replace(/-/g, "")}`,
    trainedAt: date,
    metrics: {
      samples: rows.length,
      testSamples: testRows.length,
      detectionRate: Number(combined.detectionRate.toFixed(3)),
      falseAlarmRate: Number(combined.falseAlarmRate.toFixed(3)),
      ruleDetectionRate: Number(rule.detectionRate.toFixed(3)),
      ruleFalseAlarmRate: Number(rule.falseAlarmRate.toFixed(3)),
    },
  };
  if (rows.length < MIN_SAMPLES) return { model, ok: false, reason: `only ${rows.length} labelled reviews; need ${MIN_SAMPLES}` };
  if (!testRows.length) return { model, ok: false, reason: "no products left for testing; add more products" };
  if (combined.falseAlarmRate > MAX_FALSE_ALARMS) return { model, ok: false, reason: `genuine reviews flagged would be ${pct(combined.falseAlarmRate)}` };
  if (combined.detectionRate <= rule.detectionRate) return { model, ok: false, reason: "doesn't catch more than the rules alone" };
  return { model, ok: true, reason: "better than the rules on held-out products" };
}

const flaggedVerdict = (v: string) => v === "coordinated" || v === "some_warning_signs";

/** One answer per person per product. "Right" keeps the verdict's label, "wrong" flips it. */
export function fromFeedback(rows: FeedbackRow[]): ScoredReview[] {
  const seen = new Set<string>();
  const out: ScoredReview[] = [];
  for (const f of rows) {
    const id = `${f.reporter}|${f.subject}`;
    if (seen.has(id) || f.verdict === "too_little" || f.verdict === "job_scam") continue;
    seen.add(id);
    const coordinated = flaggedVerdict(f.verdict) === f.correct;
    const signals = Object.entries(f.signals ?? {}).map(([id, status]) => ({ id, status: status as never, category: "content" as const, label: "", summary: "" }));
    out.push({ key: id, product: f.subject ?? id, y: coordinated ? 1 : 0, ruleFlagged: flaggedVerdict(f.verdict), x: features(signals) });
  }
  return out;
}

async function main() {
  let rows: ScoredReview[];
  if (FEEDBACK) {
    const store = storeFromEnv();
    if (!store) throw new Error("--feedback needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
    rows = fromFeedback(await store.feedback(DAYS, "reviews"));
  } else if (DATA) {
    rows = await scoreDataset(loadDataset(DATA));
  } else {
    throw new Error("Pass --data <file.jsonl> (format in scripts/lib/review-dataset.ts) or --feedback.");
  }
  const { model, ok, reason } = fit(rows);
  const m = model.metrics;
  const top = model.features.map((f, i) => [f, model.weights[i]] as const).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 12);
  const md = [
    `## Review check model training (${FEEDBACK ? "batches, from users' answers" : "single reviews, from labelled data"})`,
    "",
    `${m.samples} labelled ${FEEDBACK ? "answers" : "reviews"} (${m.testSamples} held out). **${ok ? "New model saved" : `Not saved: ${reason}`}.**`,
    "",
    "| On held-out products | Rules only | Rules + model |",
    "| --- | --- | --- |",
    `| ${FEEDBACK ? "Coordinated batches" : "Fake reviews"} flagged | ${pct(m.ruleDetectionRate)} | ${pct(m.detectionRate)} |`,
    `| ${FEEDBACK ? "Fine batches" : "Genuine reviews"} flagged | ${pct(m.ruleFalseAlarmRate)} | ${pct(m.falseAlarmRate)} |`,
    "",
    `Threshold ${model.threshold}. Strongest features: ${top.map(([f, w]) => `\`${f}\` ${w > 0 ? "+" : ""}${w}`).join(", ")}`,
    "",
  ].join("\n");
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  if (ok) {
    const perReview = FEEDBACK ? REVIEW_MODEL : model;
    const perBatch = FEEDBACK ? model : REVIEW_BATCH_MODEL;
    writeFileSync(
      OUT,
      [
        "// Generated by scripts/train/train-review-model.ts. Don't edit by hand.",
        "// Both stay empty until trained; the check then just skips them. Neither changes the verdict.",
        `// Last run: ${md.split("\n")[2]}`,
        'import type { TrainedModel } from "../scan/model.ts";',
        "",
        "/** Per review, from labelled reviews (--data). */",
        `export const REVIEW_MODEL: TrainedModel | null = ${JSON.stringify(perReview, null, 2)};`,
        "",
        '/** Per batch, from users\' "Was this right?" answers (--feedback). */',
        `export const REVIEW_BATCH_MODEL: TrainedModel | null = ${JSON.stringify(perBatch, null, 2)};`,
        "",
      ].join("\n"),
    );
  }
}

if (process.argv[1]?.endsWith("train-review-model.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
