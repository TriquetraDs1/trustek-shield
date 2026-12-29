/**
 * Trustek's own index of recent headlines, so "who else reports this?" doesn't depend on GDELT's search,
 * which often times out. A background job (scripts/sync/headlines.ts) copies headlines from GDELT's free
 * article files into the headlines table; this file decides which to keep and when two headlines tell the same story.
 */
import { registrableDomainOf } from "../scan/url.ts";
import type { Store } from "../store.ts";
import { COMMON, FAIRLY_COMMON, VERY_COMMON } from "./common-words.ts";
import type { CoverageArticle } from "./coverage.ts";
import { differentPlaces } from "./places.ts";
import { establishedOutlet } from "./sources.ts";

/** One line of a GDELT article file. */
export interface FeedArticle {
  url: string;
  title: string;
  lang: string;
  date: string;
}

export interface Headline {
  url: string;
  domain: string;
  title: string;
  lang: string;
  seen: string;
  /** Shortened content words, used to find it again. */
  words: string[];
}

/** How many days of headlines are kept. */
export const HEADLINE_DAYS = 14;

/** Working newsrooms worth counting besides the established outlets and .in sites. */
const OTHER_NEWSROOMS = new Set(
  ("navabharat.com oneindia.com rediff.com newsx.com indiatvnews.com orissapost.com dailypioneer.com indiablooms.com openthemagazine.com " +
    "barandbench.com asianage.com morungexpress.com dailyexcelsior.com theshillongtimes.com sentinelassam.com thehitavada.com mangalorean.com siasat.com " +
    "telanganatoday.com thenewsminute.com patrika.com wionews.com cnbctv18.com gulfnews.com lokmat.com prabhatkhabar.com " +
    "dnaindia.com firstpost.com punjabkesari.com cbc.ca abc.net.au nypost.com latimes.com cbsnews.com nbcnews.com foxnews.com sky.com independent.co.uk").split(" "),
);

const STOP = new Set(
  ("the and but for with from that this these those was were are been being has have had will would can could should may might not about into over " +
    "after before under again says said say report reports according news latest breaking video videos watch read today now here there what when where who " +
    "why how all any some such only own same other its his her their our your you they she him new more most than out off back first live update updates top " +
    "amid key day days year years week time know check photos pics details full list india indian forwarded received share everyone " +
    "के की का में है से को और पर ने हैं भी यह इस कि एक हो था थी थे तो ही कर लिए साथ बाद नहीं क्या गया").split(" "),
);

/** "Story - Moneycontrol.com" and "Story | BBC News" end in the outlet's name, not the story. */
const withoutOutlet = (title: string) => title.replace(/\s*[-|–]\s+[^-|–]{2,40}$/, "");

/** Content words cut to six letters, so "announces" and "announced" count as the same word. */
export function headlineWords(title: string): string[] {
  const words = withoutOutlet(title).toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu) ?? [];
  return [...new Set(words.filter((w) => w.length >= 3 && !STOP.has(w)).map((w) => w.slice(0, 6)))].slice(0, 24);
}

/** Pages that carry the same words every day, whatever happened: share prices, horoscopes, lottery results. */
const STANDING_PAGE = /\b(share|stock) price|top (losers|gainers)|horoscope|rashifal|राशिफल|lottery result|(gold|silver|petrol|diesel) (rate|price)s? today/i;

