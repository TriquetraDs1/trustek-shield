import { gunzipSync } from "node:zlib";
import { extractArticle } from "../../../supabase/functions/_shared/news/extract.ts";
import { establishedOutlet, factChecker } from "../../../supabase/functions/_shared/news/sources.ts";
import { registrableDomainOf } from "../../../supabase/functions/_shared/scan/url.ts";
import type { Kind, SourceClass } from "./types.ts";

/**
 * Where the researcher looks. Only publishers named here (or in News check's lists) count as evidence,
 * so a page someone sets up to plant a false report is never read.
 */
const UA = "Mozilla/5.0 (compatible; trustek-scam-research)";

/** Regulators and government sites whose own warning is enough to confirm a kind of scam. */
const OFFICIAL_HOSTS = /(^|\.)(rbi\.org\.in|sebi\.gov\.in|npci\.org\.in|[a-z0-9-]+\.gov\.in|[a-z0-9-]+\.nic\.in)$/;

/** Indian outlets that cover cyber fraud and aren't in News check's list. */
const EXTRA_OUTLETS: Record<string, string> = {
  "the420.in": "The420",
  "medianama.com": "MediaNama",
  "tribuneindia.com": "The Tribune",
  "etvbharat.com": "ETV Bharat",
  "freepressjournal.in": "Free Press Journal",
  "thestatesman.com": "The Statesman",
  "asianetnews.com": "Asianet Newsable",
  "outlookmoney.com": "Outlook Money",
  "indiatvnews.com": "India TV",
  "telegraphindia.com": "The Telegraph",
  "newkerala.com": "NewKerala (IANS)",
  "digit.in": "Digit",
  "thedailyjagran.com": "The Daily Jagran",
  "greaterkashmir.com": "Greater Kashmir",
  "newsx.com": "NewsX",
  "newsmeter.in": "NewsMeter",
  "telanganatoday.com": "Telangana Today",
  "factcrescendo.com": "Fact Crescendo",
  "myfactree.org": "Fact Crescendo",
};

export function publisherOf(url: string): { publisher: string; sourceClass: SourceClass } | null {
  let host: string;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
  // Akashvani (newsonair.gov.in) is a broadcaster relaying others, so it counts as news.
  if (host.endsWith("newsonair.gov.in")) return { publisher: "Akashvani News", sourceClass: "news" };
  if (host.endsWith("ddnews.gov.in")) return { publisher: "DD News", sourceClass: "news" };
  if (OFFICIAL_HOSTS.test(host)) return { publisher: host, sourceClass: "official" };
  const domain = registrableDomainOf(url);
  const checker = factChecker(domain);
  if (checker) return { publisher: checker.name, sourceClass: "fact-check" };
  const outlet = establishedOutlet(domain)?.name ?? (domain ? EXTRA_OUTLETS[domain] : undefined);
  return outlet ? { publisher: outlet, sourceClass: "news" } : null;
}

