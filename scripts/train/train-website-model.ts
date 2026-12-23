/**
 * Train the Website check scoring model from labelled data:
 *  - nightly accuracy results (known phishing links vs. popular real sites), saved in eval_samples
 *  - "Was this result right?" answers from users (feedback table)
 *
 *   npx tsx scripts/train/train-website-model.ts [--days 90] [--min-samples 200] [--from eval-results/website.json]
 *     [--ignore no-https,http-status]   (the default)
 *
 * --ignore leaves signals out of the model when they describe how the data was collected rather
 * than the site. In the training agent's data, scam links come from feeds as typed (often http://)
 * while real sites are typed bare (so https), and many listed scam pages answer 404 after being
 * taken down. A model allowed to see those learns the lists, not scams.
 *
 * Writes supabase/functions/_shared/scan/model-weights.ts only when the model, used the way the
 * scanner uses it (it can only raise a verdict), catches more phishing than the rules alone without
 * pushing false alarms over 5% on held-out data. It must also beat the model already in use, if any.
 * Otherwise it reports why and leaves the old model.
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { features, predict, train, type Sample, type TrainedModel } from "../../supabase/functions/_shared/scan/model.ts";
import { MODEL } from "../../supabase/functions/_shared/scan/model-weights.ts";
import type { EvalSample, FeedbackRow } from "../../supabase/functions/_shared/store.ts";
import { arg, storeFromEnv } from "../lib/env-store.ts";

const DAYS = Number(arg("days", "90"));
const MIN_SAMPLES = Number(arg("min-samples", "200"));
const FROM = arg("from", "");
/** Left out by default: every feed-based run has these quirks (see above). Pass --ignore none to keep them. */
export const DEFAULT_IGNORE = "no-https,http-status";
const IGNORE = new Set(arg("ignore", DEFAULT_IGNORE).split(",").filter((id) => id && id !== "none"));
const OUT = "supabase/functions/_shared/scan/model-weights.ts";
const MAX_FALSE_ALARMS = 0.05;

const flagged = (verdict: string) => verdict === "dangerous" || verdict === "suspicious";

interface Row {
  key: string;
  signals: Record<string, string>;
  riskScore: number;
  ruleFlagged: boolean;
  y: 0 | 1;
}

/**
 * Feeds whose terms don't allow model training: abuse.ch (URLhaus) bars training AI on its data
 * without written consent, and OpenPhish's free feed is limited and sells ML use. Their links can
 * still test the scanner; they just never teach the model.
 */
export const NO_TRAINING_SOURCES = /urlhaus|abuse\.ch|openphish/i;

export function fromEval(samples: EvalSample[]): Row[] {
  return samples
    .filter((s) => s.verdict !== "error" && !NO_TRAINING_SOURCES.test(s.source ?? ""))
    .map((s) => ({ key: s.input, signals: s.signals, riskScore: s.risk_score, ruleFlagged: flagged(s.verdict), y: s.label === "phishing" ? 1 : 0 }));
}

/** A user saying "wrong" flips the verdict; "right" confirms it. One answer per person per site. */
export function fromFeedback(rows: FeedbackRow[]): Row[] {
  const seen = new Set<string>();
  const out: Row[] = [];
  for (const f of rows) {
    const id = `${f.reporter}|${f.subject}`;
    if (!f.subject || seen.has(id) || f.verdict === "incomplete") continue;
    seen.add(id);
    const saidScam = flagged(f.verdict) === f.correct;
    out.push({ key: f.subject, signals: f.signals, riskScore: Number.NaN, ruleFlagged: flagged(f.verdict), y: saidScam ? 1 : 0 });
  }
  return out;
}

/** Stable 80/20 split by site, so the same site never lands in both halves. */
const isTest = (key: string) => {
  let h = 2166136261;
  for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) % 5 === 0;
};

const toSample = (r: Row): Sample => ({ x: features(Object.entries(r.signals).filter(([id]) => !IGNORE.has(id)).map(([id, status]) => ({ id, status: status as never, category: "content", label: "", summary: "" })), Number.isNaN(r.riskScore) ? undefined : r.riskScore), y: r.y });

function rates(rows: Row[], flag: (r: Row) => boolean) {
  const pos = rows.filter((r) => r.y === 1);
  const neg = rows.filter((r) => r.y === 0);
  return {
    detectionRate: pos.length ? pos.filter(flag).length / pos.length : 0,
    falseAlarmRate: neg.length ? neg.filter(flag).length / neg.length : 0,
  };
}

