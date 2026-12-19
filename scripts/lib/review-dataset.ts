/**
 * Labelled review data for the Review check accuracy test and model training.
 *
 * One JSON object per line (JSONL):
 *   {"text": "...", "stars": 5, "date": "2026-11-03", "verified": true, "product": "boat-airdopes-141", "label": "fake"}
 * label is "fake" or "genuine". Reviews with the same "product" are checked together as one batch,
 * because duplicates and bursts only show up across a batch.
 *
 * Only use data whose licence allows it. Many public review datasets (for example scraped Amazon or Yelp sets)
 * are research-only or forbid commercial use; check before training a model that ships in the product.
 */
import { readFileSync } from "node:fs";
import { reviewFeatures, runReviewCheck } from "../../supabase/functions/_shared/reviews/index.ts";
import { batchSignals, duplicateGroups, reviewFlags } from "../../supabase/functions/_shared/reviews/signals.ts";
import type { Review } from "../../supabase/functions/_shared/reviews/types.ts";

export interface LabelledReview extends Review {
  product: string;
  label: "fake" | "genuine";
}

export interface ScoredReview {
  key: string;
  product: string;
  y: 0 | 1;
  ruleFlagged: boolean;
  x: Map<string, number>;
}

const BATCH = 500;
const offline = (async () => {
  throw new TypeError("offline");
}) as typeof fetch;

export function loadDataset(path: string): LabelledReview[] {
  const out: LabelledReview[] = [];
  for (const [n, line] of readFileSync(path, "utf8").split("\n").entries()) {
    if (!line.trim()) continue;
    const o = JSON.parse(line) as Partial<LabelledReview>;
    if (typeof o.text !== "string" || !o.text.trim() || (o.label !== "fake" && o.label !== "genuine")) {
      throw new Error(`${path}:${n + 1}: needs "text" and "label" ("fake" or "genuine")`);
    }
    out.push({ ...o, text: o.text, product: String(o.product ?? "default"), label: o.label });
  }
  return out;
}

/** Runs the rule checks batch by batch and returns, for each review, the rule result and the model features. */
export async function scoreDataset(rows: LabelledReview[], now = new Date()): Promise<ScoredReview[]> {
  const byProduct = new Map<string, LabelledReview[]>();
  for (const r of rows) byProduct.set(r.product, [...(byProduct.get(r.product) ?? []), r]);
  const out: ScoredReview[] = [];
  for (const [product, all] of byProduct) {
    for (let start = 0; start < all.length; start += BATCH) {
      const batch = all.slice(start, start + BATCH);
      const reviews: Review[] = batch.map(({ product: _p, label: _l, ...review }) => review);
      const report = await runReviewCheck({ reviews }, {}, { fetch: offline, now: () => now, model: null, checkShop: false });
      const flagged = new Set(report.flagged.map((f) => f.index));
      const groups = duplicateGroups(reviews);
      const inGroup = new Set(groups.flat());
      const burstDays = new Set(batchSignals(reviews, groups).facts.burstDays.map((d) => d.date));
      batch.forEach((r, i) => {
        const onBurst = Boolean(r.date && burstDays.has(r.date) && r.stars === 5);
        out.push({
          key: `${product}#${start + i}`,
          product,
          y: r.label === "fake" ? 1 : 0,
          ruleFlagged: flagged.has(i),
          x: reviewFeatures(reviewFlags(reviews[i], null), inGroup.has(i), onBurst, reviews[i]),
        });
      });
    }
  }
  return out;
}

export function rates<T extends { y: 0 | 1 }>(rows: T[], flag: (r: T) => boolean) {
  const pos = rows.filter((r) => r.y === 1);
  const neg = rows.filter((r) => r.y === 0);
  return {
    detectionRate: pos.length ? pos.filter(flag).length / pos.length : 0,
    falseAlarmRate: neg.length ? neg.filter(flag).length / neg.length : 0,
  };
}

export const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
