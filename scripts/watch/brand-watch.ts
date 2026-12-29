/**
 * Lookalike alerts for businesses that registered on /business.
 *
 *   npx tsx scripts/watch/brand-watch.ts [--days 90]
 *   npx tsx scripts/watch/brand-watch.ts --try yourshop.in     (prints what it finds, saves and sends nothing)
 *
 * Works out the names a scammer would pick (misspellings, swapped letters, "-offer", other endings, .in
 * included), asks DNS which of them exist, and asks the domain registry when each was registered.
 * Only recent ones become alerts: an old shop with a similar name isn't news. Names it wouldn't have
 * guessed come from the list of newly registered domains, which covers most endings except .in.
 */
import { appendFileSync } from "node:fs";
import { domainAgeSignal } from "../../supabase/functions/_shared/scan/checks/domain.ts";
import { findLookalike } from "../../supabase/functions/_shared/scan/checks/lookalike.ts";
import type { Brand } from "../../supabase/functions/_shared/scan/brands.ts";
import { resolveDns } from "../../supabase/functions/_shared/scan/net.ts";
import type { FetchLike } from "../../supabase/functions/_shared/scan/types.ts";
import { parseTarget } from "../../supabase/functions/_shared/scan/url.ts";
import type { BrandAlert, BrandWatch, Store } from "../../supabase/functions/_shared/store.ts";
import { brandDomain } from "../../supabase/functions/_shared/site/brand.ts";
import { arg, storeFromEnv } from "../lib/env-store.ts";

const NEW_DOMAINS = "https://raw.githubusercontent.com/cenk/nrd/main/nrd-last-10-days.txt";
/** Where scam copies of Indian shops usually turn up. */
const ENDINGS = ["in", "co.in", "com", "net", "org", "online", "shop", "store", "xyz", "site", "top", "live", "info"];
const WORDS = ["offer", "offers", "sale", "deals", "shop", "store", "online", "india", "official", "login", "pay", "payment", "refund", "kyc", "support", "care", "help", "gift", "reward"];
const SWAPS: Record<string, string[]> = { o: ["0"], l: ["1", "i"], i: ["1", "l"], e: ["3"], a: ["4"], s: ["5", "z"], m: ["rn"], w: ["vv"], k: ["c"], c: ["k"], v: ["w"], z: ["s"] };

/** Names one step away from the real one. */
export function variants(label: string): string[] {
  const names = new Set<string>([label]);
  for (let i = 0; i < label.length; i++) {
    const [before, letter, after] = [label.slice(0, i), label[i], label.slice(i + 1)];
    names.add(before + after); // a letter missing
    names.add(before + letter + letter + after); // a letter twice
    if (after) names.add(before + after[0] + letter + after.slice(1)); // two letters swapped
    if (before && letter !== "-") names.add(`${before}-${letter}${after}`);
    for (const swap of SWAPS[letter] ?? []) names.add(before + swap + after);
  }
  for (const word of WORDS) for (const name of [`${label}${word}`, `${label}-${word}`, `${word}${label}`, `${word}-${label}`]) names.add(name);
  return [...names].filter((n) => n.length >= 4 && /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(n) && !n.includes("--"));
}

export function candidates(brand: Pick<BrandWatch, "domain" | "label">): string[] {
  return variants(brand.label).flatMap((name) => ENDINGS.map((ending) => `${name}.${ending}`)).filter((d) => d !== brand.domain);
}

async function each<T>(items: T[], workers: number, run: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: workers }, async () => { while (next < items.length) await run(items[next++]); }));
}

/** Which of these domains exist. Counts failed questions, so a dead service can't pass for "nothing found". */
export async function existing(fetchFn: FetchLike, domains: string[]): Promise<{ found: string[]; failed: number }> {
  const found: string[] = [];
  let failed = 0;
  await each(domains, 20, async (domain) => {
    try {
      if ((await resolveDns(fetchFn, domain, "NS")).answers.length) found.push(domain);
    } catch {
      failed++;
    }
  });
  return { found, failed };
}

export interface Found {
  lookalikes: Array<{ domain: string; reason: string }>;
  exist: number;
  /** Domains whose age the registry didn't give, so no alert was made. They're asked about again next time. */
  ageUnknown: number;
}

