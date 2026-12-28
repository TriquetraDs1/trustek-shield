/**
 * Which words are common in headlines, so News check knows that sharing "police", "arrested" and "lakh" says little.
 *
 *   npx tsx scripts/train/headline-words.ts [--days 12]
 *
 * Reads the same article files as scripts/sync/headlines.ts and rewrites
 * supabase/functions/_shared/news/common-words.ts. Worth running again when the news has moved on, about twice a year.
 */
import { writeFileSync } from "node:fs";
import { arg } from "../lib/env-store.ts";
import { minutesBack, readMinute } from "../lib/headline-files.ts";

const DAYS = Number(arg("days", "12"));
const OUT = new URL("../../supabase/functions/_shared/news/common-words.ts", import.meta.url);

const minutes = minutesBack(DAYS);
const wordsByUrl = new Map<string, string[]>();
await Promise.all(Array.from({ length: 40 }, async () => {
  for (let time = minutes.pop(); time !== undefined; time = minutes.pop()) {
    for (const row of await readMinute(time).catch(() => [])) wordsByUrl.set(row.url, row.words);
  }
}));

const count = new Map<string, number>();
for (const words of wordsByUrl.values()) for (const word of words) count.set(word, (count.get(word) ?? 0) + 1);
const between = (low: number, high: number) =>
  [...count].filter(([, n]) => n / wordsByUrl.size >= low && n / wordsByUrl.size < high).map(([word]) => word).sort().join(" ");

writeFileSync(OUT, `/**
 * Common words in headlines, cut to six letters like headlineWords() does. Made by scripts/train/headline-words.ts
 * from ${wordsByUrl.size.toLocaleString("en-US")} headlines of ${DAYS} days up to ${new Date().toISOString().slice(0, 10)}.
 */
/** In at least 1 headline in 100. */
export const VERY_COMMON = ${JSON.stringify(between(0.01, 1.01))};
/** In at least 1 in 250. */
export const COMMON = ${JSON.stringify(between(0.004, 0.01))};
/** In at least 1 in 650. */
export const FAIRLY_COMMON = ${JSON.stringify(between(0.0015, 0.004))};
`);
console.log(`Counted ${count.size.toLocaleString("en-US")} words in ${wordsByUrl.size.toLocaleString("en-US")} headlines.`);
