/**
 * Daily agent, part 1: read today's public lists of phishing, scam, fraud and betting sites and
 * save up to --max addresses in known_scams. Website check then warns about them (and, except for
 * betting, about close copies). Pages are not opened here; collect.ts does that for a sample.
 *
 *   npx tsx scripts/agent/list-scams.ts [--max 50000] [--keep-days 30] [--max-rows 300000] [--dry-run]
 *
 * New addresses fill the free room, most dangerous kinds first. Once the table is full only a few
 * thousand a day are swapped in, because every swap leaves dead space behind in the database. Each day
 * a fifteenth of the saved addresses that are still listed is refreshed, so the ones that make way are
 * those no list shows any more. Addresses that are popular real sites (Chrome's
 * top list) or brands' own sites are never saved, because lists sometimes include a hacked page on one.
 * Every listed address is also saved in short form (scan/scam-index.ts), which has room for all of them.
 * The table is then trimmed to stay well inside the free 500 MB database.
 *
 * Sources and licences (none forbid this use; URLhaus is not used, see DEPLOY.md):
 *   - Phishing.Database (MIT)                         phishing
 *   - OpenPhish community feed (free, limited)        phishing
 *   - The Block List Project (Unlicense): phishing, scam, fraud, gambling lists
 */
import { appendFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { chosenName } from "../../supabase/functions/_shared/scan/checks/known-scams.ts";
import { REAL_SITES } from "../../supabase/functions/_shared/message/facts.ts";
import { isOfficial } from "../../supabase/functions/_shared/scan/checks/lookalike.ts";
import { buildScamIndex } from "../../supabase/functions/_shared/scan/scam-index.ts";
import { parseTarget } from "../../supabase/functions/_shared/scan/url.ts";
import { memoryStore, type ListedScam, type ScamCategory } from "../../supabase/functions/_shared/store.ts";
import { arg, storeFromEnv } from "../lib/env-store.ts";

const RAW = "https://raw.githubusercontent.com";
const BLP = `${RAW}/blocklistproject/Lists/master`;
const PDB = `${RAW}/Phishing-Database/Phishing.Database/master`;

export const SOURCES: Array<{ name: string; url: string; category: ScamCategory }> = [
  { name: "OpenPhish", url: "https://openphish.com/feed.txt", category: "phishing" },
  { name: "Phishing.Database", url: `${PDB}/phishing-domains-ACTIVE/phishing-domains-ACTIVE1.txt`, category: "phishing" },
  { name: "Phishing.Database", url: `${PDB}/phishing-domains-ACTIVE/phishing-domains-ACTIVE2.txt`, category: "phishing" },
  { name: "Block List Project", url: `${BLP}/phishing.txt`, category: "phishing" },
  { name: "Block List Project", url: `${BLP}/scam.txt`, category: "scam" },
  { name: "Block List Project", url: `${BLP}/fraud.txt`, category: "fraud" },
  { name: "Block List Project", url: `${BLP}/gambling.txt`, category: "betting" },
];

/** Most dangerous first, so they get the room when there's more than --max. */
const PRIORITY: ScamCategory[] = ["phishing", "scam", "fraud", "betting"];

/** The host in a list line: a bare domain, a URL, or a hosts-file line ("0.0.0.0 example.com"). */
export function hostFromLine(line: string): string | null {
  const text = line.replace(/#.*/, "").trim();
  if (!text) return null;
  const last = text.split(/\s+/).pop()!;
  try {
    const host = new URL(/^[a-z]+:\/\//i.test(last) ? last : `http://${last}`).hostname.toLowerCase().replace(/^www\./, "");
    return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) && host !== "localhost" ? host : null;
  } catch {
    return null;
  }
}

export interface Candidate extends ListedScam {
  isNew: boolean;
}

/** Share of the daily room each kind gets while it has addresses left; unused room goes to the others. */
const SHARE: Record<ScamCategory, number> = { phishing: 4, scam: 3, fraud: 1, betting: 2 };

/**
 * Pick up to max addresses: every new one before any already saved; within each group the kinds
 * are interleaved by SHARE, so betting and fraud listings arrive alongside phishing ones.
 */
export function choose(candidates: Candidate[], max: number): Candidate[] {
  const seen: Record<string, number> = {};
  const keyed = candidates.map((c) => {
    const group = `${c.isNew}:${c.category}`;
    const index = (seen[group] = (seen[group] ?? -1) + 1);
    return { c, key: [c.isNew ? 0 : 1, index / SHARE[c.category], PRIORITY.indexOf(c.category)] };
  });
  keyed.sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1] || a.key[2] - b.key[2]);
  return keyed.slice(0, max).map((k) => k.c);
}

/** Swapped in per day when the table is full. */
const SWAPS = 5000;
const REFRESH_DAYS = 15;

/** Today's addresses: new ones for the free room (or a few swaps), and today's share of the saved ones. */
export function today(candidates: Candidate[], saved: number, max: number, maxRows: number, day: number): Candidate[] {
  const fresh = candidates.filter((c) => c.isNew);
  const turn = (host: string) => [...host].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 1_000_003, 0) % REFRESH_DAYS;
  const again = candidates.filter((c) => !c.isNew && turn(c.host) === day % REFRESH_DAYS);
  return [...choose(fresh, Math.min(max, Math.max(maxRows - saved, SWAPS))), ...again];
}

