/**
 * Turns what was saved on the private "Review labelling" page into labelled reviews.
 *
 * The page keeps two collections, exported as JSONL (one {"id", "data"} per line):
 * - written: pairs of one true and one made-up review. The writer knows which is which, so the label is certain.
 * - pages: reviews pasted from a product page, each marked fake, genuine or unsure, with a reason.
 *
 * Keep these files in labels/ (ignored by git). Shops' terms don't allow republishing their reviews,
 * and friends wrote the others for testing, not for publishing.
 */
import type { LabelledReview } from "../lib/review-dataset.ts";

export interface WrittenPair {
  writer: string;
  at: string;
  real: { product: string; stars: number; text: string };
  fake: { product: string; stars: number; text: string };
}

export interface JudgedPage {
  product: string;
  platform: string | null;
  at: string;
  reviews: Array<Omit<LabelledReview, "product" | "label"> & { label: "fake" | "genuine" | "unsure" | null; why: string | null }>;
}

export type WrittenReview = LabelledReview & { writer: string };

export function readExport<T>(jsonl: string): Array<{ id: string; data: T }> {
  return jsonl.split("\n").filter((l) => l.trim()).map((l, n) => {
    const row = JSON.parse(l) as { id?: unknown; data?: T };
    if (typeof row.id !== "string" || !row.data) throw new Error(`line ${n + 1}: needs "id" and "data"`);
    return { id: row.id, data: row.data };
  });
}

/** Each review is its own batch: a written pair isn't a product page, so batch checks mustn't compare the two. */
export function fromWritten(rows: Array<{ id: string; data: WrittenPair }>): WrittenReview[] {
  return rows.flatMap(({ id, data }) =>
    (["real", "fake"] as const).map((side) => ({
      text: data[side].text,
      stars: data[side].stars,
      product: `${id}-${side}`,
      label: side === "fake" ? ("fake" as const) : ("genuine" as const),
      writer: data.writer.trim().toLowerCase(),
    })),
  );
}

/**
 * Reviews with a yes or no answer. The whole page goes in as one batch so copies and bursts can be seen;
 * unsure and unanswered reviews stay in the batch but are never scored.
 */
export function fromPages(rows: Array<{ id: string; data: JudgedPage }>): Array<{ id: string; reviews: JudgedPage["reviews"]; judged: Array<{ index: number; fake: boolean }> }> {
  return rows.map(({ id, data }) => ({
    id,
    reviews: data.reviews,
    judged: data.reviews.flatMap((r, index) => (r.label === "fake" || r.label === "genuine" ? [{ index, fake: r.label === "fake" }] : [])),
  }));
}