/** The headline to save, or null when it isn't one Trustek counts. */
export function toHeadline(article: FeedArticle): Headline | null {
  if (article.lang !== "en" && article.lang !== "hi") return null;
  const title = article.title?.replace(/\s+/g, " ").trim() ?? "";
  const domain = registrableDomainOf(article.url);
  if (!domain || !/^https?:\/\//.test(article.url) || article.url.length > 600 || STANDING_PAGE.test(title)) return null;
  if (!establishedOutlet(domain) && !domain.endsWith(".in") && !OTHER_NEWSROOMS.has(domain)) return null;
  const words = headlineWords(title);
  if (words.length < 3) return null;
  return { url: article.url, domain, title: title.slice(0, 300), lang: article.lang, seen: article.date, words };
}

/** Fewest shared words that can count as the same story, for the database's first pass. */
export const MIN_SHARED = 3;
/** Share of the story's words a headline must have. Less when an established outlet published it: that isn't likely to be a twisted copy. */
const COVERED = { anyone: 0.65, trusted: 0.4 };
/** In a claim this short, a missing word is the whole story: "Prime Minister Modi arrested" isn't "Prime Minister Modi visits Varanasi". */
const SHORT_STORY = 5;

/**
 * Whether a headline reports this story: at least 5 shared words, or 4 making up 45% of the shorter
 * one, or 3 making up 60%. It must also cover most of what the story says, because made-up claims are
 * often a true story with something added ("... arrested at the mine for carrying a gun"), or a famous
 * name with something made up. Of 132 such claims, tried against 123,000 real headlines, one matched and none looked widely reported.
 */
export function sameStory(story: string[], headline: string[], from: keyof typeof COVERED = "anyone"): boolean {
  const other = new Set(headline);
  const shared = story.filter((w) => other.has(w)).length;
  const shorter = Math.min(story.length, headline.length);
  if (shorter < 4 || shared / story.length < COVERED[from]) return false;
  if (from === "anyone" && story.length <= SHORT_STORY && shared < story.length) return false;
  const share = shared / shorter;
  return shared >= 5 || (shared === 4 && share >= 0.45) || (shared === MIN_SHARED && share >= 0.6);
}

/** How much sharing a word says about two headlines, by how common it is: about the log of 1 in how many have it. */
const WEIGHTS = new Map<string, number>();
for (const [words, weight] of [[VERY_COMMON, 4], [COMMON, 5], [FAIRLY_COMMON, 6]] as const) for (const w of words.split(" ")) WEIGHTS.set(w, weight);
const RARE_WORD = 7.5;
/** Shared words must add up to this: "police, arrest, man, lakh, fraud" is 21, "Coimbatore, severed, head, lake" is 26. */
const SAME_EVENT = 24;
/** Added when both give the same exact figure ("47%", "4.5 kg", "1,331 licences"). Years and round numbers don't count. */
const SAME_FIGURE = 4;
/** Taken off for naming different places, and for different sums of money. */
const OTHER_PLACE = 10;
const OTHER_SUM = 5;

const UNITS: Record<string, string> = { k: "thousand", thousand: "thousand", हजार: "thousand", lakh: "lakh", lakhs: "lakh", lac: "lakh", लाख: "lakh", crore: "crore", crores: "crore", cr: "crore", करोड़: "crore", million: "million", billion: "billion" };
const sums = (text: string) =>
  [...text.normalize("NFC").toLowerCase().matchAll(/(\d[\d,]*(?:\.\d+)?)[\s-]*(k|thousand|lakhs?|lac|crores?|cr|million|billion|हजार|लाख|करोड़)(?![\p{L}\p{M}])/gu)].map((m) => ({ amount: Number(m[1].replace(/,/g, "")), unit: UNITS[m[2]] }));

/** Whether both name sums of money and no two are about the same: "₹6 lakh" and "₹25 lakh". */
function differentSums(a: string, b: string): boolean {
  const [x, y] = [sums(a), sums(b)];
  return x.length > 0 && y.length > 0 && !x.some((p) => y.some((q) => p.unit !== q.unit || Math.abs(p.amount - q.amount) <= Math.max(p.amount, q.amount) * 0.1));
}

const exactFigures = (text: string) =>
  (text.match(/(?<![\p{L}\d.,])\d[\d,]*(?:\.\d+)?(?![\d\p{L}])/gu) ?? []).map((n) => n.replace(/[,.]+$/, "").replace(/,/g, "")).filter((n) => /^\d*[1-9]\d*(\.\d+)?$/.test(n) && n.length >= 2 && !/^(19|20)\d\d$|^\d0+$/.test(n));

/**
 * Whether two headlines that share words are about one event, not one kind of event: "Man duped of ₹6 lakh in
 * Ludhiana" and "Man duped of ₹25 lakh in Pune" share most of their words.
 */
export function sameEvent(a: string, b: string): boolean {
  const other = new Set(headlineWords(b));
  const shared = headlineWords(a).filter((w) => other.has(w)).reduce((sum, w) => sum + (WEIGHTS.get(w) ?? RARE_WORD), 0);
  const figures = exactFigures(b);
  const sameFigure = exactFigures(a).some((n) => figures.includes(n));
  return shared + (sameFigure ? SAME_FIGURE : 0) - (differentPlaces(a, b) ? OTHER_PLACE : 0) - (differentSums(a, b) ? OTHER_SUM : 0) >= SAME_EVENT;
}

/** Fewest words a headline must share with the article's own title. Its other sentences often mention older stories. */
const SHARED_WITH_TITLE = 2;

/** Reports of the same story in Trustek's index, or null when the index is empty. `title` is the article's, when there is one. */
export async function searchHeadlines(store: Store, texts: string[], from: keyof typeof COVERED = "anyone", title: string | null = null): Promise<{ articles: CoverageArticle[]; since: string } | null> {
  const range = await store.headlineRange();
  if (!range) return null;
  // A few articles come with a wrong date, so one stray row must not stretch what we say we searched.
  const since = new Date(Math.max(new Date(range.oldest).getTime(), new Date(range.newest).getTime() - HEADLINE_DAYS * 864e5)).toISOString();
  const queries = texts.map((text) => ({ text, words: headlineWords(text) })).filter(({ words }) => words.length >= 4).slice(0, 3);
  const own = title ? headlineWords(title) : null;
  const found = await Promise.all(queries.map(async ({ text, words }) =>
    (await store.matchHeadlines(words, MIN_SHARED)).filter(
      (row) => sameStory(words, row.words, from) && sameEvent(text, row.title) && (!own || own.filter((w) => row.words.includes(w)).length >= SHARED_WITH_TITLE),
    )));
  const byUrl = new Map(found.flat().map((row) => [row.url, row]));
  return {
    since,
    articles: [...byUrl.values()].map((row) => ({
      url: row.url, title: row.title, domain: row.domain, seen: row.seen, language: row.lang === "hi" ? "Hindi" : "English", established: establishedOutlet(row.domain)?.name ?? null,
    })),
  };
}