/** Words a report must contain before it can count towards a kind, whatever the model says. */
export const KIND_WORDS: Record<Kind, RegExp> = {
  "kyc-update": /\b(kyc|pan|aadhaa?r|yono)\b/i,
  "electricity-bill": /\b(electricity|power (supply|bill|connection)|discom)\b/i,
  "gas-bill": /\b(png|lpg|gas (connection|bill|agency|supply|cylinder))\b/i,
  parcel: /\b(parcel|courier|package|india post|delivery)\b/i,
  "digital-arrest": /\b(digital(ly)? arrest\w*|fake (police|cbi|ed|customs))\b/i,
  "job-task": /\b((prepaid|online|simple|completed?|each|rating|review) tasks?|tasks? (scam|fraud)|part[- ]time|work[- ]from[- ]home|(online|remote|telegram|whatsapp) jobs?)\b/i,
  investment: /\b(trading|invest\w*|stock|ipo|crypto\w*|forex)\b/i,
  loan: /\bloans?\b/i,
  "prize-refund": /\b(prize|lottery|cashback|refund|reward|lucky draw|gift)\b/i,
  "upi-receive": /\b(qr code|upi pin|collect request|scan)\b/i,
  "traffic-challan": /\b(challan|rto|parivahan)\b/i,
  apk: /\b((apk|malicious app|fake app)s?|(wedding|whatsapp) invit\w* (scam|fraud|trap)|(fake|digital) wedding (invit\w*|cards?))\b/i,
  sextortion: /\b(sextortion|nude|obscene|intimate|blackmail\w*)\b/i,
  "popup-virus": /\b(pop-?ups?|tech support|virus)\b/i,
  "customer-care": /\b(customer (care|support|service)|helpline|screen[- ]shar\w*|anydesk)\b/i,
  "call-forwarding": /\b(call[- ]forward\w*|ussd)\b/i,
  "whatsapp-takeover": /\b(ghostpairing|pairing code|linked devices?|whatsapp (account )?(hijack\w*|takeover|hack\w*))\b/i,
  "sim-block": /\b(e-?sim|trai|sim[- ]?(swap\w*|block\w*|upgrade|deactivat\w*)|sim (card )?(will be |is |being )?(block|deactivat|disconnect)\w*)\b/i,
  "govt-scheme": /\b(scheme|subsidy|yojana|pension|pay commission|government (benefit|bonus))\b/i,
  "voter-id": /\b(voter|electoral roll|booth level|epic)\b/i,
  "boss-scam": /\b(boss|ceo|managing director|impersonat\w* (senior|executive))\b/i,
  "voice-clone": /\b(voice|deepfakes?|clon(ed|ing))\b/i,
  "fake-shop": /\b(shopping|shoppers?|e-?commerce|online store|festive (sale|deal|offer)s?)\b/i,
  "travel-booking": /\b(hotel|booking|travel|yatra|pilgrim\w*|ticket|helicopter)\b/i,
  "mule-account": /\b(mule account holders?|(rent\w*|sold|selling|sell|lend\w*)( out)?( \w+){0,2} (bank )?accounts?)\b/i,
  romance: /\b(matrimon\w*|dating|romance|friendship)\b/i,
};

export const kindsIn = (text: string) => (Object.keys(KIND_WORDS) as Kind[]).filter((kind) => KIND_WORDS[kind].test(text));

export interface Lead {
  url: string;
  title: string;
  /** From feeds that carry the whole article. */
  text?: string;
  /** The feed's date, when it gives one. */
  published?: string | null;
}

const SCAM_TITLE = /\b(scams?|fraud\w*|cyber[- ]?(crim\w*|crooks?|cheat\w*|cons?)|dup(ed|es|ing)|cheat\w*|fake|phish\w*|apk|digital arrest|sextortion|mules?|impersonat\w*|swindl\w*|conned|fraudsters?)\b/i;

/** Company, tax and court cases, and hacking news: frauds, but not ones that reach people's phones. */
const NOT_ON_THE_PUBLIC = /\b(bank (loan )?fraud|i?gst|enforcement directorate|ED (raids?|attach\w*|arrests?|files?)|money laundering|exams?|recruitment (scam|board|racket)|turn approver|cbi court|parliament|rajya sabha|lok sabha|opposition|age (proof|certificate)|cyber[- ]?(attacks?|defen[cs]e|security)|ransomware|data breach|cheque|AI (agents?|labs?|models?)|scholarship scam|land scam|own (firm|company)|fake (degrees?|certificates?|currency|notes?|passports?|liquor|medicines?|encounter))\b/i;

const GDELT_QUERIES = [
  `("cyber fraud" OR "online fraud" OR "cyber criminals" OR scam) sourcecountry:IN sourcelang:english`,
  `("digital arrest" OR "fake app" OR apk OR phishing OR "screen sharing" OR "mule accounts") sourcecountry:IN sourcelang:english`,
];

