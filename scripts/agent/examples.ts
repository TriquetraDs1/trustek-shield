/**
 * Load Trustek's own scam examples into the database: the messages in data/scam-messages into
 * scam_messages, and the addresses in data/scam-links.tsv into known_scams.
 *
 *   npx tsx scripts/agent/examples.ts [--dry-run]
 *
 * Runs after every deploy and every day, so the addresses don't expire with the ones public lists drop.
 * Running it again changes nothing.
 */
import { readFileSync } from "node:fs";
import { chosenName } from "../../supabase/functions/_shared/scan/checks/known-scams.ts";
import { isOfficial } from "../../supabase/functions/_shared/scan/checks/lookalike.ts";
import { parseTarget } from "../../supabase/functions/_shared/scan/url.ts";
import { EXAMPLE_KINDS, exampleWords } from "../../supabase/functions/_shared/message/examples.ts";
import type { ListedScam, ScamMessage } from "../../supabase/functions/_shared/store.ts";
import { storeFromEnv } from "../lib/env-store.ts";

/** Scam sites are dropped and their names sold on, so addresses stop being loaded this long after they were checked. */
const LINKS_KEEP_DAYS = 180;

const read = (file: string) => readFileSync(new URL(`../../data/${file}`, import.meta.url), "utf8").split("\n");
const rowsOf = (lines: string[]) => lines.filter((l) => l && !l.startsWith("#")).map((l) => l.split("\t"));

/** Messages from one file. Ones that differ only in links and numbers count once. */
export function readMessages(origin: ScamMessage["origin"]): ScamMessage[] {
  const byWords = new Map<string, ScamMessage>();
  for (const [kind, , lang, message] of rowsOf(read(`scam-messages/${origin}.tsv`))) {
    if (!EXAMPLE_KINDS[kind] || !message) throw new Error(`Unknown type or empty message in ${origin}.tsv: ${kind}`);
    const words = exampleWords(message);
    if (words && !byWords.has(words)) byWords.set(words, { words, kind, lang, origin, message });
  }
  return [...byWords.values()];
}

export function allMessages(): ScamMessage[] {
  const reported = readMessages("reported");
  const known = new Set(reported.map((m) => m.words));
  return [...reported, ...readMessages("written").filter((m) => !known.has(m.words))];
}

export function readLinks(now = new Date()): ListedScam[] {
  const lines = read("scam-links.tsv");
  const checked = Date.parse(lines.find((l) => l.startsWith("# checked: "))?.slice(11) ?? "");
  if (Number.isNaN(checked)) throw new Error("scam-links.tsv needs a '# checked: YYYY-MM-DD' line.");
  if (now.getTime() - checked > LINKS_KEEP_DAYS * 864e5) return [];
  return rowsOf(lines).map(([type, address, source]) => {
    const target = parseTarget(address.replace(/\[\.\]/g, "."));
    if (isOfficial(target.registrableDomain) && !target.platform) throw new Error(`${address} is a brand's own site.`);
    return { host: target.hostname.replace(/^www\./, ""), name: chosenName(target), source, category: type === "fake-trading" ? "fraud" : "phishing" };
  });
}

async function main() {
  const messages = allMessages();
  const links = readLinks();
  const reported = messages.filter((m) => m.origin === "reported").length;
  console.log(`${messages.length} example messages (${reported} reported, ${messages.length - reported} written by us) and ${links.length} reported addresses`);
  if (process.argv.includes("--dry-run")) return;
  const store = storeFromEnv();
  if (!store) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or use --dry-run.");
  await store.replaceScamMessages(messages);
  if (links.length) await store.listKnownScams(links);
  console.log("Saved.");
}

if (process.argv[1]?.endsWith("examples.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
