/**
 * Why Website check wrongly flags popular real sites: scans them the way the daily agent does, then shows
 * which checks are to blame. The other tests use Indian sites, so this covers the rest of the world.
 *
 *   npx tsx scripts/eval/real-sites.ts [--count 3000] [--explain 150] [--pages pages.jsonl]
 *
 * --pages keeps the title and visible text of each page, to try the page wording model on.
 * Google's lists and the database are left out. Nothing is saved anywhere else.
 */
import { appendFileSync, writeFileSync } from "node:fs";
import { domainAgeSignal } from "../../supabase/functions/_shared/scan/checks/domain.ts";
import { visibleText } from "../../supabase/functions/_shared/scan/checks/page.ts";
import { pageUnseen, runScan, score, softenForEstablishedDomain } from "../../supabase/functions/_shared/scan/index.ts";
import { rdapUrls } from "../../supabase/functions/_shared/scan/rdap-servers.ts";
import type { FetchLike, Signal } from "../../supabase/functions/_shared/scan/types.ts";
import { realLinks, sharedFetch } from "../agent/collect.ts";
import { politeRegistry } from "../agent/india/scan.ts";
import { arg } from "../lib/env-store.ts";
import { TOP_SITES, topSites } from "../lib/top-sites.ts";
import { BETTING, heldOut } from "../train/page/real-pages.ts";

const COUNT = Number(arg("count", "3000"));
const EXPLAIN = Number(arg("explain", "150"));
const PAGES = arg("pages", "");

interface Seen { host: string; hosted: boolean; domain: string | null; signals: Signal[]; ageMissing: boolean; title: string; text: string }

const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)}% (${n} of ${d})` : "n/a");
const flagged = (signals: Signal[]) => ["dangerous", "suspicious"].includes(score(signals).verdict);
const without = (s: Seen, id: string) => s.signals.filter((x) => x.id !== id);

async function main() {
  const list = topSites(new Uint8Array(await (await fetch(TOP_SITES)).arrayBuffer()));
  // Only sites the page wording model never trained on.
  const links = realLinks(list.filter((site) => heldOut(new URL(site).hostname.replace(/^www\./, ""))), COUNT);
  const shared = sharedFetch();
  const seen: Seen[] = [];
  let next = 0;
  let betting = 0;
  await Promise.all(Array.from({ length: 48 }, async () => {
    while (next < links.length) {
      const link = links[next++];
      let html = "";
      const watch: FetchLike = async (url, init) => {
        const response = await shared(url, init);
        if (html || !response.ok || !/text\/html/i.test(response.headers.get("content-type") ?? "")) return response;
        html = (await response.text()).slice(0, 1_500_000);
        return new Response(html, { status: response.status, headers: response.headers });
      };
      const report = await runScan(link.url, {}, { fetch: watch, model: null }).catch(() => null);
      if (!report || pageUnseen(report.signals)) continue;
      const title = visibleText(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
      if (BETTING.test(`${title} ${visibleText(html).slice(0, 1500)}`)) { betting++; continue; }
      seen.push({
        host: link.host,
        hosted: link.target.platform !== null,
        domain: link.target.registrableDomain,
        signals: report.signals,
        ageMissing: !link.target.platform && report.signals.some((s) => s.id === "domain-age" && s.status === "error"),
        title,
        text: visibleText(html).slice(0, 6000),
      });
    }
  }));

  const wrong = seen.filter((s) => flagged(s.signals));
  // The registries refuse most of a bulk scan's questions. A visitor's single check usually gets the age, so ask again, slowly.
  const registry = politeRegistry(fetch, 500);
  const patient = new Map<Seen, Signal[]>();
  await Promise.all(wrong.filter((s) => s.ageMissing && s.domain).map(async (s) => {
    const age = await domainAgeSignal((url, init) => registry(rdapUrls(s.domain!).includes(url) ? url : rdapUrls(s.domain!)[0], init), s.domain!, new Date()).catch(() => null);
    if (!age) return;
    const signals = [...without(s, "domain-age").map((x) => ({ ...x })), age];
    softenForEstablishedDomain(signals, false, new Date());
    patient.set(s, signals);
  }));
  const settled = (s: Seen) => patient.get(s) ?? s.signals;
  const still = wrong.filter((s) => flagged(settled(s)));

  const groups: Array<[string, (s: Seen) => boolean]> = [["All", () => true], ["Own domain", (s) => !s.hosted], ["Free hosting", (s) => s.hosted]];
  const out = [
    `## Real sites wrongly flagged: ${seen.length} read of ${links.length}, ${betting} betting sites left out`,
    "",
    "| Sites | As the daily agent counts | With the domain's age asked again | Without page wording |",
    "| --- | --- | --- | --- |",
    ...groups.map(([name, of]) => `| ${name} | ${pct(wrong.filter(of).length, seen.filter(of).length)} | ${pct(still.filter(of).length, seen.filter(of).length)} | ${pct(still.filter(of).filter((s) => flagged(settled(s).filter((x) => x.id !== "page-wording"))).length, seen.filter(of).length)} |`),
    "",
    `Domain age unknown for ${pct(seen.filter((s) => s.ageMissing).length, seen.filter((s) => !s.hosted).length)} of own-domain sites, answered later for ${patient.size}.`,
    "",
    "| Check | Seen in wrong flags | Wrong flags gone without it | Seen on all real sites |",
    "| --- | --- | --- | --- |",
  ];
  const ids = [...new Set(still.flatMap((s) => settled(s).filter((x) => x.weight).map((x) => x.id)))];
  const rows = ids.map((id) => [id, still.filter((s) => settled(s).some((x) => x.id === id && x.weight)).length, still.filter((s) => !flagged(settled(s).filter((x) => x.id !== id))).length, seen.filter((s) => s.signals.some((x) => x.id === id && x.weight)).length] as const);
  for (const [id, a, b, c] of rows.sort((x, y) => y[2] - x[2])) out.push(`| ${id} | ${a} | ${b} | ${c} |`);
  for (const s of wrong.slice(0, EXPLAIN)) {
    const why = settled(s).filter((x) => x.weight).map((x) => `${x.id}:${x.weight}${x.status[0]}`).join(" ");
    console.log(still.includes(s) ? "FLAGGED" : "AGE-ONLY", s.host, s.ageMissing && !patient.has(s) ? "(age unknown)" : "", `[${why}]`, s.signals.filter((x) => ["cloaking", "https", "phishing-kit"].includes(x.id) && x.weight).map((x) => x.summary.slice(0, 200)).join(" / "), `${s.title.slice(0, 70)} | ${s.text.slice(0, 90)}`);
  }
  const md = out.join("\n");
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${md}\n`);
  if (PAGES) writeFileSync(PAGES, seen.filter((s) => s.text).map((s) => JSON.stringify({ host: s.host, hosted: s.hosted, title: s.title, text: Buffer.from(s.text).toString(), weights: s.signals.filter((x) => x.weight).map((x) => [x.id, x.weight, x.status]) })).join("\n"));
  process.exit(0);
}

if (process.argv[1]?.endsWith("real-sites.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
