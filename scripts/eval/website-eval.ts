/**
 * Nightly accuracy test for Website check.
 *
 *   npx tsx scripts/eval/website-eval.ts [--phish 40] [--benign 60] [--record fixtures/new]
 *
 * Phishing cases come from public feeds (OpenPhish free feed, and URLhaus when URLHAUS_AUTH_KEY is set).
 * Real sites come from scripts/eval/benign-sites.txt plus a sample of the Tranco top-sites list.
 * Writes eval-results/website.json and a Markdown summary, and exits non-zero if the
 * false-alarm rate goes over --max-false-alarms (default 5%).
 */
import { mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { runScan, score } from "../../supabase/functions/_shared/scan/index.ts";
import { storeFromEnv } from "../lib/env-store.ts";
import { recordingFetch, type Fixture } from "../../supabase/functions/_shared/scan/recording.ts";
import type { ScanReport } from "../../supabase/functions/_shared/scan/types.ts";

const args = process.argv.slice(2);
const arg = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const PHISH = Number(arg("phish", "40"));
const BENIGN = Number(arg("benign", "60"));
const RECORD_DIR = arg("record", "");
const MAX_FALSE_ALARMS = Number(arg("max-false-alarms", "0.05"));
const CONCURRENCY = 6;
const OUT_DIR = "eval-results";
// The live blocklist is left out on purpose: phishing feeds and our blocklist overlap, which would flatter the results.
const STORE = undefined;

const env = {
  WEB_RISK_API_KEY: process.env.WEB_RISK_API_KEY,
  SAFE_BROWSING_API_KEY: process.env.SAFE_BROWSING_API_KEY,
  URLHAUS_AUTH_KEY: process.env.URLHAUS_AUTH_KEY,
};

const shuffle = <T,>(items: T[]) => items.map((v) => [Math.random(), v] as const).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

async function text(url: string, headers: Record<string, string> = {}): Promise<string> {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.text();
}

async function phishingCases(): Promise<Array<{ input: string; source: string }>> {
  const cases: Array<{ input: string; source: string }> = [];
  try {
    const feed = await text("https://openphish.com/feed.txt");
    cases.push(...feed.split("\n").map((l) => l.trim()).filter((l) => l.startsWith("http")).map((input) => ({ input, source: "OpenPhish" })));
  } catch (error) {
    console.warn("OpenPhish feed unavailable:", (error as Error).message);
  }
  if (env.URLHAUS_AUTH_KEY) {
    try {
      const csv = await text(`https://urlhaus-api.abuse.ch/v1/urls/recent/limit/200/`, { "Auth-Key": env.URLHAUS_AUTH_KEY });
      const body = JSON.parse(csv) as { urls?: Array<{ url: string; url_status: string }> };
      cases.push(...(body.urls ?? []).filter((u) => u.url_status === "online").map((u) => ({ input: u.url, source: "URLhaus" })));
    } catch (error) {
      console.warn("URLhaus feed unavailable:", (error as Error).message);
    }
  }
  // One case per domain, so a single big campaign doesn't dominate the sample.
  const seen = new Set<string>();
  return shuffle(cases).filter((c) => {
    const host = new URL(c.input).hostname;
    if (seen.has(host)) return false;
    seen.add(host);
    return true;
  }).slice(0, PHISH);
}

async function benignCases(): Promise<Array<{ input: string; source: string }>> {
  const curated = readFileSync("scripts/eval/benign-sites.txt", "utf8")
    .split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"))
    .map((input) => ({ input, source: "curated list" }));
  let tranco: Array<{ input: string; source: string }> = [];
  try {
    const meta = JSON.parse(await text("https://tranco-list.eu/api/lists/date/latest")) as { download: string };
    // The full list is large; take ranks 1,000-20,000 where well-known but non-giant sites live.
    const csv = await text(meta.download.replace(/\/download\/(\w+)\/.*$/, "/download/$1/20000"));
    tranco = shuffle(csv.split("\n").slice(1000).map((l) => l.split(",")[1]?.trim()).filter(Boolean))
      .slice(0, Math.max(0, BENIGN - Math.min(curated.length, BENIGN / 2)))
      .map((input) => ({ input, source: "Tranco top sites" }));
  } catch (error) {
    console.warn("Tranco list unavailable:", (error as Error).message);
  }
  return [...shuffle(curated).slice(0, BENIGN - tranco.length), ...tranco];
}

interface Result {
  input: string;
  label: "phishing" | "benign";
  source: string;
  verdict: ScanReport["verdict"] | "error";
  /** Verdict from address, domain, connection and page checks only (blocklists removed). */
  heuristicVerdict: ScanReport["verdict"] | "error";
  riskScore: number;
  flags: string[];
  /** Every signal's status, used as training data for the scoring model. */
  signals: Record<string, string>;
  error?: string;
  ms: number;
}

async function evaluate(input: string, label: Result["label"], source: string): Promise<Result> {
  const started = Date.now();
  const recorder = recordingFetch(fetch);
  try {
    const report = await runScan(input, env, { fetch: recorder.fetch, store: STORE, model: null });
    const heuristic = score(report.signals.filter((s) => s.category !== "reputation"));
    if (RECORD_DIR) {
      const fixture: Fixture = { input, label, source, recordedAt: report.checkedAt, verdictAtRecording: report.verdict, responses: recorder.responses };
      const name = `${label}-${report.hostname.replace(/[^a-z0-9.-]/gi, "_")}.json`;
      writeFileSync(join(RECORD_DIR, name), JSON.stringify(fixture));
    }
    return {
      input, label, source,
      verdict: report.verdict,
      heuristicVerdict: heuristic.verdict,
      riskScore: report.riskScore,
      flags: report.signals.filter((s) => s.status === "danger" || s.status === "warning").map((s) => s.id),
      signals: Object.fromEntries(report.signals.map((s) => [s.id, s.status])),
      ms: Date.now() - started,
    };
  } catch (error) {
    return { input, label, source, verdict: "error", heuristicVerdict: "error", riskScore: 0, flags: [], signals: {}, error: (error as Error).message, ms: Date.now() - started };
  }
}

async function pool<T, R>(items: T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < items.length) {
      const item = items[next++];
      results.push(await run(item));
      process.stdout.write(".");
    }
  }));
  process.stdout.write("\n");
  return results;
}