/** Feeds the publishers offer for reading. A dead one is reported and skipped. */
const FEEDS = [
  "https://rbi.org.in/pressreleases_rss.xml",
  "https://www.sebi.gov.in/sebirss.xml",
  "https://the420.in/feed/",
  // A site's main feed only reaches back a day or two. Its cyber crime section goes back weeks.
  "https://the420.in/tag/cyber-fraud/feed/",
  "https://the420.in/tag/cybercrime/feed/",
  "https://the420.in/tag/digital-arrest/feed/",
  "https://www.medianama.com/tag/cyber-fraud/feed/",
  "https://www.medianama.com/tag/online-fraud/feed/",
  "https://telanganatoday.com/tag/cyber-fraud/feed",
  "https://telanganatoday.com/tag/cyber-crime/feed",
  "https://www.newsx.com/tag/cyber-fraud/feed/",
  "https://www.greaterkashmir.com/tag/cyber-fraud/feed/",
  "https://english.factcrescendo.com/tag/scam/feed/",
  "https://factly.in/tag/scam/feed/",
  "https://www.medianama.com/feed/",
  "https://www.thehindu.com/sci-tech/technology/feeder/default.rss",
  "https://www.thehindu.com/news/cities/feeder/default.rss",
  "https://www.thehindu.com/news/national/feeder/default.rss",
  "https://feeds.feedburner.com/ndtvnews-india-news",
  "https://feeds.feedburner.com/ndtvnews-cities-news",
  "https://www.hindustantimes.com/feeds/rss/cities/rssfeed.xml",
  "https://www.hindustantimes.com/feeds/rss/india-news/rssfeed.xml",
  "https://www.indiatoday.in/rss/1206514",
  "https://www.deccanherald.com/stories.rss",
  "https://www.freepressjournal.in/stories.rss",
  "https://www.business-standard.com/rss/finance/personal-finance-10313.rss",
  "https://www.livemint.com/rss/money",
  "https://theprint.in/category/india/feed/",
  "https://telanganatoday.com/feed",
  "https://www.greaterkashmir.com/feed/",
  "https://www.newsx.com/feed/",
  "https://newsmeter.in/feed",
  "https://www.boomlive.in/feed",
  "https://factly.in/feed/",
  "https://newschecker.in/feed",
  "https://english.factcrescendo.com/feed/",
];

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function get(url: string, timeout = 30_000): Promise<string> {
  const response = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  return new TextDecoder().decode(bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes);
}

const unescape = (text: string) =>
  text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ").replace(/&#8217;|&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

/** Items in an RSS or Atom feed. */
export function feedItems(xml: string): Lead[] {
  return [...xml.matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/g)].flatMap(([block]) => {
    const title = unescape(block.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] ?? "");
    const url = unescape(block.match(/<link[^>]*>([^<]*(?:<!\[CDATA\[[\s\S]*?\]\]>)?)<\/link>/)?.[1] ?? "") || (block.match(/<link[^>]+href="([^"]+)"/)?.[1] ?? "");
    const whole = block.match(/<content:encoded>([\s\S]*?)<\/content:encoded>/)?.[1];
    const text = whole ? unescape(whole.replace(/<\/p>/g, "\n")) : "";
    const published = block.match(/<(?:pubDate|published)>([^<]+)</)?.[1] ?? null;
    return title && url ? [{ title, url, ...(published ? { published } : {}), ...(text.length > 800 ? { text } : {}) }] : [];
  });
}

/** Whether a feed item is from the last few days. Items without a readable date stay. */
export function recent(published: string | null | undefined, days: number, now = Date.now()): boolean {
  const at = Date.parse(published ?? "");
  return Number.isNaN(at) || now - at <= days * 864e5;
}

