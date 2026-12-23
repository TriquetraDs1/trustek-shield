/** What counts as an Indian site, and how the 50,000 are spread over different kinds of site. */
import { BRANDS } from "../../../supabase/functions/_shared/scan/brands.ts";
import { parseTarget } from "../../../supabase/functions/_shared/scan/url.ts";

/** "general" is everything else: mostly small businesses, plus services, blogs and apps. */
export type SiteKind = "bank" | "government" | "education" | "organisation" | "news" | "shop" | "general" | "free_hosted" | "scam_list";

export interface Candidate {
  host: string;
  url: string;
  kind: SiteKind;
  source: "chrome-india" | "phishing-database";
  /** The address alone doesn't show the site is Indian, so the page has to. */
  needsProof: boolean;
}

/**
 * How many of each kind to try. More than 50,000 in all, because some sites don't answer (many
 * government sites block visitors from abroad) and some turn out not to be Indian.
 */
export const QUOTAS: Record<SiteKind, number> = {
  bank: 2_000,
  government: 11_000,
  education: 9_000,
  organisation: 3_000,
  news: 5_000,
  shop: 7_000,
  general: 30_000,
  free_hosted: 6_000,
  scam_list: 3_000,
};

/** Of the "general" kind, how many .com and other addresses to try on top; each page must prove it's Indian. */
export const GENERAL_NEEDING_PROOF = 15_000;

/** .in and the Indian-language endings (.भारत, .இந்தியா and so on). */
const INDIAN_ENDING = /\.(in|xn--(h2brj9c|h2breg3eve|h2brj9c8c|gecrj9c|s9brj9c|45brj9c|45br5cyl|xkc2dl3a5ee0h|fpcrj9c3d|mgbbh1a|mgbbh1a71e|mgbgu82a|3hcrj9c|2scrj9c|rvc1e0am3e))$/;
/** Companies outside India that use .in to spell a word (linkedin's lnkd.in, for example). */
const NOT_INDIAN = /(^|\.)(lnkd|link|plug|log|sign|check|drop|jo)\.in$/;
const NEWS = /news|samachar|khabar|patrika|times|bhaskar|jagran|express|herald|media|varta|chronicle|tribune|journal/;
const SHOP = /shop|store|mart\b|kart|bazaa?r|fashion|saree|jewel|boutique|buy|deals/;
/** Left out: not something to keep a list of. */
const ADULT = /porn|xxx|sex|xnxx|xvideo|desi(bf|mms|tube)|hentai|escort|nude|camgirl|erotic|fsi|masala(board|desi)/;
const INDIAN_BRANDS = BRANDS.slice(BRANDS.findIndex((b) => b.keyword === "onlinesbi")).map((b) => b.keyword).filter((k) => k.length >= 5);
const INDIAN_SCAM_WORDS = new RegExp(`${INDIAN_BRANDS.join("|")}|aadhaa?r|pmkisan|pm-kisan|bhim-?upi|ekyc-|sbi-?(kyc|card|yono|bank|reward)|yono|parivahan|echallan|e-challan|fastag|bharat|jio-?(offer|mart|recharge)|airtel`);

export const isIndianEnding = (host: string) => INDIAN_ENDING.test(host) && !NOT_INDIAN.test(host);

/** Sort one address into a kind, or null when it isn't one we want. */
export function classify(origin: string, onlyInIndia: (host: string) => boolean): Candidate | null {
  let target;
  try {
    target = parseTarget(origin);
  } catch {
    return null;
  }
  if (target.isIp) return null;
  const host = target.hostname.replace(/^www\./, "");
  if (ADULT.test(host)) return null;
  const indian = isIndianEnding(host);
  if (!indian && !onlyInIndia(host)) return null;
  const make = (kind: SiteKind): Candidate => ({ host, url: `${target.url.protocol}//${target.hostname}/`, kind, source: "chrome-india", needsProof: !indian || target.platform !== null });
  const suffix = target.publicSuffix ?? "";
  if (target.platform) return make("free_hosted");
  if (suffix === "bank.in") return make("bank");
  if (/^(gov|nic|mil)\.in$/.test(suffix) || /\.nic\.in$|^nic\.in$/.test(host)) return make("government");
  if (/^(ac|edu|res)\.in$/.test(suffix)) return make("education");
  if (suffix === "org.in") return make("organisation");
  if (NEWS.test(target.domainLabel ?? "")) return make("news");
  if (SHOP.test(target.domainLabel ?? "")) return make("shop");
  return make("general");
}

/** A listed scam address aimed at people in India: an Indian ending, or an Indian bank, app or scheme in its name. */
export function indianScam(line: string): Candidate | null {
  try {
    const target = parseTarget(line);
    const host = target.hostname.replace(/^www\./, "");
    if (target.isIp || ADULT.test(host) || !(isIndianEnding(host) || INDIAN_SCAM_WORDS.test(host))) return null;
    return { host, url: line.includes("://") ? line : `https://${host}/`, kind: "scam_list", source: "phishing-database", needsProof: false };
  } catch {
    return null;
  }
}

/**
 * Does the page itself look Indian? The word "India" alone isn't enough: it is in every country menu.
 * Looks for an Indian phone number, rupee prices, a GST number, Indian scripts or an Indian locale.
 */
export function looksIndian(html: string): boolean {
  if (/\+91[\s().-]*\d|\b(tel:|wa\.me\/)\+?91\d{10}\b|₹|&#8377;|&#x20b9;|\bGSTIN\b|"INR"|Asia\/Kolkata/i.test(html)) return true;
  if (/<html[^>]+lang\s*=\s*["']?(en-in|hi|mr|gu|pa|ta|te|kn|ml|or|as)\b/i.test(html)) return true;
  if (/og:locale["'][^>]+(en|hi|mr|gu|pa|bn|ta|te|kn|ml)_IN/i.test(html)) return true;
  if (/<title[^>]*>[^<]*\bIndian?\b/i.test(html)) return true;
  // Devanagari to Malayalam, except Bengali, which Bangladesh also uses.
  return (html.match(/[\u0900-\u097F\u0A00-\u0D7F]/g)?.length ?? 0) >= 20;
}
