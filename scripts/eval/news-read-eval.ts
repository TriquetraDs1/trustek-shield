/**
 * What News check's full read does with today's real stories: npx tsx scripts/eval/news-read-eval.ts [--count 40]
 *
 * Takes stories from Indian outlets' public feeds and prints what the comparison with other outlets found, so a
 * person can read through it. Needs Trustek's database (read only) to know who else has the story.
 */
import { appendFileSync } from "node:fs";
import { runNewsCheck } from "../../supabase/functions/_shared/news/index.ts";
import { arg, storeFromEnv } from "../lib/env-store.ts";

const COUNT = Number(arg("count", "40"));
const FEEDS = [
  "https://www.thehindu.com/news/national/feeder/default.rss",
  "https://feeds.feedburner.com/ndtvnews-india-news",
  "https://indianexpress.com/section/india/feed/",
  "https://timesofindia.indiatimes.com/rssfeeds/-2128936835.cms",
  "https://www.hindustantimes.com/feeds/rss/india-news/rssfeed.xml",
];

async function main() {
  const store = storeFromEnv();
  const lists = await Promise.all(FEEDS.map(async (feed) => {
    const xml = await (await fetch(feed, { signal: AbortSignal.timeout(15_000) }).catch(() => null))?.text() ?? "";
    return [...xml.matchAll(/<item>[\s\S]*?<link>\s*(?:<!\[CDATA\[)?\s*(https?:[^<\]\s]+)/g)].map((m) => m[1]).slice(0, Math.ceil(COUNT / FEEDS.length));
  }));
  const links = lists.flat();
  const out: string[] = [`## News check on ${links.length} stories from today`, ""];
  const totals = { opened: 0, compared: 0, read: 0, unopened: 0, offTopic: 0, claims: 0, backed: 0, differ: 0, headline: 0, quotes: 0, found: 0 };
  let next = 0;
  await Promise.all(Array.from({ length: 5 }, async () => {
    while (next < links.length) {
      const url = links[next++];
      const report = await runNewsCheck({ url }, {}, { fetch, store, deep: true }).catch(() => null);
      if (!report?.reading) continue;
      const r = report.reading;
      totals.opened++;
      if (r.articles.length) totals.compared++;
      totals.read += r.articles.length;
      totals.unopened += r.unopened;
      totals.offTopic += r.offTopic;
      if (r.articles.length) totals.claims += r.claims.length;
      totals.backed += r.claims.filter((c) => c.agree.length).length;
      totals.differ += r.claims.filter((c) => c.differ.length).length;
      if (report.signals.some((s) => s.id === "headline-body")) totals.headline++;
      totals.quotes += r.quotes.length;
      totals.found += r.quotes.filter((q) => q.foundIn.length).length;
      out.push(`### ${report.title} (${(report.durationMs / 1000).toFixed(1)} s, ${report.verdict}, ${r.unopened} unopened, ${r.offTopic} off topic)`, ...(report.coverage?.articles ?? []).map((a) => `- listed ${a.domain}: ${a.title}`), ...r.articles.map((a) => `- read ${a.outlet}: ${a.title}${a.copied ? " [same text]" : ""}`), ...r.claims.flatMap((c) => [...(c.agree.length ? [`- AGREE ${c.agree.join(", ")}: ${c.claim}`] : []), ...c.differ.map((d) => `- DIFFER ${d.outlet}: ${c.claim} => ${d.says ?? `${d.here} / ${d.there}`}`)]), "");
    }
  }));
  out.push("```", JSON.stringify(totals, null, 1), "```");
  console.log(out.join("\n"));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${out.slice(-3).join("\n")}\n`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