const pct = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(1)}%` : "n/a");
const flagged = (v: Result["verdict"]) => v === "dangerous" || v === "suspicious";

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  if (RECORD_DIR) mkdirSync(RECORD_DIR, { recursive: true });
  const [phish, benign] = await Promise.all([phishingCases(), benignCases()]);
  console.log(`Scanning ${phish.length} phishing and ${benign.length} real sites…`);
  const results = await pool(
    [...phish.map((c) => ({ ...c, label: "phishing" as const })), ...benign.map((c) => ({ ...c, label: "benign" as const }))],
    (c) => evaluate(c.input, c.label, c.source),
  );

  const P = results.filter((r) => r.label === "phishing" && r.verdict !== "error");
  const B = results.filter((r) => r.label === "benign" && r.verdict !== "error");
  const errors = results.filter((r) => r.verdict === "error");
  const incomplete = results.filter((r) => r.verdict === "incomplete");
  const caught = P.filter((r) => flagged(r.verdict)).length;
  const caughtHeuristic = P.filter((r) => flagged(r.heuristicVerdict)).length;
  const falseAlarms = B.filter((r) => flagged(r.verdict));
  const falseAlarmRate = B.length ? falseAlarms.length / B.length : 0;
  const median = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

  const signalCounts = (rs: Result[]) => rs.flatMap((r) => r.flags).reduce<Record<string, number>>((m, f) => ((m[f] = (m[f] ?? 0) + 1), m), {});

  const summary = {
    date: new Date().toISOString(),
    keys: { webRiskOrSafeBrowsing: Boolean(env.WEB_RISK_API_KEY || env.SAFE_BROWSING_API_KEY), urlhaus: Boolean(env.URLHAUS_AUTH_KEY) },
    phishing: { scanned: P.length, caught, detectionRate: P.length ? caught / P.length : 0, caughtWithoutBlocklists: caughtHeuristic },
    benign: { scanned: B.length, falseAlarms: falseAlarms.length, falseAlarmRate },
    couldNotFinish: { errors: errors.length, incomplete: incomplete.length },
    medianSeconds: median(results.map((r) => r.ms)) / 1000,
    signalsOnPhishing: signalCounts(P),
    signalsOnBenign: signalCounts(B),
    falseAlarmCases: falseAlarms.map((r) => ({ input: r.input, verdict: r.verdict, flags: r.flags })),
    missedPhishing: P.filter((r) => !flagged(r.verdict)).map((r) => ({ input: r.input, source: r.source, verdict: r.verdict, flags: r.flags })),
    results,
  };
  writeFileSync(join(OUT_DIR, "website.json"), JSON.stringify(summary, null, 2));

  // Keep labelled results as training data for the scoring model (scripts/train).
  const db = storeFromEnv();
  if (db) {
    await db
      .addEvalSamples([...P, ...B].map((r) => ({ input: r.input, label: r.label, source: r.source, verdict: r.verdict, risk_score: r.riskScore, signals: r.signals })))
      .then(() => console.log(`Saved ${P.length + B.length} labelled results for training.`))
      .catch((error) => console.warn("Couldn't save training data:", (error as Error).message));
  }

  const md = [
    `## Website check accuracy (${summary.date.slice(0, 10)})`,
    "",
    "| Measure | Result |",
    "| --- | --- |",
    `| Phishing caught | **${pct(caught, P.length)}** (${caught}/${P.length}) |`,
    `| Phishing caught without blocklists | ${pct(caughtHeuristic, P.length)} (${caughtHeuristic}/${P.length}) |`,
    `| Real sites wrongly flagged | **${pct(falseAlarms.length, B.length)}** (${falseAlarms.length}/${B.length}) |`,
    `| Couldn't finish | ${errors.length} errors, ${incomplete.length} incomplete |`,
    `| Median time per check | ${summary.medianSeconds.toFixed(1)} s |`,
    `| Blocklist keys set | Google: ${summary.keys.webRiskOrSafeBrowsing ? "yes" : "no"}, URLhaus: ${summary.keys.urlhaus ? "yes" : "no"} |`,
    "",
    falseAlarms.length ? `**Wrongly flagged:** ${falseAlarms.map((r) => `\`${r.input}\` (${r.flags.join(", ")})`).join("; ")}` : "No real sites were flagged.",
    "",
  ].join("\n");
  writeFileSync(join(OUT_DIR, "website.md"), md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  console.log(md);

  if (falseAlarmRate > MAX_FALSE_ALARMS) {
    console.error(`False-alarm rate ${pct(falseAlarms.length, B.length)} is above the ${MAX_FALSE_ALARMS * 100}% limit.`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
