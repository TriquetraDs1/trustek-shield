/**
 * Accuracy test for News check's claim matching, using real fact-checks.
 *
 *   npx tsx scripts/eval/news-match-eval.ts [--pairs 400] [--feed path]
 *
 * When two fact-checkers check the same viral post, they describe the claim in their own words.
 * One version goes into a test archive; the other is pasted into News check, which should find it
 * ("same claim, reworded"). Claims checked by only one fact-checker are pasted too, with their own
 * fact-check left out of the archive: those should NOT be matched to something else ("different claim").
 * Also reports, for each match-score cut-off (similarity + WORD_WEIGHT x word overlap), how often each kind
 * clears it, to tune SEMANTIC_MATCH in supabase/functions/_shared/news/semantic.ts.
 * Needs the gte-small model (downloaded from Hugging Face on first run).
 */
import { appendFileSync, writeFileSync } from "node:fs";
import { runNewsCheck } from "../../supabase/functions/_shared/news/index.ts";
import { cosine, SEMANTIC_MATCH, WORD_WEIGHT, wordOverlap } from "../../supabase/functions/_shared/news/semantic.ts";
import { memoryStore } from "../../supabase/functions/_shared/store.ts";
import { arg } from "../lib/env-store.ts";
import { loadFeed, nodeEmbedder, type FeedClaim } from "../lib/claimreview.ts";

const PAIRS = Number(arg("pairs", "400"));
const FEED = arg("feed", "eval-results/claimreview.json");
const offline = (async () => {
  throw new TypeError("offline");
}) as typeof fetch;

/** A post URL specific enough to identify one claim (not a home page or an archive service). */
const specific = (u: string) => {
  try {
    const url = new URL(u);
    return url.pathname.length > 8 && !/(^|\.)(archive\.(org|ph|today|is|li)|perma\.cc|ghostarchive\.org)$/.test(url.hostname);
  } catch {
    return false;
  }
};
const days = (a: string | null, b: string | null) => (a && b ? Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000 : Infinity);

function seededShuffle<T>(items: T[], seed = 7): T[] {
  const out = [...items];
  let s = seed;
  for (let i = out.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function buildPairs(rows: FeedClaim[], max: number) {
  const en = rows.filter((r) => r.language === "en" && r.rating !== "unrated" && r.claim.length >= 30);
  const byPost = new Map<string, FeedClaim[]>();
  for (const r of en) for (const a of new Set(r.appearances.filter(specific).map((u) => u.replace(/[?#].*$/, "").replace(/\/$/, "")))) byPost.set(a, [...(byPost.get(a) ?? []), r]);
  const pairs: Array<[FeedClaim, FeedClaim]> = [];
  const used = new Set<string>();
  for (const group of byPost.values()) {
    // Exactly two fact-checks of the post: posts shared by many fact-checks are usually generic pages.
    const unique = group.filter((r, i) => group.findIndex((x) => x.url === r.url) === i);
    if (unique.length !== 2) continue;
    const [a, b] = unique;
    if ( a.publisher === b.publisher || a.claim === b.claim || used.has(a.url) || used.has(b.url) || days(a.review_date, b.review_date) > 60) continue;
    used.add(a.url);
    used.add(b.url);
    pairs.push([a, b]);
  }
  const singles = seededShuffle(en.filter((r) => !used.has(r.url)));
  const picked = seededShuffle(pairs).slice(0, max);
  return { pairs: picked, singles: singles.slice(0, max), filler: singles.slice(max, max * 6) };
}

async function main() {
  const { pairs, singles, filler } = buildPairs(await loadFeed(FEED), PAIRS);
  const batchEmbed = await nodeEmbedder();
  const cache = new Map<string, number[]>();
  const embedMany = async (texts: string[]) => {
    const todo = [...new Set(texts.filter((t) => !cache.has(t)))];
    for (let i = 0; i < todo.length; i += 64) {
      const slice = todo.slice(i, i + 64);
      (await batchEmbed(slice)).forEach((v, j) => cache.set(slice[j], v));
    }
  };
  const embed = async (text: string) => {
    await embedMany([text]);
    return cache.get(text)!;
  };
  // The archive: one side of each pair, plus unrelated fact-checks so there is something to wrongly match.
  const archive = [...pairs.map(([a]) => a), ...filler];
  await embedMany([...archive, ...pairs.map(([, b]) => b), ...singles].map((r) => r.claim));
  const { store } = memoryStore({ factChecks: archive.map(({ appearances: _a, ...r }) => ({ ...r, embedding: cache.get(r.claim)! })) });
  // The check saves what it finds; keep the archive fixed for a fair test.
  store.saveFactChecks = async () => undefined;

  // Similarity of each query to its true partner, and to the closest unrelated archive entry.
  const score = (q: string, c: string) => cosine(cache.get(q)!, cache.get(c)!) + WORD_WEIGHT * wordOverlap(q, c);
  const closest = (claim: string) => Math.max(0, ...archive.map((r) => score(claim, r.claim)));
  const same = pairs.map(([a, b]) => score(b.claim, a.claim));
  const different = singles.map((s) => closest(s.claim));

  const rated = (v: string) => v.startsWith("rated_");
  let found = 0;
  let wrong = 0;
  for (const [a, b] of pairs) {
    const report = await runNewsCheck({ text: b.claim }, {}, { fetch: offline, store, embed });
    if (report.factChecks.some((f) => f.url === a.url && f.relevance >= 0.5)) found++;
  }
  for (const s of singles) {
    const report = await runNewsCheck({ text: s.claim }, {}, { fetch: offline, store, embed });
    if (rated(report.verdict)) wrong++;
  }

  const table = [];
  for (let t = 0.9; t <= 1.051; t += 0.01) {
    table.push({ cutoff: Number(t.toFixed(2)), sameFound: same.filter((x) => x >= t).length / same.length, differentMatched: different.filter((x) => x >= t).length / different.length });
  }
  // Lowest cut-off that keeps wrong matches at or under 2%.
  const best = table.find((r) => r.differentMatched <= 0.02);
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const md = [
    "## News check claim matching",
    "",
    `${pairs.length} claims checked by two fact-checkers in different words, ${singles.length} claims with no match in an archive of ${archive.length}.`,
    "",
    "| Pasted into News check | Result |",
    "| --- | --- |",
    `| Same claim, reworded: found the other fact-check | ${pct(found / pairs.length)} |`,
    `| Different claim: wrongly given a fact-check verdict | ${pct(wrong / singles.length)} |`,
    "",
    "| Match-score cut-off | Same claim found | Different claim matched |",
    "| --- | --- | --- |",
    ...table.map((r) => `| ${r.cutoff} | ${pct(r.sameFound)} | ${pct(r.differentMatched)} |`),
    "",
    best ? `Lowest cut-off with at most 2% wrong matches: **${best.cutoff}** (now ${SEMANTIC_MATCH}). Some "different" claims are really the same claim checked twice, so the true wrong-match rate is lower.` : "No cut-off keeps wrong matches under 2%.",
    "",
  ].join("\n");
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  writeFileSync("eval-results/news-match.json", JSON.stringify({ found: found / pairs.length, wrong: wrong / singles.length, table, examples: pairs.slice(0, 20).map(([a, b], i) => ({ a: a.claim, b: b.claim, similarity: same[i] })) }, null, 2));
}

if (process.argv[1]?.endsWith("news-match-eval.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
