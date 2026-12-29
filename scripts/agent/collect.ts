/**
 * Daily agent (scan part): collects fresh scam links and real sites, scans them, and saves what it learns.
 * Run once a day by .github/workflows/daily-agent.yml; Training burst runs it on 20 runners.
 *
 *   npx tsx scripts/agent/collect.ts [--scams 800] [--real 200] [--since 2026-12-22] [--goal 20000] [--dry-run]
 *     [--shard 3/20] [--concurrency 12] [--skip-known false]
 *
 * --shard i/n takes only the addresses whose hash falls in slice i of n, so n runners can work in
 * parallel without scanning the same site twice. A dry run saves everything to eval-results/ so
 * scripts/agent/import.ts can load it into the database later.
 *
 * - Every scam address goes into known_scams, which Website check uses to spot it and close copies.
 * - Links whose page still answers also become labelled samples for the scoring model. Dead pages
 *   don't: the model would only learn that "page is down" means "scam".
 */
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { chosenName } from "../../supabase/functions/_shared/scan/checks/known-scams.ts";
import { isOfficial } from "../../supabase/functions/_shared/scan/checks/lookalike.ts";
import { runScan } from "../../supabase/functions/_shared/scan/index.ts";
import type { FetchLike } from "../../supabase/functions/_shared/scan/types.ts";
import { parseTarget, redactUrl, type ParsedTarget } from "../../supabase/functions/_shared/scan/url.ts";
import { memoryStore, type EvalSample, type KnownScam } from "../../supabase/functions/_shared/store.ts";
import { arg, storeFromEnv } from "../lib/env-store.ts";
import { TOP_SITES } from "../lib/top-sites.ts";

const DRY_RUN = process.argv.includes("--dry-run");
const SCAMS = Number(arg("scams", "800"));
const REAL = Number(arg("real", "200"));
const SINCE = arg("since", new Date().toISOString().slice(0, 10));
const GOAL = Number(arg("goal", "20000"));
// The daily agent saves every listed address first, so it rescans known ones instead of skipping them.
const SKIP_KNOWN = arg("skip-known", "true") !== "false";
const CONCURRENCY = Number(arg("concurrency", "12"));
const [SHARD, SHARDS] = arg("shard", "0/1").split("/").map(Number);

/** Same address, same slice, on every runner. */
export function inShard(host: string, shard = SHARD, shards = SHARDS): boolean {
  if (shards <= 1) return true;
  let h = 2166136261;
  for (const c of host) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) % shards === shard;
}
const RAW = "https://raw.githubusercontent.com";
const LISTS = `${RAW}/Phishing-Database/Phishing.Database/master`;

interface Link {
  url: string;
  host: string;
  target: ParsedTarget;
  source: string;
}

function toLink(line: string, source: string): Link | null {
  try {
    const target = parseTarget(line.trim());
    return target.isIp ? null : { url: line.trim(), host: target.hostname.replace(/^www\./, ""), target, source };
  } catch {
    return null;
  }
}

const shuffle = <T,>(items: T[]) => items.map((v) => [Math.random(), v] as const).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