export async function findNew(fetchFn: FetchLike, brand: Pick<BrandWatch, "domain" | "label">, newDomains: string[], days: number, now = new Date()): Promise<Found> {
  const guesses = candidates(brand);
  const { found, failed } = await existing(fetchFn, guesses);
  if (failed > guesses.length / 4) throw new Error(`DNS answered too few questions (${failed} of ${guesses.length} failed)`);

  const own: Brand[] = [{ name: brand.domain, keyword: brand.label, domains: [brand.domain] }];
  const reported = newDomains.filter((domain) => {
    // The full comparison is slow, so first a quick look for the name's start or end.
    if (!domain.includes(brand.label.slice(0, 4)) && !domain.includes(brand.label.slice(-4))) return false;
    try {
      return findLookalike(parseTarget(domain), own) !== null;
    } catch {
      return false;
    }
  });

  const result: Found = { lookalikes: [], exist: found.length, ageUnknown: 0 };
  await each([...new Set([...found, ...reported])], 3, async (domain) => {
    const age = await domainAgeSignal(fetchFn, domain, now).catch(() => null);
    const registered = age?.details?.registered;
    if (typeof registered !== "string") {
      result.ageUnknown++;
      return;
    }
    if (now.getTime() - new Date(registered).getTime() <= days * 864e5) result.lookalikes.push({ domain, reason: `registered ${registered.slice(0, 10)}` });
  });
  return result;
}

/** Email each business its new lookalikes (Resend, free 3,000 emails a month). */
export function alertEmail(brand: string, alerts: BrandAlert[]): { subject: string; text: string } {
  const list = alerts.map((a) => `- ${a.lookalike.replace(/\./g, "[.]")}${a.reason ? `: ${a.reason}` : ""}`).join("\n");
  return {
    subject: `Trustek Shield: ${alerts.length} new lookalike site${alerts.length === 1 ? "" : "s"} for ${brand}`,
    text: `New domains were registered with names close to ${brand}:\n\n${list}\n\nA similar name isn't proof of a scam: it can be another business. What to do: check each one, and if it copies your site, report it to the domain's registrar and hosting provider (their abuse contacts are in the WHOIS/RDAP record) and to https://cybercrime.gov.in. Warn your customers that you only use ${brand}.\n\nYou get these because ${brand} is registered at Trustek Shield's brand protection.`,
  };
}

async function sendBrandAlerts(store: Store, brands: BrandWatch[], key: string, from: string): Promise<number> {
  const pending = await store.unnotifiedBrandAlerts();
  let failed = 0;
  for (const brand of brands) {
    const mine = pending.filter((a) => a.brand === brand.domain);
    if (!mine.length) continue;
    const email = alertEmail(brand.domain, mine);
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ from, to: [brand.contact], subject: email.subject, text: email.text }),
    });
    if (response.ok) await store.markBrandAlertsNotified(mine.map((a) => a.id!).filter(Boolean));
    else failed++;
  }
  return failed;
}

async function main() {
  const days = Number(arg("days", "90"));
  const response = await fetch(NEW_DOMAINS, { signal: AbortSignal.timeout(90_000) }).catch(() => null);
  const newDomains = response?.ok ? (await response.text()).split(/\r?\n/).filter((l) => l && !l.startsWith("#")) : [];
  if (!newDomains.length) console.warn("::warning::The list of newly registered domains is unavailable. Only guessed names are checked.");

  const trial = arg("try", "");
  if (trial) {
    const brand = brandDomain(trial);
    const { lookalikes, exist, ageUnknown } = await findNew(fetch, brand, newDomains, days);
    console.log(`${brand.domain}: ${candidates(brand).length} names tried, ${exist} exist, ${lookalikes.length} registered in the last ${days} days, ${ageUnknown} with no known age`);
    for (const l of lookalikes) console.log(`- ${l.domain} (${l.reason})`);
    return;
  }

  const store = storeFromEnv();
  if (!store) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  const brands = (await store.verifiedBrands()).filter((b) => b.label.length >= 4);
  const problems: string[] = [];
  let added = 0;
  for (const brand of brands) {
    try {
      const { lookalikes } = await findNew(fetch, brand, newDomains, days);
      for (const { domain, reason } of lookalikes) if (await store.addBrandAlert({ brand: brand.domain, lookalike: domain, reason })) added++;
    } catch (error) {
      problems.push((error as Error).message);
    }
  }
  const [key, from] = [process.env.RESEND_API_KEY, process.env.ALERT_FROM_EMAIL];
  if (key && from) {
    const failed = await sendBrandAlerts(store, brands, key, from);
    if (failed) problems.push(`${failed} emails couldn't be sent`);
  } else if (brands.length) problems.push("emails aren't set up (RESEND_API_KEY and ALERT_FROM_EMAIL)");
  // Numbers only: the run page is public.
  const md = `## Lookalike alerts for businesses\n\n${brands.length} businesses checked, ${added} new lookalikes.${problems.length ? ` Problems: ${problems.join("; ")}.` : ""}\n`;
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  // The old version failed quietly for days. This one turns the run red.
  if (problems.length) process.exit(1);
}

if (process.argv[1]?.endsWith("brand-watch.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
