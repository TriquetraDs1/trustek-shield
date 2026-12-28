/**
 * Read ordinary home pages for the page wording model, which otherwise learns what "real" looks like
 * from pages of about 2021, nearly all in English, and then takes other languages for scams.
 *
 *   npx tsx scripts/train/page/real-pages.ts <indian-sites.json> <data folder>/real/india.jsonl [--count 9000]
 *   npx tsx scripts/train/page/real-pages.ts world <data folder>/real/world.jsonl [--count 20000]
 *
 * "world" takes popular sites from Chrome's list, whatever their language. The Indian list takes sites from a saved Indian sites scan (scripts/agent/india). Leaves out scam-list addresses,
 * betting sites, sites the scan flagged for something other than guesses, and one site in five, which
 * heldOut keeps aside to test on (scripts/eval/whole-check.ts). Only the title and visible text are kept.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { DESKTOP_UA, visibleText } from "../../../supabase/functions/_shared/scan/checks/page.ts";
import type { SiteScan } from "../../../supabase/functions/_shared/store.ts";
import { gamblingName } from "../../agent/collect.ts";
import { arg } from "../../lib/env-store.ts";
import { TOP_SITES, topSites } from "../../lib/top-sites.ts";

/** One site in five, always the same ones, is never trained on. */
export function heldOut(host: string): boolean {
  let hash = 0;
  for (const c of host) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) >>> 0;
  return hash % 5 === 0;
}

/** The Indian list includes betting and lottery sites, which aren't examples of a normal page. */
export const BETTING = /\b(rummy|satta|matka|togel|judi|gacor|casino|bett?ing|lottery|jackpot|teen ?patti|slots?|aviator|colou?r (prediction|trading)|1xbet|(jalwa|jai|tiranga|91) ?club)\b/i;
/** Signs that a site may really be a scam, whatever else it says. */
const SERIOUS = ["brand-login", "offsite-form", "lookalike", "obfuscated-code"];

/** Cutting text can split an emoji in half, which Python refuses to read. */
const wellFormed = (text: string) => Buffer.from(text).toString();

async function readPage(host: string): Promise<{ host: string; title: string; text: string } | null> {
  const response = await fetch(`https://${host}/`, { headers: { "user-agent": DESKTOP_UA, accept: "text/html" }, signal: AbortSignal.timeout(12000) });
  if (response.status !== 200 || !/html/i.test(response.headers.get("content-type") ?? "")) return null;
  const html = (await response.text()).slice(0, 1_500_000);
  const title = visibleText(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  const text = visibleText(html).slice(0, 6000);
  return BETTING.test(`${host.replace(/[^a-z0-9]/g, " ")} ${title} ${text.slice(0, 1500)}`) ? null : { host, title: wellFormed(title), text: wellFormed(text) };
}

/** Popular sites from around the world. */
async function worldSites(): Promise<string[]> {
  const response = await fetch(TOP_SITES, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw new Error(`Chrome's list: HTTP ${response.status}`);
  return topSites(new Uint8Array(await response.arrayBuffer())).map((site) => new URL(site).hostname).filter((host) => !heldOut(host.replace(/^www\./, "")) && !gamblingName(host));
}

function indianSites(from: string): string[] {
  const saved = JSON.parse(readFileSync(from, "utf8")) as { rows?: SiteScan[] } | SiteScan[];
  return (Array.isArray(saved) ? saved : saved.rows ?? [])
    .filter((r) => r.kind !== "scam_list" && (r.http_status ?? 200) < 400 && !heldOut(r.host) && !SERIOUS.some((id) => ["danger", "warning"].includes(r.signals?.[id])))
    .map((r) => r.host);
}

async function main() {
  const [from, to] = process.argv.slice(2);
  const hosts = from === "world" ? await worldSites() : indianSites(from);
  const rows = hosts.map((host) => [Math.random(), host] as const)
    .sort((a, b) => a[0] - b[0])
    .slice(0, Number(arg("count", "9000")));
  const pages: string[] = [];
  const stop = Date.now() + 8 * 60e3; // A few slow sites shouldn't hold up the rest
  let next = 0;
  const work = Promise.all(Array.from({ length: 48 }, async () => {
    while (next < rows.length && Date.now() < stop) {
      const page = await readPage(rows[next++][1]).catch(() => null);
      if (next % 1000 === 0) console.log(`${next} tried, ${pages.length} read`);
      if (page) pages.push(JSON.stringify(page));
    }
  }));
  await Promise.race([work, new Promise((r) => setTimeout(r, 9 * 60e3))]);
  // Slow name lookups once stalled nearly every request, and the model was trained without these pages.
  if (pages.length < Math.min(rows.length, 1000) / 3) throw new Error(`Only ${pages.length} of ${rows.length} pages could be read.`);
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, `${pages.join("\n")}\n`);
  console.log(`Read ${pages.length.toLocaleString("en-US")} of ${rows.length.toLocaleString("en-US")} pages.`);
  process.exit(0);
}

if (process.argv[1]?.endsWith("real-pages.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
