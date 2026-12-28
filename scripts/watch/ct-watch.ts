/**
 * Certificate-log watch. Every HTTPS site needs a certificate, and every certificate is published
 * in public Certificate Transparency logs, usually before the scam site is even shared.
 * This script searches the logs (via crt.sh) for new certificates whose names imitate the brands
 * in brands.ts and queues them for review in the blocklist (status "pending").
 *
 *   npx tsx scripts/watch/ct-watch.ts [--hours 6] [--dry-run]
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

async function search(keyword: string): Promise<CrtEntry[]> {
  const url = `https://crt.sh/?q=${encodeURIComponent(`%${keyword}%`)}&output=json&exclude=expired`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(90_000), headers: { "user-agent": "trustek-ct-watch" } });
      if (response.ok) return (await response.json()) as CrtEntry[];
      console.warn(`crt.sh ${keyword}: HTTP ${response.status} (attempt ${attempt})`);
    } catch (error) {
      console.warn(`crt.sh ${keyword}: ${(error as Error).message} (attempt ${attempt})`);
    }
    await new Promise((r) => setTimeout(r, 5000 * attempt));
  }
  return [];
}

async function main() {
  const since = new Date(Date.now() - HOURS * 3600_000);
  const store = DRY_RUN ? undefined : storeFromEnv();
  const all = new Map<string, string>();
  // Very short brand words ("sbi", "dhl") match huge numbers of names; watch them through longer forms.
  const keywords = [...new Set(BRANDS.map((b) => b.keyword).filter((k) => k.length >= 5).concat(["onlinesbi", "sbi-kyc", "sbikyc", "dhl-", "hdfc"]))];
  for (const keyword of keywords) {
    const entries = await search(keyword);
    for (const [domain, reason] of candidatesFrom(entries, since)) if (!all.has(domain)) all.set(domain, reason);
    await new Promise((r) => setTimeout(r, 2000)); // be polite to crt.sh
  }
  const candidates = [...all].slice(0, MAX_CANDIDATES);
  if (store) {
    for (const [domain, reason] of candidates) await store.addBlockCandidate({ domain, source: "ct_log", reason });
  }
  const md = [`## Certificate-log watch (last ${HOURS} h)`, "", `${candidates.length} new lookalike domain${candidates.length === 1 ? "" : "s"} ${store ? "queued for review" : "found (not saved)"}.`, "", ...candidates.slice(0, 50).map(([d, r]) => `- \`${d}\`: ${r}`), ""].join("\n");
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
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
    const found = candidatesFrom(await search(brand.label), since, own, "warning");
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
