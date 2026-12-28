/**
 * Scan one part of the plan and save the results to a file. Touches no database.
 *
 *   npx tsx scripts/agent/india/scan.ts <part.json> <results.json> [--concurrency 32] [--minutes 25]
 *
 * Google Web Risk and Safe Browsing are never asked (Web Risk is only free up to 100,000 lookups a
 * month), nor are the certificate logs, which can't take this many questions. Domain age is looked
 * up only where another check found something, at most once a second per registry.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { domainAgeSignal } from "../../../supabase/functions/_shared/scan/checks/domain.ts";
import { rdapUrls } from "../../../supabase/functions/_shared/scan/rdap-servers.ts";
import { runScan, score, softenForEstablishedDomain } from "../../../supabase/functions/_shared/scan/index.ts";
import type { FetchLike } from "../../../supabase/functions/_shared/scan/types.ts";
import { parseTarget } from "../../../supabase/functions/_shared/scan/url.ts";
import type { SiteScan } from "../../../supabase/functions/_shared/store.ts";
import { arg } from "../../lib/env-store.ts";
import { looksIndian, type Candidate } from "./sites.ts";

export type Outcome = { row: SiteScan } | { skipped: "no answer" | "not shown to be Indian" };

const NOT_IN_BULK = /^https:\/\/([^/]*rdap[^/]*|pubapi\.registry\.google|crt\.sh|api\.certspotter\.com)\//;
const MAX_PAGE = 1_500_000;

/** Passes requests on, and remembers the status and HTML of the last page the site itself served. */
function watchPage(fetchFn: FetchLike) {
  const seen = { status: 0, html: "" };
  const fetch: FetchLike = async (url, init) => {
    if (NOT_IN_BULK.test(url)) throw new TypeError("not used in bulk scans");
    const response = await fetchFn(url, init);
    const isPage = !url.startsWith("https://dns.google/") && /html/i.test(response.headers.get("content-type") ?? "");
    if (!isPage || !response.body || (response.status >= 300 && response.status < 400)) return response;
    const body = (await response.text()).slice(0, MAX_PAGE);
    // The phone visit comes second; a page read in full is worth more than a refusal.
    if (!seen.html || seen.status >= 400) Object.assign(seen, { html: body, status: response.status });
    return new Response(body, { status: response.status, headers: response.headers });
  };
  return { fetch, seen };
}

/** One question a second to each registry, one answer per domain, and no more questions after five refusals in a row. */
export function politeRegistry(fetchFn: FetchLike, gapMs = 1000): FetchLike {
  const answers = new Map<string, Promise<{ status: number; body: string }>>();
  const queues = new Map<string, { last: Promise<unknown>; refusals: number }>();
  return async (url, init) => {
    const host = new URL(url).hostname;
    if (host === "rdap.org") throw new TypeError("not used in bulk scans"); // Blocks cloud servers anyway.
    const queue = queues.get(host) ?? { last: Promise.resolve(), refusals: 0 };
    queues.set(host, queue);
    if (!answers.has(url)) {
      const turn = queue.last;
      queue.last = turn.then(() => new Promise((r) => setTimeout(r, gapMs)));
      answers.set(url, turn.then(async () => {
        if (queue.refusals >= 5) throw new Error("registry stopped answering");
        try {
          const r = await fetchFn(url, { headers: init?.headers, signal: AbortSignal.timeout(8000) });
          queue.refusals = r.ok || r.status === 404 ? 0 : queue.refusals + 1;
          return { status: r.status, body: await r.text() };
        } catch (error) {
          queue.refusals++;
          throw error;
        }
      }));
    }
    const { status, body } = await answers.get(url)!;
    return new Response(body, { status });
  };
}

export async function scanSite(site: Candidate, fetchFn: FetchLike, registry: FetchLike): Promise<Outcome> {
  const { fetch, seen } = watchPage(fetchFn);
  const report = await runScan(site.url, {}, { fetch, model: null }).catch(() => null);
  if (!report || report.signals.some((s) => s.id === "page" && s.status === "error")) return { skipped: "no answer" };
  if (site.needsProof && !looksIndian(seen.html)) return { skipped: "not shown to be Indian" };

  let signals = report.signals.filter((s) => s.status !== "error" && s.status !== "skipped");
  let { verdict, riskScore }: { verdict: string; riskScore: number } = report;
  const target = parseTarget(site.url);
  if (target.registrableDomain && !target.platform && signals.some((s) => s.status === "warning" || s.status === "danger")) {
    // A second try with the age: old domains with odd names are usually fine, new ones aren't.
    const age = await domainAge(registry, target.registrableDomain);
    if (age) {
      signals = [...signals, age];
      softenForEstablishedDomain(signals, false, new Date());
      ({ verdict, riskScore } = score([...signals, ...report.signals.filter((s) => s.id === "page-unread")]));
    }
  }
  const httpStatus = Number(report.signals.find((s) => s.id === "http-status")?.summary.match(/HTTP (\d+)/)?.[1] ?? 200);
  return {
    row: {
      host: site.host,
      country: "in",
      kind: site.kind,
      source: site.source,
      verdict,
      risk_score: riskScore,
      http_status: httpStatus,
      signals: Object.fromEntries(signals.map((s) => [s.id, s.status])),
      scanner_version: report.version,
      scanned_at: report.checkedAt,
    },
  };
}

/** The queue in front of a registry can be long, so ask first and let the check read the saved answer. */
const domainAge = (registry: FetchLike, domain: string) =>
  registry(rdapUrls(domain)[0])
    .then(() => domainAgeSignal(registry, domain, new Date()))
    .catch(() => null);

async function main() {
  const [, , input, output] = process.argv;
  if (!input || !output) throw new Error("Usage: npx tsx scripts/agent/india/scan.ts <part.json> <results.json>");
  const sites = JSON.parse(readFileSync(input, "utf8")) as Candidate[];
  const deadline = Date.now() + Number(arg("minutes", "25")) * 60_000;
  const registry = politeRegistry(fetch);
  const rows: SiteScan[] = [];
  const skipped: Record<string, number> = {};
  let next = 0;
  await Promise.all(
    Array.from({ length: Number(arg("concurrency", "32")) }, async () => {
      while (next < sites.length && Date.now() < deadline) {
        const site = sites[next++];
        const outcome = await Promise.race([
          scanSite(site, fetch, registry),
          new Promise<Outcome>((r) => setTimeout(() => r({ skipped: "no answer" }), 300_000).unref()),
        ]).catch((): Outcome => ({ skipped: "no answer" }));
        if ("row" in outcome) rows.push(outcome.row);
        else skipped[`${site.kind}: ${outcome.skipped}`] = (skipped[`${site.kind}: ${outcome.skipped}`] ?? 0) + 1;
      }
    }),
  );
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, JSON.stringify({ tried: next, skipped, rows }));
  console.log(`${next} of ${sites.length} sites tried, ${rows.length} scanned`, skipped);
  process.exit(0); // Don't wait for slow connections that were given up on.
}

if (process.argv[1]?.endsWith("scan.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
