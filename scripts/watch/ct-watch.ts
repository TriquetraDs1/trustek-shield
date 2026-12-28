/**
 * Certificate-log watch. Every HTTPS site needs a certificate, and every certificate is published
 * in public Certificate Transparency logs, usually before the scam site is even shared.
 * This script searches the logs (via crt.sh) for new certificates whose names imitate the brands
 * in brands.ts and queues them for review in the blocklist (status "pending").
 *
 *   npx tsx scripts/watch/ct-watch.ts [--hours 6] [--minutes 8] [--dry-run]
 *
 * crt.sh is slow and often refuses, so each run starts at a different brand, saves after every search, and
 * stops when its time is up. It fails only when crt.sh answered nothing at all.
 *
 * Runs from .github/workflows/background.yml. Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
 * to save anything; without them it only prints what it found.
 */
import { appendFileSync } from "node:fs";
import { BRANDS } from "../../supabase/functions/_shared/scan/brands.ts";
import { findLookalike, isOfficial } from "../../supabase/functions/_shared/scan/checks/lookalike.ts";
import type { Brand } from "../../supabase/functions/_shared/scan/brands.ts";
import type { BrandAlert, BrandWatch, Store } from "../../supabase/functions/_shared/store.ts";
import { parseTarget } from "../../supabase/functions/_shared/scan/url.ts";
import { arg, storeFromEnv } from "../lib/env-store.ts";

const HOURS = Number(arg("hours", "6"));
const MINUTES = Number(arg("minutes", "8"));
const DRY_RUN = process.argv.includes("--dry-run");
const MAX_CANDIDATES = 200;

interface CrtEntry {
  name_value: string;
  entry_timestamp: string;
  issuer_name: string;
}

/** Turn certificate names into lookalike candidates. Exported for tests. */
export function candidatesFrom(entries: CrtEntry[], since: Date, brands?: Brand[], minSeverity: "danger" | "warning" = "danger"): Map<string, string> {
  const found = new Map<string, string>();
  for (const entry of entries) {
    if (new Date(`${entry.entry_timestamp}Z`.replace("ZZ", "Z")) < since) continue;
    for (const raw of entry.name_value.split("\n")) {
      const name = raw.trim().toLowerCase().replace(/^\*\./, "");
      if (!name || found.has(name)) continue;
      let target;
      try {
        target = parseTarget(name);
      } catch {
        continue;
      }
      if (isOfficial(target.registrableDomain, brands)) continue;
      const match = findLookalike(target, brands);
      if (!match || (minSeverity === "danger" && match.severity !== "danger")) continue;
      const key = target.platform ? target.hostname : target.registrableDomain ?? target.hostname;
      if (!found.has(key)) found.set(key, `${match.reason} Certificate issued by ${entry.issuer_name.match(/O=([^,]+)/)?.[1] ?? "unknown CA"}.`);
    }
  }
  return found;
}

/** What crt.sh knows about a word, or null when it didn't answer. */
async function search(keyword: string, attempts = 3): Promise<CrtEntry[] | null> {
  const url = `https://crt.sh/?q=${encodeURIComponent(`%${keyword}%`)}&output=json&exclude=expired`;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(60_000), headers: { "user-agent": "trustek-ct-watch" } });
      if (response.ok) return (await response.json()) as CrtEntry[];
      console.warn(`crt.sh ${keyword}: HTTP ${response.status} (attempt ${attempt})`);
    } catch (error) {
      console.warn(`crt.sh ${keyword}: ${(error as Error).message} (attempt ${attempt})`);
    }
    if (attempt < attempts) await new Promise((r) => setTimeout(r, 5000 * attempt));
  }
  return null;
}

/** The same words, starting further along on every run, so a run cut short doesn't always miss the same brands. */
export function startingAt<T>(items: T[], turn: number, step: number): T[] {
  const from = items.length ? (turn * step) % items.length : 0;
  return [...items.slice(from), ...items.slice(0, from)];
}

export interface WatchResult { searched: number; answered: number; found: Map<string, string> }

/** Search word by word until the time is up, handing over what each search found straight away. */
export async function watch(keywords: string[], since: Date, ask: (keyword: string) => Promise<CrtEntry[] | null>, save: (domain: string, reason: string) => Promise<void>, timeLeft: () => boolean): Promise<WatchResult> {
  const result: WatchResult = { searched: 0, answered: 0, found: new Map() };
  for (const keyword of keywords) {
    if (!timeLeft() || result.found.size >= MAX_CANDIDATES) break;
    result.searched++;
    const entries = await ask(keyword);
    if (!entries) continue;
    result.answered++;
    for (const [domain, reason] of candidatesFrom(entries, since)) {
      if (result.found.has(domain) || result.found.size >= MAX_CANDIDATES) continue;
      await save(domain, reason);
      result.found.set(domain, reason);
    }
  }
  return result;
}

