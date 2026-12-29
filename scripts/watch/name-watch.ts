/**
 * Lookalike watch: finds newly registered .in names that copy a known brand ("sbi-kyc.in", "flipkrat.in") and
 * queues them for review in the blocklist (status "pending").
 *
 *   npx tsx scripts/watch/name-watch.ts [--days 30] [--seen names-seen.json] [--dry-run]
 *
 * India's registry doesn't publish a list of new names, so this works out the ones a scammer would pick for
 * each brand in brands.ts, asks DNS which exist, and asks the registry when those were registered. Names on
 * most other endings come from a public list of new domains, which the site agents read (scripts/agent/sites).
 * It replaced a search of certificate logs through crt.sh, which hardly ever answered.
 *
 * --seen is a file that remembers the names already looked up, so the registry is asked only once about each.
 * Runs from .github/workflows/background.yml. Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to save
 * anything; without them, or with --dry-run, it only prints what it found.
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { Resolver } from "node:dns/promises";
import { BRANDS, type Brand } from "../../supabase/functions/_shared/scan/brands.ts";
import { domainAgeSignal } from "../../supabase/functions/_shared/scan/checks/domain.ts";
import { findLookalike } from "../../supabase/functions/_shared/scan/checks/lookalike.ts";
import { parseTarget } from "../../supabase/functions/_shared/scan/url.ts";
import { arg, storeFromEnv } from "../lib/env-store.ts";

const ENDINGS = ["in", "co.in"];
const WORDS = ["login", "verify", "kyc", "ekyc", "update", "support", "help", "helpline", "care", "customercare", "service", "secure", "account", "refund", "reward", "rewards", "bonus", "gift", "claim", "payment", "bank", "netbanking", "official", "alert"];
const SWAPS: Record<string, string[]> = { o: ["0"], l: ["1", "i"], i: ["1", "l"], e: ["3"], a: ["4"], s: ["5", "z"], m: ["rn"], w: ["vv"], k: ["c"], c: ["k"], v: ["w"], z: ["s"] };

/** Names a scammer would pick to pass for this one: a slip of the finger, or the name with a word like "kyc". */
export function variants(label: string): string[] {
  const names = new Set<string>([label]);
  for (let i = 0; i < label.length; i++) {
    const [before, letter, after] = [label.slice(0, i), label[i], label.slice(i + 1)];
    names.add(before + after); // a letter missing
    names.add(before + letter + letter + after); // a letter twice
    if (after) names.add(before + after[0] + letter + after.slice(1)); // two letters swapped
    for (const swap of SWAPS[letter] ?? []) names.add(before + swap + after);
  }
  for (const word of WORDS) for (const name of [`${label}${word}`, `${label}-${word}`, `${word}${label}`, `${word}-${label}`]) names.add(name);
  return [...names].filter((n) => n.length >= 4 && /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(n));
}

/** Every name worth asking about, with why it would be a lookalike. Only clear copies: the rest would swamp the review. */
export function candidates(brands: Brand[] = BRANDS): Map<string, string> {
  const found = new Map<string, string>();
  for (const brand of brands.filter((b) => !b.commonWord && b.keyword.length >= 3)) {
    for (const name of variants(brand.keyword.toLowerCase())) {
      for (const ending of ENDINGS) {
        const domain = `${name}.${ending}`;
        if (found.has(domain)) continue;
        const match = findLookalike(parseTarget(domain), brands);
        if (match?.severity === "danger") found.set(domain, match.reason);
      }
    }
  }
  return found;
}

async function each<T>(items: T[], workers: number, run: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: workers }, async () => { while (next < items.length) await run(items[next++]); }));
}

export interface Lookups {
  /** Whether a domain is registered. Throws when nobody answered. */
  exists(domain: string): Promise<boolean>;
  /** When it was registered, or null when the registry won't say. Throws when it didn't answer. */
  registered(domain: string): Promise<string | null>;
}

