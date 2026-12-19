/**
 * Turn reviews copied from a product page into a file to label by hand, for training Review check.
 *
 *   npx tsx scripts/label/reviews-to-label.ts --in pasted.txt --product boat-airdopes-141 >> labels/reviews.jsonl
 *
 * Paste the reviews exactly as you would into Review check (stars and dates included) into pasted.txt.
 * Each review becomes one line with "label": "". Open the file and set each label to "fake" or "genuine".
 * Lines left blank stop training with an error, so nothing half-labelled slips in.
 *
 * What counts as fake: paid, rewarded or free-product reviews that don't say so; copies of other reviews;
 * reviews by the seller or a competitor. Unsure? Delete the line rather than guess.
 * Label whole pages (including the boring genuine reviews), not just the suspicious ones.
 */
import { readFileSync } from "node:fs";
import { parseReviews } from "../../supabase/functions/_shared/reviews/parse.ts";
import { arg } from "../lib/env-store.ts";

const IN = arg("in", "");
const PRODUCT = arg("product", "");
if (!IN || !PRODUCT) {
  console.error("Usage: --in pasted.txt --product <short-name>");
  process.exit(1);
}
const { reviews, platform } = parseReviews(readFileSync(IN, "utf8"), new Date());
for (const { author: _author, ...r } of reviews) {
  console.log(JSON.stringify({ product: PRODUCT, platform, label: "", ...r }));
}
console.error(`${reviews.length} reviews written. Now set each "label" to "fake" or "genuine".`);
