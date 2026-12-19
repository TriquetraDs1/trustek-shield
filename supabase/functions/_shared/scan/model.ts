/**
 * A small logistic-regression model trained on labelled scans (nightly accuracy runs and
 * reviewed user reports). Each feature is "<signal id>:<status>", so the model learns how much
 * each finding really predicts phishing instead of relying on hand-set weights.
 *
 * It runs in shadow mode by default: its estimate is added to the report but doesn't change the
 * verdict. Set USE_MODEL=1 on the server once the training metrics look good.
 */
import type { Signal } from "./types.ts";

export interface TrainedModel {
  version: string;
  trainedAt: string;
  features: string[];
  weights: number[];
  bias: number;
  /** Probability at or above which the model calls a site phishing. */
  threshold: number;
  metrics: { samples: number; testSamples: number; detectionRate: number; falseAlarmRate: number; ruleDetectionRate: number; ruleFalseAlarmRate: number };
}

export function features(signals: Signal[], riskScore?: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of signals) {
    if (s.status === "skipped") continue;
    out.set(`${s.id}:${s.status}`, 1);
  }
  if (riskScore !== undefined) out.set("rule_score", riskScore / 100);
  return out;
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

export function predict(model: TrainedModel, x: Map<string, number>): number {
  let z = model.bias;
  model.features.forEach((name, i) => {
    const v = x.get(name);
    if (v) z += model.weights[i] * v;
  });
  return sigmoid(z);
}

export interface Sample {
  x: Map<string, number>;
  y: 0 | 1;
}

/** Plain batch gradient descent with L2 regularisation. Small data, so simple is fine. */
export function train(samples: Sample[], options: { epochs?: number; rate?: number; l2?: number; minCount?: number } = {}): Omit<TrainedModel, "version" | "trainedAt" | "threshold" | "metrics"> {
  const { epochs = 400, rate = 0.5, l2 = 0.01, minCount = 3 } = options;
  // Ignore features seen fewer than minCount times; they'd just memorise single cases.
  const counts = new Map<string, number>();
  for (const s of samples) for (const k of s.x.keys()) counts.set(k, (counts.get(k) ?? 0) + 1);
  const names = [...counts].filter(([, c]) => c >= minCount).map(([k]) => k).sort();
  const index = new Map(names.map((n, i) => [n, i]));
  const weights = new Array<number>(names.length).fill(0);
  let bias = 0;
  const n = samples.length || 1;
  for (let epoch = 0; epoch < epochs; epoch++) {
    const grad = new Array<number>(names.length).fill(0);
    let gradBias = 0;
    for (const s of samples) {
      let z = bias;
      for (const [k, v] of s.x) {
        const i = index.get(k);
        if (i !== undefined) z += weights[i] * v;
      }
      const err = sigmoid(z) - s.y;
      gradBias += err;
      for (const [k, v] of s.x) {
        const i = index.get(k);
        if (i !== undefined) grad[i] += err * v;
      }
    }
    for (let i = 0; i < weights.length; i++) weights[i] -= rate * (grad[i] / n + l2 * weights[i]);
    bias -= rate * (gradBias / n);
  }
  return { features: names, weights: weights.map((w) => Number(w.toFixed(4))), bias: Number(bias.toFixed(4)) };
}