async function main() {
  const since = new Date(Date.now() - HOURS * 3600_000);
  const stop = Date.now() + MINUTES * 60_000;
  const store = DRY_RUN ? undefined : storeFromEnv();
  // Very short brand words ("sbi", "dhl") match huge numbers of names; watch them through longer forms.
  const keywords = [...new Set(BRANDS.map((b) => b.keyword).filter((k) => k.length >= 5).concat(["onlinesbi", "sbi-kyc", "sbikyc", "dhl-", "hdfc"]))];
  const { searched, answered, found } = await watch(
    startingAt(keywords, Math.floor(Date.now() / (12 * 3600_000)), 12),
    since,
    async (keyword) => {
      const entries = await search(keyword, 2);
      await new Promise((r) => setTimeout(r, 2000)); // be polite to crt.sh
      return entries;
    },
    async (domain, reason) => store?.addBlockCandidate({ domain, source: "ct_log", reason }),
    () => Date.now() < stop,
  );
  const coverage = `crt.sh answered ${answered} of ${searched} searches; ${keywords.length - searched} of ${keywords.length} brand words weren't reached this time.`;
  const md = [`## Certificate-log watch (last ${HOURS} h)`, "", `${found.size} new lookalike domain${found.size === 1 ? "" : "s"} ${store ? "queued for review" : "found (not saved)"}. ${coverage}`, "", ...[...found].slice(0, 50).map(([d, r]) => `- \`${d}\`: ${r}`), ""].join("\n");
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  if (answered < searched) console.log(`::warning::Certificate-log watch: ${coverage}`);
  if (!answered) throw new Error("crt.sh didn't answer any search, so nothing was checked.");
}

/**
 * Switched off on 2026-12-28, with the /business page: crt.sh kept failing, and the job ran out of time before it got here.
 * Kept, like the brand_watch and brand_alerts tables, for a version that doesn't need crt.sh.
 * Businesses that registered on /business: look for lookalikes of their own name and email them.
 */
export async function watchRegisteredBrands(store: Store, since: Date) {
  let brands: BrandWatch[] = [];
  try {
    brands = await store.verifiedBrands();
  } catch (error) {
    console.warn("Couldn't load registered brands:", (error as Error).message);
    return;
  }
  for (const brand of brands.filter((b) => b.label.length >= 4)) {
    const own: Brand[] = [{ name: brand.domain, keyword: brand.label, domains: [brand.domain] }];
    const found = candidatesFrom((await search(brand.label)) ?? [], since, own, "warning");
    for (const [lookalike, reason] of found) await store.addBrandAlert({ brand: brand.domain, lookalike, reason });
    await new Promise((r) => setTimeout(r, 2000));
  }
  await sendBrandAlerts(store, brands);
}

/** Email each business its new lookalikes (Resend, free 3,000 emails a month). Without RESEND_API_KEY they wait in the table. */
export function alertEmail(brand: string, alerts: BrandAlert[]): { subject: string; text: string } {
  const list = alerts.map((a) => `- ${a.lookalike.replace(/\./g, "[.]")}${a.reason ? `: ${a.reason}` : ""}`).join("\n");
  return {
    subject: `Trustek Shield: ${alerts.length} new lookalike site${alerts.length === 1 ? "" : "s"} for ${brand}`,
    text: `New HTTPS certificates were issued for sites that imitate ${brand}:\n\n${list}\n\nWhat to do: check each one, and if it copies your site, report it to the domain's registrar and hosting provider (their abuse contacts are in the WHOIS/RDAP record) and to https://cybercrime.gov.in. Warn your customers that you only use ${brand}.\n\nYou get these because ${brand} is registered at Trustek Shield's brand protection.`,
  };
}

async function sendBrandAlerts(store: Store, brands: BrandWatch[]) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.ALERT_FROM_EMAIL;
  const pending = await store.unnotifiedBrandAlerts();
  if (!pending.length) return;
  if (!key || !from) {
    console.log(`${pending.length} brand alerts waiting: set RESEND_API_KEY and ALERT_FROM_EMAIL to email them.`);
    return;
  }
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
    else console.warn(`Alert email for ${brand.domain} failed: HTTP ${response.status}`);
  }
}

if (process.argv[1]?.endsWith("ct-watch.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
