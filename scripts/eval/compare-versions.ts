/**
 * Website check before and after a change: both versions scan the same links and see the same pages.
 *
 *   git worktree add ../before origin/main
 *   ln -s "$PWD/node_modules" ../before/node_modules
 *   npx tsx scripts/eval/compare-versions.ts ../before sites.json [--phish 400] [--real-count 1500]
 *
 * Scam links are today's OpenPhish feed, one per site. Real sites are the saved Indian scan's, only ones the
 * page wording model never trained on. Google's lists and Trustek's own list are left out, so this counts
 * only what the check works out for itself. Nothing is saved.
 */
import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { runScan } from "../../supabase/functions/_shared/scan/index.ts";
import type { FetchLike } from "../../supabase/functions/_shared/scan/types.ts";
import { parseTarget } from "../../supabase/functions/_shared/scan/url.ts";
import type { SiteScan } from "../../supabase/functions/_shared/store.ts";
import { politeRegistry } from "../agent/india/scan.ts";
import { arg } from "../lib/env-store.ts";
import { heldOut } from "../train/page/real-pages.ts";

const [beforeFolder, sitesFile] = process.argv.slice(2);
const PHISH = Number(arg("phish", "400"));
const REAL_COUNT = Number(arg("real-count", "1500"));
const MAX_PAGE = 2_000_000;

const shuffle = <T,>(items: T[]) => items.map((v) => [Math.random(), v] as const).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)}% (${n} of ${d})` : "n/a");

/** Each address is fetched once per kind of visitor (computer or phone), and both versions get that answer. */
function shared(registry: FetchLike): FetchLike {
  const answers = new Map<string, Promise<{ status: number; headers: Headers; body: ArrayBuffer }>>();
  return async (url, init) => {
    const host = new URL(url).hostname;
    if (/^(crt\.sh|api\.certspotter\.com)$/.test(host)) throw new TypeError("not used in bulk scans");
    if (/rdap|pubapi\.registry/.test(host)) return registry(url, init);
    const headers = new Headers(init?.headers);
    const key = [init?.method ?? "GET", url, headers.get("user-agent"), typeof init?.body === "string" ? init.body : ""].join(" ");
    if (!answers.has(key)) {
      answers.set(key, (async () => {
        const r = await fetch(url, { ...init, signal: AbortSignal.timeout(12_000) });
        const body = new Uint8Array(await r.arrayBuffer()).slice(0, MAX_PAGE);
        return { status: r.status, headers: r.headers, body: body.buffer };
      })());
    }
    const { status, headers: got, body } = await answers.get(key)!;
    return new Response([101, 204, 205, 304].includes(status) ? null : body.slice(0), { status, headers: got });
  };
}

interface Pair { before: boolean; after: boolean; gone: boolean }

async function main() {
  const old = (await import(pathToFileURL(resolve(beforeFolder, "supabase/functions/_shared/scan/index.ts")).href)) as { runScan: typeof runScan };
  const registry = politeRegistry(fetch, 250);
  const flagged = (verdict: string) => verdict === "dangerous" || verdict === "suspicious";
  const compare = async (urls: string[], size: number) => {
    const pairs: Pair[] = [];
    let next = 0;
    await Promise.all(Array.from({ length: size }, async () => {
      while (next < urls.length) {
        const url = urls[next++];
        const fetchFn = shared(registry);
        try {
          const before = await old.runScan(url, {}, { fetch: fetchFn, model: null });
          const after = await runScan(url, {}, { fetch: fetchFn, model: null });
          pairs.push({ before: flagged(before.verdict), after: flagged(after.verdict), gone: after.signals.some((s) => (s.id === "page" && s.status === "error") || s.id === "http-status") });
        } catch { /* not a usable address */ }
      }
    }));
    return pairs;
  };

  const links = (await (await fetch("https://openphish.com/feed.txt")).text()).split(/\r?\n/).filter((l) => l.startsWith("http"));
  const byHost = new Map(shuffle(links).flatMap((l) => { try { return [[parseTarget(l).hostname, l] as const]; } catch { return []; } }));
  const saved = JSON.parse(readFileSync(sitesFile, "utf8")) as { rows: SiteScan[] } | SiteScan[];
  const rows = (Array.isArray(saved) ? saved : saved.rows).filter((r) => r.kind !== "scam_list" && (r.http_status ?? 200) < 400);
  const home = (r: SiteScan) => `https://${r.host}/`;
  const real = shuffle(rows.filter((r) => heldOut(r.host))).slice(0, REAL_COUNT).map(home);
  const official = shuffle(rows.filter((r) => /\.(gov|nic|bank)\.in$/.test(r.host))).slice(0, 300).map(home);

  const out = ["## Website check, before and after", "", "| Sites | Before | After | Newly flagged | No longer flagged |", "| --- | --- | --- | --- | --- |"];
  const add = (name: string, pairs: Pair[]) => {
    const count = (test: (p: Pair) => boolean) => pairs.filter(test).length;
    out.push(`| ${name} | ${pct(count((p) => p.before), pairs.length)} | ${pct(count((p) => p.after), pairs.length)} | ${count((p) => p.after && !p.before)} | ${count((p) => p.before && !p.after)} |`);
  };
  const scams = await compare([...byHost.values()].slice(0, PHISH), 12);
  add("Scam links still online", scams.filter((p) => !p.gone));
  add("Scam links already taken down", scams.filter((p) => p.gone));
  add("Random real Indian sites", (await compare(real, 32)).filter((p) => !p.gone));
  add("Indian government and bank sites", (await compare(official, 32)).filter((p) => !p.gone));
  const md = `${out.join("\n")}\n`;
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