async function download(url: string): Promise<Uint8Array> {
  const response = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

/** Lines of a list, or none (with a note) when the source is down: one bad source shouldn't stop a run. */
async function lines(url: string, notes: string[]): Promise<string[]> {
  try {
    const bytes = await download(url);
    return new TextDecoder().decode(url.endsWith(".gz") ? gunzipSync(bytes) : bytes).split(/\r?\n/).filter(Boolean);
  } catch (error) {
    notes.push(`${url.split("/").pop()} unavailable (${(error as Error).message})`);
    return [];
  }
}

/** Newest sources first; the big list fills whatever room is left. */
async function scamLinks(realHosts: Set<string>, known: (hosts: string[]) => Promise<Set<string>>, notes: string[]): Promise<Link[]> {
  const sources: Array<[string, string]> = [
    ["OpenPhish", "https://openphish.com/feed.txt"],
    ["Phishing.Database (new)", `${LISTS}/phishing-links-NEW-today/phishing-links-NEW-today1.txt`],
    ["Phishing.Database (new)", `${LISTS}/phishing-domains-NEW-today/phishing-domains-NEW-today1.txt`],
    ["Phishing.Database", `${LISTS}/phishing-links-ACTIVE/phishing-links-ACTIVE1.txt`],
  ];
  const chosen = new Map<string, Link>();
  for (const [name, url] of sources) {
    const links = shuffle(await lines(url, notes)).map((l) => toLink(l, name));
    // Skip real brands' own sites and popular sites: lists sometimes include a hacked page on one.
    const usable = links.filter((l): l is Link => l !== null && inShard(l.host) && !realHosts.has(l.host) && !(isOfficial(l.target.registrableDomain) && !l.target.platform));
    for (let i = 0; i < usable.length && chosen.size < SCAMS; i += 500) {
      const batch = usable.slice(i, i + 500);
      const seen = await known(batch.map((l) => l.host));
      for (const link of batch) if (chosen.size < SCAMS && !seen.has(link.host) && !chosen.has(link.host)) chosen.set(link.host, link);
    }
  }
  return [...chosen.values()];
}

/** Online gambling is popular enough for Chrome's list, but illegal in India and often a scam, so it isn't a "real site" to be fair to. */
export const gamblingName = (host: string) => /togel|toto\d|slot|gacor|judi|casino|kasino|jackpot|rummy|satta|matka|poker|mahjong|1xbet|bet\d|\dbet|[a-z]4d\b/i.test(host);

/** Popular real sites, a quarter of them on free hosting, where false alarms are most likely. */
export function realLinks(hosts: string[], count = REAL): Link[] {
  const own: Link[] = [];
  const hosted: Link[] = [];
  const wantHosted = Math.round(count / 4);
  for (const host of shuffle(hosts)) {
    if (own.length >= count - wantHosted && hosted.length >= wantHosted) break;
    const link = toLink(host, "agent: Chrome top sites");
    if (!link || gamblingName(link.host) || !inShard(link.host)) continue;
    const list = link.target.platform ? hosted : own;
    if (list.length < (link.target.platform ? wantHosted : count - wantHosted)) list.push(link);
  }
  return [...own, ...hosted];
}

/** Many links share a domain, so ask each registry only once. crt.sh is too slow to use in bulk. */
export function sharedFetch(): FetchLike {
  const answers = new Map<string, Promise<{ status: number; body: string }>>();
  return async (url, init) => {
    if (url.startsWith("https://crt.sh/")) throw new TypeError("not used in bulk scans");
    if (!/rdap/.test(new URL(url).hostname)) return fetch(url, init);
    if (!answers.has(url)) answers.set(url, fetch(url, { headers: init?.headers, signal: AbortSignal.timeout(6000) }).then(async (r) => ({ status: r.status, body: await r.text() })));
    const { status, body } = await answers.get(url)!;
    return new Response(body, { status });
  };
}

async function main() {
  const live = storeFromEnv();
  if (!live && !DRY_RUN) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or use --dry-run.");
  const store = DRY_RUN || !live ? memoryStore().store : live;
  const notes: string[] = [];

  // Scanned as Chrome lists them: many sites have no valid certificate for the address without its "www.".
  const listed = (await lines(TOP_SITES, notes)).slice(1).map((l) => l.split(",")[0]);
  const chrome = listed.map((site) => site.replace(/^https?:\/\/(www\.)?/, ""));
  if (!chrome.length) throw new Error("No list of real sites, so scam links can't be cross-checked. Try again later.");
  const scams = await scamLinks(new Set(chrome), (hosts) => (SKIP_KNOWN ? store.knownScamHosts(hosts) : Promise.resolve(new Set<string>())), notes);
  const real = realLinks(listed);
  console.log(`Scanning ${scams.length} scam links and ${real.length} real sites`);

  const fetchFn = sharedFetch();
  const tally = { reached: 0, caught: 0, real: 0, falseAlarms: 0 };
  let scamRows: KnownScam[] = [];
  const allScams: KnownScam[] = [];
  let samples: EvalSample[] = [];
  const save = async () => {
    const [rows, evals] = [scamRows, samples];
    scamRows = [];
    samples = [];
    await Promise.all([store.saveKnownScams(rows), store.addEvalSamples(evals)]);
  };

  const queue = shuffle([...scams.map((link) => ({ link, scam: true })), ...real.map((link) => ({ link, scam: false }))]);
  const all: EvalSample[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < queue.length) {
        const { link, scam } = queue[next++];
        // No database here: the scan must not "recognise" the links it's being tested on.
        const report = await runScan(link.url, {}, { fetch: fetchFn, model: null }).catch(() => null);
        const reached = Boolean(report && !report.signals.some((s) => s.id === "page" && s.status === "error"));
        if (scam) {
          const row = { host: link.host, name: chosenName(link.target), source: link.source, reached };
          scamRows.push(row);
          allScams.push(row);
        }
        if (report && reached) {
          const flagged = report.verdict === "dangerous" || report.verdict === "suspicious";
          if (scam) {
            tally.reached++;
            if (flagged) tally.caught++;
          } else {
            tally.real++;
            if (flagged) tally.falseAlarms++;
          }
          const signals = Object.fromEntries(report.signals.filter((s) => s.id !== "certificate-history").map((s) => [s.id, s.status]));
          const sample: EvalSample = { input: redactUrl(link.url.includes("://") ? link.url : `https://${link.url}`), label: scam ? "phishing" : "benign", source: scam ? `agent: ${link.source}` : link.source, verdict: report.verdict, risk_score: report.riskScore, signals };
          samples.push(sample);
          all.push(sample);
        }
        if (scamRows.length + samples.length >= 200) await save();
      }
    }),
  );
  await save();

  mkdirSync("eval-results", { recursive: true });
  writeFileSync("eval-results/agent-samples.json", JSON.stringify({ results: all.map((s) => ({ ...s, riskScore: s.risk_score })) }));
  writeFileSync("eval-results/agent-scams.txt", scams.map((l) => l.host).join("\n"));
  writeFileSync("eval-results/agent-known-scams.json", JSON.stringify(allScams));
  const progress = await store.trainingProgress(SINCE);
  const total = progress.scams + progress.real;
  const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : "n/a");
  const md = [
    `## Training agent${DRY_RUN ? " (dry run, nothing saved)" : ""}`,
    "",
    `**${total.toLocaleString("en-US")} of ${GOAL.toLocaleString("en-US")} links** handled since ${SINCE} (${progress.scams.toLocaleString("en-US")} scams, ${progress.real.toLocaleString("en-US")} real sites).`,
    "",
    "| This run | |",
    "| --- | --- |",
    `| New scam addresses | ${scams.length} |`,
    `| Scam pages still online | ${tally.reached} |`,
    `| Of those, flagged by Trustek | ${pct(tally.caught, tally.reached)} |`,
    `| Real sites wrongly flagged | ${pct(tally.falseAlarms, tally.real)} (${tally.falseAlarms} of ${tally.real}) |`,
    ...(notes.length ? ["", `Sources skipped: ${notes.join("; ")}.`] : []),
    "",
  ].join("\n");
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
}

if (process.argv[1]?.endsWith("collect.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