/** Recent scam reports from the publishers above. The GDELT Project (https://www.gdeltproject.org/) is free for any use. */
export async function findLeads(days: number, notes: string[]): Promise<Lead[]> {
  const leads: Lead[] = [];
  const feeds = FEEDS.map(async (feed) => {
    try {
      const items = feedItems(await get(feed));
      if (!items.length) notes.push(`${feed}: no items`);
      if (process.argv.includes("--list")) console.log(`${feed}: ${items.length} items, ${items.filter((i) => recent(i.published, days)).length} recent, ${chooseLeads(items.filter((i) => recent(i.published, days)), 99).length} about scams`);
      leads.push(...items);
    } catch (error) {
      notes.push(`${feed}: ${(error as Error).message}`);
    }
  });
  for (const query of GDELT_QUERIES) {
    const params = new URLSearchParams({ query, mode: "artlist", format: "json", maxrecords: "250", sort: "datedesc", timespan: `${days}d` });
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const raw = await get(`https://api.gdeltproject.org/api/v2/doc/doc?${params}`, 20_000);
        leads.push(...((JSON.parse(raw) as { articles?: Lead[] }).articles ?? []).map(({ url, title }) => ({ url, title })));
        break;
      } catch (error) {
        if (attempt === 2) notes.push(`GDELT search: ${(error as Error).message.slice(0, 100)}`);
      }
      await pause(6000); // GDELT asks for at most one search every five seconds.
    }
    await pause(6000);
  }
  await Promise.all(feeds);
  return leads.filter((lead) => recent(lead.published, days));
}

/** Pick reports to read: allowed publishers only, one per story, spread over kinds and publishers. */
export function chooseLeads(leads: Lead[], max: number): Lead[] {
  const seenTitles = new Set<string>();
  const usable = leads.filter((lead) => {
    const key = lead.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 60);
    if (!SCAM_TITLE.test(lead.title) || NOT_ON_THE_PUBLIC.test(lead.title) || !publisherOf(lead.url) || seenTitles.has(key)) return false;
    seenTitles.add(key);
    return true;
  });
  const used: Record<string, number> = {};
  const order = usable.map((lead) => {
    const kind = kindsIn(lead.title).at(0) ?? "other";
    const publisher = publisherOf(lead.url)!.publisher;
    const rank = (used[kind] = (used[kind] ?? 0) + 1) + (used[publisher] = (used[publisher] ?? 0) + 1) / 2 + (kind === "other" ? 1 : 0);
    return { lead, rank };
  });
  return order.sort((a, b) => a.rank - b.rank).slice(0, max).map((o) => o.lead);
}

const robots = new Map<string, Promise<string[]>>();

/** Paths a site asks every crawler to stay away from. */
export function disallowed(robotsTxt: string): string[] {
  const paths: string[] = [];
  let applies = false;
  let inAgents = false;
  for (const line of robotsTxt.split(/\r?\n/)) {
    const [, field, value] = line.replace(/#.*/, "").match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i) ?? [];
    if (!field) continue;
    if (/^user-agent$/i.test(field)) {
      applies = (inAgents && applies) || value === "*";
      inAgents = true;
    } else {
      inAgents = false;
      if (applies && /^disallow$/i.test(field) && value) paths.push(value);
    }
  }
  return paths;
}

async function allowed(url: string): Promise<boolean> {
  const { origin, pathname } = new URL(url);
  if (!robots.has(origin)) robots.set(origin, get(`${origin}/robots.txt`, 10_000).then(disallowed, () => []));
  return !(await robots.get(origin)!).some((rule) => {
    const pattern = rule.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$");
    return new RegExp(`^${pattern}`).test(pathname);
  });
}

export interface Page extends Lead {
  published: string | null;
  text: string;
}

/** Read one report. Null when the site doesn't want it read, or there's no article text. */
export async function readReport(lead: Lead): Promise<Page | null> {
  if (!publisherOf(lead.url)) return null;
  if (lead.text) return { url: lead.url, title: lead.title, published: lead.published ?? null, text: `${lead.title}\n${lead.text}` };
  if (!(await allowed(lead.url))) return null;
  const article = extractArticle(await get(lead.url), lead.url);
  const text = `${article.title || lead.title}\n${article.body}`.replace(/[ \t]+/g, " ");
  return text.length < 400 ? null : { url: lead.url, title: article.title || lead.title, published: article.published, text };
}
