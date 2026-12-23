/**
 * Pick the Indian sites to scan and split them into equal parts, one per runner.
 *
 *   npx tsx scripts/agent/india/plan.ts <folder> [--shards 20] [--share 1]
 *
 * Sources: Chrome's list of the million sites people in India visit most (CrUX, CC BY-SA 4.0) and
 * Phishing.Database (MIT). Being visited a lot doesn't make a site honest: the Indian list has
 * betting sites near the top. So nothing here is labelled safe; sites are only sorted by kind.
 * --share 0.02 takes 2% of every quota, for a trial run.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { parseTarget } from "../../../supabase/functions/_shared/scan/url.ts";
import { arg } from "../../lib/env-store.ts";
import { classify, GENERAL_NEEDING_PROOF, indianScam, QUOTAS, type Candidate, type SiteKind } from "./sites.ts";

const RAW = "https://raw.githubusercontent.com";
const MONTH = "202611";
const chrome = (country: string) => `${RAW}/zakird/crux-top-lists/main/data/country/${country}/${MONTH}.csv.gz`;
/** A .com that people in India visit but people in none of these do is probably Indian. The page then has to confirm it. */
const ELSEWHERE = ["us", "gb", "ca", "au", "de", "ae", "sg", "id", "pk", "bd", "np", "lk"];
/** Subdomains allowed per domain, so one university or company doesn't fill the list. Government gets more: one ministry runs many separate sites. */
const PER_DOMAIN = 3;
const PER_GOVERNMENT_DOMAIN = 8;

async function lines(url: string): Promise<string[]> {
  const response = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  return new TextDecoder().decode(url.endsWith(".gz") ? gunzipSync(bytes) : bytes).split(/\r?\n/).filter(Boolean);
}
const origins = async (country: string) => (await lines(chrome(country))).slice(1).map((l) => l.split(",")[0]);
const bare = (origin: string) => origin.replace(/^https?:\/\/(www\.)?/, "");
const shuffle = <T,>(items: T[]) => items.map((v) => [Math.random(), v] as const).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

/** Fill each kind's quota, with a limit on addresses from one domain. */
export function pick(candidates: Iterable<Candidate>, quotas: Record<SiteKind, number>, needingProof: number): Candidate[] {
  const chosen = new Map<string, Candidate>();
  const taken = new Map<string, number>();
  const byDomain = new Map<string, number>();
  for (const c of candidates) {
    const extra = c.kind === "general" && c.needsProof;
    const group = extra ? "general, needs proof" : c.kind;
    if (chosen.has(c.host) || (taken.get(group) ?? 0) >= (extra ? needingProof : quotas[c.kind])) continue;
    const target = parseTarget(c.host);
    const domain = target.platform ? c.host : (target.registrableDomain ?? c.host);
    if ((byDomain.get(domain) ?? 0) >= (c.kind === "government" ? PER_GOVERNMENT_DOMAIN : PER_DOMAIN)) continue;
    byDomain.set(domain, (byDomain.get(domain) ?? 0) + 1);
    taken.set(group, (taken.get(group) ?? 0) + 1);
    chosen.set(c.host, c);
  }
  return [...chosen.values()];
}

async function main() {
  const out = process.argv[2];
  if (!out) throw new Error("Usage: npx tsx scripts/agent/india/plan.ts <folder> [--shards 20] [--share 1]");
  const shards = Number(arg("shards", "20"));
  const share = Number(arg("share", "1"));
  const quotas = Object.fromEntries(Object.entries(QUOTAS).map(([k, n]) => [k, Math.ceil(n * share)])) as Record<SiteKind, number>;

  const elsewhere = new Set<string>();
  for (const list of await Promise.all(ELSEWHERE.map(origins))) for (const o of list) elsewhere.add(bare(o));
  const db = `${RAW}/Phishing-Database/Phishing.Database/master`;
  const scams = (await Promise.all([
    lines(`${db}/phishing-domains-ACTIVE/phishing-domains-ACTIVE1.txt`),
    lines(`${db}/phishing-domains-ACTIVE/phishing-domains-ACTIVE2.txt`),
    lines(`${db}/phishing-links-ACTIVE/phishing-links-ACTIVE1.txt`),
  ])).flat().map(indianScam).filter((c): c is Candidate => c !== null);
  const listed = new Set(scams.map((c) => c.host));
  // Smaller sites are what Trustek has least of, and a random order gives mostly those: 9 in 10 on the list are outside the top 100,000.
  const sites = shuffle(await origins("in")).map((o) => classify(o, (host) => !elsewhere.has(host))).filter((c): c is Candidate => c !== null && !listed.has(c.host));

  const chosen = shuffle(pick([...shuffle(scams), ...sites], quotas, Math.ceil(GENERAL_NEEDING_PROOF * share)));
  mkdirSync(out, { recursive: true });
  for (let i = 0; i < shards; i++) writeFileSync(join(out, `part-${i}.json`), JSON.stringify(chosen.filter((_, n) => n % shards === i)));
  const count = (list: Candidate[], kind: string) => list.filter((c) => c.kind === kind).length;
  console.log(["| Kind | Found | To scan |", "| --- | --- | --- |", ...Object.keys(QUOTAS).map((k) => `| ${k} | ${count(k === "scam_list" ? scams : sites, k)} | ${count(chosen, k)} |`), `| **Total** | | **${chosen.length}** |`].join("\n"));
}

if (process.argv[1]?.endsWith("plan.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