export interface Watched {
  tried: number;
  existing: number;
  /** Registered recently. */
  fresh: Array<{ domain: string; reason: string }>;
  /** Names left for the next run, because the registry shouldn't be asked about too many at once. */
  waiting: number;
  /** Names the registry was asked about and gave no answer on. Also left for the next run. */
  unanswered: number;
  /** Names it did answer about. */
  answered: number;
}

/** The registry refuses everyone who asks quickly, so it gets one question at a time and a rest after a refusal. */
export const PACE = { between: 1500, afterRefusal: 30_000 };
const REFUSALS_BEFORE_STOPPING = 4;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** `seen` maps names already looked up to their registration date ("" when unknown), and is added to. */
export async function watch(names: Map<string, string>, lookups: Lookups, seen: Record<string, string>, days: number, maxAsked: number, now = new Date(), pace = PACE): Promise<Watched> {
  const existing: string[] = [];
  let failed = 0;
  await each([...names.keys()], 100, async (domain) => {
    try {
      if (await lookups.exists(domain)) existing.push(domain);
      // Given up since: if someone registers it again, that is news.
      else delete seen[domain];
    } catch {
      failed++;
    }
  });
  if (failed > names.size / 4) throw new Error(`DNS answered too few questions (${failed} of ${names.size} failed), so nothing was checked.`);

  const unknown = existing.filter((domain) => !(domain in seen)).sort();
  const result: Watched = { tried: names.size, existing: existing.length, fresh: [], waiting: 0, unanswered: 0, answered: 0 };
  let refusals = 0;
  for (const domain of unknown.slice(0, maxAsked)) {
    if (refusals >= REFUSALS_BEFORE_STOPPING) break;
    let date: string | null;
    try {
      date = await lookups.registered(domain);
    } catch {
      result.unanswered++;
      refusals++;
      await wait(pace.afterRefusal);
      continue;
    }
    refusals = 0;
    result.answered++;
    seen[domain] = date?.slice(0, 10) ?? "";
    if (date && now.getTime() - new Date(date).getTime() <= days * 864e5) result.fresh.push({ domain, reason: `${names.get(domain)} Registered on ${date.slice(0, 10)}.` });
    await wait(pace.between);
  }
  result.waiting = unknown.length - result.answered - result.unanswered;
  return result;
}

async function main() {
  const file = arg("seen", "");
  const seen = file && existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Record<string, string>) : {};
  const store = process.argv.includes("--dry-run") ? undefined : storeFromEnv();
  const resolver = new Resolver({ timeout: 3000, tries: 3 });
  resolver.setServers(["8.8.8.8", "1.1.1.1"]);
  const lookups: Lookups = {
    exists: async (domain) => {
      try {
        return (await resolver.resolveNs(domain)).length > 0;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === "ENOTFOUND") return false;
        // Registered, but its name server gives no answer to this question.
        if (code === "ENODATA") return true;
        throw error;
      }
    },
    registered: async (domain) => {
      const date = (await domainAgeSignal(fetch, domain, new Date())).details?.registered;
      return typeof date === "string" ? date : null;
    },
  };
  const result = await watch(candidates(), lookups, seen, Number(arg("days", "30")), 300);
  for (const { domain, reason } of result.fresh) await store?.addBlockCandidate({ domain, source: "ct_log", reason });
  // Last, so names that couldn't be saved are found again.
  if (file) writeFileSync(file, JSON.stringify(seen));

  const md = [
    "## Lookalike watch (.in names)", "",
    `${result.tried.toLocaleString("en-US")} names tried, ${result.existing} are registered, ${result.fresh.length} of them recently${store ? " (queued for review)" : " (not saved)"}. ${result.waiting} names wait for the next run, and the registry didn't answer about ${result.unanswered}.`, "",
    ...result.fresh.slice(0, 50).map(({ domain, reason }) => `- \`${domain}\`: ${reason}`), "",
  ].join("\n");
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  if (result.unanswered && !result.answered) throw new Error("The registry didn't answer about any name.");
}

if (process.argv[1]?.endsWith("name-watch.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