async function lines(url: string, notes: string[]): Promise<string[]> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    return new TextDecoder().decode(url.endsWith(".gz") ? gunzipSync(bytes) : bytes).split(/\r?\n/);
  } catch (error) {
    notes.push(`${url.split("/").slice(-2).join("/")} unavailable (${(error as Error).message})`);
    return [];
  }
}

async function main() {
  const DRY_RUN = process.argv.includes("--dry-run");
  const MAX = Number(arg("max", "50000"));
  const KEEP_DAYS = Number(arg("keep-days", "30"));
  const MAX_ROWS = Number(arg("max-rows", "300000"));
  const live = storeFromEnv();
  if (!live && !DRY_RUN) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or use --dry-run.");
  const store = DRY_RUN || !live ? memoryStore().store : live;
  const notes: string[] = [];

  const popular = new Set(
    (await lines(`${RAW}/zakird/crux-top-lists/main/data/global/current.csv.gz`, notes))
      .slice(1)
      .map((l) => l.split(",")[0].replace(/^https?:\/\/(www\.)?/, "").toLowerCase()),
  );
  if (popular.size < 100_000) throw new Error("No list of popular real sites, so listed addresses can't be cross-checked. Try again later.");

  const found = new Map<string, ListedScam>();
  const listed: Record<string, number> = {};
  let skipped = 0;
  for (const source of SOURCES) {
    for (const line of await lines(source.url, notes)) {
      const host = hostFromLine(line);
      if (!host || found.has(host)) continue;
      let target;
      try {
        target = parseTarget(host);
      } catch {
        continue;
      }
      if (target.isIp || popular.has(host) || popular.has(target.registrableDomain ?? "") || REAL_SITES.has(target.registrableDomain ?? "") || (isOfficial(target.registrableDomain) && !target.platform)) {
        skipped++;
        continue;
      }
      found.set(host, { host, name: chosenName(target), source: source.name, category: source.category });
      listed[source.category] = (listed[source.category] ?? 0) + 1;
    }
  }

  const all = [...found.values()];
  const known = await store.allKnownScamHosts();
  const chosen = today(all.map((c) => ({ ...c, isNew: !known.has(c.host) })), known.size, MAX, MAX_ROWS, Math.floor(Date.now() / 864e5));

  // The free database stops accepting writes at 500 MB; trim first, and add nothing above 400 MB.
  await store.pruneKnownScams(KEEP_DAYS, MAX_ROWS);
  const size = await store.databaseSize();
  if (size > 400e6) {
    notes.push(`nothing saved: the database is ${Math.round(size / 1e6)} MB of the free 500 MB`);
    chosen.length = 0;
  }
  for (let i = 0; i < chosen.length; i += 1000) await store.listKnownScams(chosen.slice(i, i + 1000).map(({ isNew: _isNew, ...row }) => row));
  const left = await store.pruneKnownScams(KEEP_DAYS, MAX_ROWS);
  // All of them in short form too, so the ones without room above are still recognised. If a big list didn't
  // answer, yesterday's stays: a shorter one would forget addresses that are still listed.
  const complete = !notes.some((n) => n.includes("unavailable") && !n.startsWith("openphish.com"));
  const index = complete ? await buildScamIndex(all) : [];
  if (complete && size < 450e6) await store.saveScamIndex(index);
  else notes.push("the short list of all addresses was left as it was");
  const samplesGone = await store.pruneAgentSamples(KEEP_DAYS);

  const tables = Object.entries(await store.tableSizes()).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name, bytes]) => `${name} ${Math.round(bytes / 1e6)}`);
  const by = (filter: (c: Candidate) => boolean) =>
    PRIORITY.map((cat) => `${chosen.filter((c) => c.category === cat && filter(c)).length.toLocaleString("en-US")} ${cat}`).join(", ");
  const md = [
    `## Daily agent: public lists${DRY_RUN ? " (dry run, nothing saved)" : ""}`,
    "",
    "| | |",
    "| --- | --- |",
    `| Addresses on today's lists | ${all.length.toLocaleString("en-US")} (${PRIORITY.map((c) => `${(listed[c] ?? 0).toLocaleString("en-US")} ${c}`).join(", ")}) |`,
    `| Skipped as popular or official sites | ${skipped.toLocaleString("en-US")} |`,
    `| Saved today | ${chosen.length.toLocaleString("en-US")} |`,
    `| Of those, new | ${by((c) => c.isNew)} |`,
    `| Of those, refreshed | ${by((c) => !c.isNew)} |`,
    `| Addresses kept in the database | ${left.toLocaleString("en-US")} (limit ${MAX_ROWS.toLocaleString("en-US")}, dropped after ${KEEP_DAYS} days off every list) |`,
    `| Recognised by exact address | ${complete ? all.length.toLocaleString("en-US") : "as before"} (${(index.reduce((sum, p) => sum + p.data.length, 0) / 1e6).toFixed(1)} MB) |`,
    `| Database size | ${Math.round((await store.databaseSize()) / 1e6)} MB of the free 500 MB${tables.length ? ` (${tables.join(", ")})` : ""} |`,
    `| Old training samples removed | ${samplesGone.toLocaleString("en-US")} |`,
    ...(notes.length ? ["", `Sources skipped: ${notes.join("; ")}.`] : []),
    "",
  ].join("\n");
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
}

if (process.argv[1]?.endsWith("list-scams.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