export function fit(rows: Row[], current: TrainedModel | null = MODEL): { model: TrainedModel; ok: boolean; reason: string } {
  const trainRows = rows.filter((r) => !isTest(r.key));
  const testRows = rows.filter((r) => isTest(r.key));
  const fitted = train(trainRows.map(toSample));
  const draft: TrainedModel = { ...fitted, version: "", trainedAt: "", threshold: 0.5, metrics: {} as TrainedModel["metrics"] };

  // Pick the lowest threshold that keeps extra false alarms on real sites under 2% (training half).
  const probability = new Map(trainRows.map((r) => [r, predict(draft, toSample(r).x)]));
  const ruleFalseAlarms = rates(trainRows, (r) => r.ruleFlagged).falseAlarmRate;
  let threshold = 0.95;
  for (let t = 0.5; t <= 0.95; t += 0.05) {
    const { falseAlarmRate } = rates(trainRows, (r) => r.ruleFlagged || probability.get(r)! >= t);
    if (falseAlarmRate <= ruleFalseAlarms + 0.02) {
      threshold = Number(t.toFixed(2));
      break;
    }
  }
  draft.threshold = threshold;

  const combined = rates(testRows, (r) => r.ruleFlagged || predict(draft, toSample(r).x) >= threshold);
  const rule = rates(testRows, (r) => r.ruleFlagged);
  const date = new Date().toISOString();
  const model: TrainedModel = {
    ...draft,
    version: `m${date.slice(0, 10).replace(/-/g, "")}`,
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
  if (rows.length < MIN_SAMPLES) return { model, ok: false, reason: `only ${rows.length} labelled samples; need ${MIN_SAMPLES}` };
  if (combined.falseAlarmRate > MAX_FALSE_ALARMS) return { model, ok: false, reason: `false alarms would be ${(combined.falseAlarmRate * 100).toFixed(1)}%` };
  if (combined.detectionRate <= rule.detectionRate) return { model, ok: false, reason: "doesn't catch more than the rules alone" };
  if (current) {
    const inUse = rates(testRows, (r) => r.ruleFlagged || predict(current, toSample(r).x) >= current.threshold);
    if (combined.detectionRate <= inUse.detectionRate || combined.falseAlarmRate > inUse.falseAlarmRate) return { model, ok: false, reason: "isn't better than the model already in use" };
  }
  return { model, ok: true, reason: "better than the rules on held-out data" };
}

async function main() {
  const rows: Row[] = [];
  const store = storeFromEnv();
  if (store) {
    rows.push(...fromEval(await store.evalSamples(DAYS)));
    rows.push(...fromFeedback(await store.feedback(DAYS)));
  }
  if (FROM && existsSync(FROM)) {
    const file = JSON.parse(readFileSync(FROM, "utf8")) as { results: Array<{ input: string; label: "phishing" | "benign"; source: string; verdict: string; riskScore: number; signals?: Record<string, string> }> };
    rows.push(...fromEval(file.results.filter((r) => r.signals).map((r) => ({ input: r.input, label: r.label, source: r.source, verdict: r.verdict, risk_score: r.riskScore, signals: r.signals! }))));
  }
  const { model, ok, reason } = fit(rows);
  const m = model.metrics;
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const top = model.features.map((f, i) => [f, model.weights[i]] as const).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 12);
  const md = [
    "## Website check model training",
    "",
    `${m.samples} labelled samples (${m.testSamples} held out for testing). **${ok ? "New model saved" : `Not saved: ${reason}`}.**`,
    "",
    "| On held-out sites | Rules only | Rules + model |",
    "| --- | --- | --- |",
    `| Phishing caught | ${pct(m.ruleDetectionRate)} | ${pct(m.detectionRate)} |`,
    `| Real sites flagged | ${pct(m.ruleFalseAlarmRate)} | ${pct(m.falseAlarmRate)} |`,
    "",
    `Threshold ${model.threshold}. Strongest features: ${top.map(([f, w]) => `\`${f}\` ${w > 0 ? "+" : ""}${w}`).join(", ")}`,
    "",
  ].join("\n");
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  if (ok) {
    writeFileSync(
      OUT,
      `// Generated by scripts/train/train-website-model.ts. Don't edit by hand.\n// ${md.split("\n")[2]}\nimport type { TrainedModel } from "./model.ts";\n\nexport const MODEL: TrainedModel | null = ${JSON.stringify(model, null, 2)};\n`,
    );
  }
}

if (process.argv[1]?.endsWith("train-website-model.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
