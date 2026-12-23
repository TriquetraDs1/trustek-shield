/**
 * How much the whole Website check catches, and what it wrongly flags, with every part switched on.
 *
 *   npx tsx scripts/eval/whole-check.ts [--phish 300] [--real sites.json] [--real-count 1500] [--explain 60]
 *
 * Scam links: today's OpenPhish feed and Phishing.Database's newest links, one per site, half each.
 * Pages already gone are counted apart: nothing on them can harm a visitor, and nothing can be read.
 * Real sites: a saved Indian sites scan (scripts/agent/india), whose own results show what changed.
 * Google's lists are asked only for the scam links, because the live site shares the daily limit.
 * Known scam addresses are looked up but never added to the database. Nothing is saved.
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { domainAgeSignal } from "../../supabase/functions/_shared/scan/checks/domain.ts";
import { visibleText } from "../../supabase/functions/_shared/scan/checks/page.ts";
import { rdapUrls } from "../../supabase/functions/_shared/scan/rdap-servers.ts";
import { runScan, score, softenForEstablishedDomain, softenForVerifiedOwner } from "../../supabase/functions/_shared/scan/index.ts";
import { MODEL } from "../../supabase/functions/_shared/scan/model-weights.ts";
import { features, predict } from "../../supabase/functions/_shared/scan/model.ts";
import type { FetchLike, Signal } from "../../supabase/functions/_shared/scan/types.ts";
import { parseTarget } from "../../supabase/functions/_shared/scan/url.ts";
import type { SiteScan } from "../../supabase/functions/_shared/store.ts";
import { politeRegistry } from "../agent/india/scan.ts";
import { heldOut } from "../train/page/real-pages.ts";
import { arg, storeFromEnv } from "../lib/env-store.ts";

const PHISH = Number(arg("phish", "300"));
const REAL = arg("real", "");
const REAL_COUNT = Number(arg("real-count", "1500"));
const EXPLAIN = Number(arg("explain", "60"));
const env = { WEB_RISK_API_KEY: process.env.WEB_RISK_API_KEY, SAFE_BROWSING_API_KEY: process.env.SAFE_BROWSING_API_KEY };
const LISTS = "https://raw.githubusercontent.com/Phishing-Database/Phishing.Database/master";

const shuffle = <T,>(items: T[]) => items.map((v) => [Math.random(), v] as const).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)}% (${n} of ${d})` : "n/a");
const bad = (verdict: string) => verdict === "dangerous" || verdict === "suspicious";

interface Seen { url: string; kind: string; signals: Signal[]; gone: boolean; text: string; before?: SiteScan }

async function pool<T>(items: T[], size: number, run: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) await run(items[next++]).catch(() => undefined);
  }));
}

/** crt.sh can't take this many questions. Remembers the page's text to explain mistakes. */
function watching(): { fetch: FetchLike; page: { text: string } } {
  const page = { text: "" };
  return {
    page,
    fetch: async (url, init) => {
      if (/^https:\/\/(crt\.sh|api\.certspotter\.com)\//.test(url)) throw new TypeError("not used in bulk scans");
      const response = await fetch(url, init);
      if (page.text || !/html/i.test(response.headers.get("content-type") ?? "") || !response.ok) return response;
      const body = (await response.text()).slice(0, 1_500_000);
      page.text = `${body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ""} | ${visibleText(body)}`.replace(/\s+/g, " ");
      return new Response(body, { status: response.status, headers: response.headers });
    },
  };
}

async function see(url: string, kind: string, google: boolean, registry: FetchLike, before?: SiteScan): Promise<Seen | null> {
  const { fetch, page } = watching();
  const report = await runScan(url, google ? env : {}, { model: null, fetch: async (u, init) => (/rdap|pubapi\.registry/.test(new URL(u).hostname) ? registry(u, init) : fetch(u, init)) });
  const failed = report.signals.some((s) => s.id === "page" && s.status === "error");
  return { url, kind, signals: report.signals, gone: failed || report.signals.some((s) => s.id === "http-status"), text: page.text, before };
}

/** The verdict with some checks left out, and with or without the trained scoring model. */
function verdict(s: Seen, leaveOut: string[], model: boolean): string {
  const signals = s.signals.filter((x) => !leaveOut.includes(x.id));
  const result = score(signals);
  if (model && MODEL && result.verdict === "no_red_flags" && predict(MODEL, features(signals, result.riskScore)) >= MODEL.threshold) return "suspicious";
  return result.verdict;
}

const SETUPS: Array<[string, string[], boolean]> = [
  ["Rules, without page wording or Google", ["page-wording", "google-threats"], false],
  ["+ page wording", ["google-threats"], false],
  ["+ page wording + scoring model", ["google-threats"], true],
  ["+ page wording + Google", [], false],
  ["Everything", [], true],
];

async function main() {
  const out: string[] = ["## Whole Website check", "", `Scoring model switched on for visitors (USE_MODEL): **${process.env.USE_MODEL === "1" ? "yes" : "no"}**`, ""];
  const lines = async (url: string) => (await fetch(url, { signal: AbortSignal.timeout(90_000) })).text().then((t) => t.split(/\r?\n/).filter((l) => l.startsWith("http")), () => [] as string[]);
  const feeds: Array<[string, string]> = [["OpenPhish", "https://openphish.com/feed.txt"], ["Phishing.Database", `${LISTS}/phishing-links-NEW-today/phishing-links-NEW-today1.txt`]];
  const scams: Array<{ url: string; kind: string }> = [];
  const hosts = new Set<string>();
  for (const [kind, url] of feeds) {
    let taken = 0;
    for (const link of shuffle(await lines(url).catch(() => []))) {
      if (taken >= PHISH / 2) break;
      try {
        const host = parseTarget(link).hostname;
        if (hosts.has(host)) continue;
        hosts.add(host);
        scams.push({ url: link, kind });
        taken++;
      } catch { /* not a usable address */ }
    }
  }
  const registry = politeRegistry(fetch, 300);
  const seen: Seen[] = [];
  await pool(scams, 12, async (s) => { const r = await see(s.url, s.kind, true, registry); if (r) seen.push(r); });
  const known = await storeFromEnv()?.knownScamHosts([...hosts].map((h) => h.replace(/^www\./, ""))).catch(() => null);

  const live = seen.filter((s) => !s.gone);
  const feedNames = [...new Set(seen.map((s) => s.kind))];
  out.push(`### Scam links: ${seen.length} tried, ${live.length} still online`, "", `| Checks used | All online | ${feedNames.join(" | ")} | Gone already |`, `| --- | --- |${feedNames.map(() => " --- |").join("")} --- |`);
  for (const [name, leaveOut, model] of SETUPS) {
    const caught = (list: Seen[]) => pct(list.filter((s) => bad(verdict(s, leaveOut, model))).length, list.length);
    out.push(`| ${name} | ${caught(live)} | ${feedNames.map((f) => caught(live.filter((s) => s.kind === f))).join(" | ")} | ${caught(seen.filter((s) => s.gone))} |`);
  }
  const google = (list: Seen[]) => pct(list.filter((s) => s.signals.some((x) => x.id === "google-threats" && x.status === "danger")).length, list.length);
  out.push("", `Listed by Google: ${google(live)}. Google answered for ${seen.filter((s) => s.signals.some((x) => x.id === "google-threats" && !["error", "skipped"].includes(x.status))).length}.`);
  if (known) out.push(`Already in Trustek's own list of scam addresses: ${pct([...hosts].filter((h) => known.has(h.replace(/^www\./, ""))).length, hosts.size)}. Not counted above.`);
  const describe = (s: Seen) => `${s.kind} ${s.url.slice(0, 90)} [${s.signals.filter((x) => (x.weight ?? 0) > 0).map((x) => `${x.id}:${x.weight}`).join(" ")}] ${s.text.slice(0, 110)}`;
  for (const s of live.filter((x) => !bad(verdict(x, [], true))).slice(0, EXPLAIN)) console.log("MISSED", describe(s));

  const replay: Seen[] = [];
  if (REAL && existsSync(REAL)) {
    const saved = JSON.parse(readFileSync(REAL, "utf8")) as { rows?: SiteScan[] } | SiteScan[];
    const rows = Array.isArray(saved) ? saved : saved.rows ?? [];
    const real = rows.filter((r) => r.kind !== "scam_list");
    const readable = real.filter((r) => (r.http_status ?? 200) < 400);
    // Sites the page wording model never trained on, plus a separate look at the sites that were flagged last time.
    const sample = shuffle(readable.filter((r) => heldOut(r.host))).slice(0, REAL_COUNT);
    const flagged = shuffle(real.filter((r) => bad(r.verdict))).slice(0, 400);
    const official = readable.filter((r) => /\.(gov|nic|bank)\.in$/.test(r.host) && bad(r.verdict));
    const listed = shuffle(rows.filter((r) => r.kind === "scam_list" && (r.http_status ?? 200) < 400)).slice(0, 250);
    const ages = politeRegistry(fetch, 300);
    const look = async (list: SiteScan[]) => {
      const done: Seen[] = [];
      const seenBefore = new Set<string>();
      await pool(list.filter((r) => !seenBefore.has(r.host) && seenBefore.add(r.host)), 32, async (r) => {
        const offline: FetchLike = async () => { throw new TypeError("asked later"); };
        const s = await see(`https://${r.host}/`, r.kind, false, offline, r);
        if (!s || s.gone) return;
        const target = parseTarget(s.url);
        if (target.registrableDomain && !target.platform && s.signals.some((x) => x.status === "warning" || x.status === "danger")) {
          const domain = target.registrableDomain;
          const age = await ages(rdapUrls(domain)[0]).then(() => domainAgeSignal(ages, domain, new Date())).catch(() => null);
          if (age) s.signals = [...s.signals.filter((x) => x.id !== "domain-age"), age];
          softenForEstablishedDomain(s.signals, false, new Date());
          softenForVerifiedOwner(s.signals, target.hostname);
        }
        done.push(s);
      });
      return done;
    };
    const groups: Array<[string, Seen[]]> = [["Random real Indian sites", await look(sample)], ["Flagged by the last scan", await look(flagged)], ["Government and bank sites flagged by the last scan", await look(official)], ["Indian addresses on a scam list", await look(listed)]];
    replay.push(...groups[0][1]);
    out.push("", "### Indian sites flagged (no Google)", "", `| Sites | Last scan | ${SETUPS.slice(0, 3).map(([n]) => n).join(" | ")} |`, "| --- | --- | --- | --- | --- |");
    for (const [name, list] of groups) out.push(`| ${name} | ${pct(list.filter((s) => bad(s.before!.verdict)).length, list.length)} | ${SETUPS.slice(0, 3).map(([, l, m]) => pct(list.filter((s) => bad(verdict(s, l, m))).length, list.length)).join(" | ")} |`);
    for (const [name, list] of groups.slice(0, 3)) for (const s of shuffle(list.filter((x) => bad(verdict(x, [], false)))).slice(0, EXPLAIN)) console.log("FLAGGED", name.slice(0, 8), describe(s), "::", s.signals.filter((x) => ["cloaking", "phishing-kit", "offsite-form"].includes(x.id)).map((x) => x.summary.slice(0, 230)).join(" / "));
    for (const s of shuffle(groups[3][1].filter((x) => !bad(verdict(x, [], true)))).slice(0, EXPLAIN)) console.log("LISTED", describe(s));
    for (const s of shuffle(groups[0][1].filter((x) => !bad(verdict(x, [], false)) && bad(verdict(x, [], true)))).slice(0, 25)) console.log("MODELONLY", describe(s));
  }
  // Every site's weights without its address, to try other weightings without scanning again.
  const weights = (s: Seen) => s.signals.filter((x) => (x.weight ?? 0) > 0).map((x) => `${x.id}:${x.weight}:${x.status[0]}`).join(" ");
  for (const s of live) console.log("W scam", weights(s));
  for (const s of replay) console.log("W real", weights(s));
  const md = out.join("\n");
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${md}\n`);
  process.exit(0);
}

if (process.argv[1]?.endsWith("whole-check.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
