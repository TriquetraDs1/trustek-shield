import { fetchPage } from "../scan/checks/page.ts";
import type { FetchLike, Signal } from "../scan/types.ts";
import type { Coverage } from "./coverage.ts";
import { extractArticle, type Article } from "./extract.ts";
import type { FactCheck } from "./factcheck.ts";
import { differentPlaces } from "./places.ts";
import { isDevanagari, keywords, sentences } from "./text.ts";
import type { ClaimResult, NewsReading, ReadArticle, ReadFactCheck } from "./types.ts";

/**
 * The full read for News check: opens other outlets' articles and the fact-checks, and compares them with the
 * story sentence by sentence. What agrees and what differs is only reported: two honest articles about the same
 * event often give different numbers. It touches the verdict in one way: a listed article that turns out to be
 * about something else no longer counts as coverage.
 */

/** Some sites turn servers away, so more are tried than are kept. */
const TRY_ARTICLES = 7;
const MAX_ARTICLES = 4;
const MAX_FACT_CHECKS = 2;
const MAX_PAGE_BYTES = 600_000;
const TIME_LIMIT_MS = 10_000;
/** Share of the story's main names and numbers another article must contain to be about the same event. */
const SAME_STORY = 0.4;
/**
 * Share of a claim's words a sentence must contain to be about the same point, and the fewest words that can
 * show it. At 0.6, "the pilgrimage resumes" matched "the pilgrimage was suspended".
 */
const SAME_POINT = 0.75;
const FEWEST_SHARED = 3;
/** "Officials denied that…" shares every word with the claim and says the opposite. */
const DENIAL = /\b(denie[sd]|deny|denying|fake|hoax|rumou?rs?|refuted|refutes|baseless|not true|untrue)\b|फर्जी|झूठ|अफवाह|खंडन/i;

/**
 * Words that turn a sentence into its opposite when they're missing: "resumed after three days" and "suspended
 * for a third day" share everything else. When a claim has one, a sentence without it doesn't back it up.
 */
const DECISIVE = /(?<!\p{L})(resum|reopen|restor|lift|withdr|cancel|postpon|reject|approv|clear|acquit|convict|arrest|releas|bann?ed|unban|surviv|die[sd]?|dead|kill|won|wins|lost|loses|resign|appoint|clos|shut|revok|revers|overturn|quash|den[iy])/giu;
const decisive = (text: string) => new Set([...text.toLowerCase().matchAll(DECISIVE)].map((m) => (/^(die|dead|kill)/.test(m[1]) ? "death" : /^(clos|shut)/.test(m[1]) ? "clos" : m[1])));

const shorten = (text: string, max: number) => (text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, "")}…` : text);

async function open(fetchFn: FetchLike, url: string): Promise<Article | null> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<null>((done) => (timer = setTimeout(() => done(null), TIME_LIMIT_MS)));
  const page = await Promise.race([fetchPage(fetchFn, url, undefined, undefined, MAX_PAGE_BYTES).catch(() => null), late]).finally(() => clearTimeout(timer));
  if (!page?.html || page.status >= 400) return null;
  const article = extractArticle(page.html, page.finalUrl);
  return article.body.length >= 200 ? article : null;
}

export interface Figure {
  value: number;
  /** What is counted, cut to its first letters so "deaths" and "death" match. */
  of: string;
  /** As written, such as "12 crore farmers". */
  written: string;
}

const SCALE: Record<string, number> = { hundred: 100, thousand: 1e3, lakh: 1e5, lakhs: 1e5, million: 1e6, crore: 1e7, crores: 1e7, billion: 1e9 };
const PER_CENT = /^(%|per ?cent|percent)$/i;
/** Words between a number and what it counts, and times and dates, which differ between honest reports. */
const FILLER = new Set("people persons others new more of the other total nearly about around over at least a an".split(" "));
const TIME_WORDS = /^(am|pm|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|hours?|minutes?|days?|weeks?|months?|years?|year-old|years-old|ist|gmt)$/i;

/** Numbers with what they count: "12 stations", "Rs 500 crore", "8 per cent". */
export function figures(text: string): Figure[] {
  const found: Figure[] = [];
  for (const match of text.matchAll(/(₹|\brs\.?|\binr|\$)?\s?(?<![\w.,-])(\d{1,3}(?:,\d{2,3})+|\d{1,9})(\.\d{1,3})?(?![\w,-]*\d)(?:\s?(%|per ?cent\b|hundred\b|thousand\b|lakhs?\b|million\b|crores?\b|billion\b))?((?:\s+[\p{L}-]{1,20}){0,3})/giu)) {
    const [whole, currency, digits, decimals, unit, after] = match;
    let value = Number(`${digits.replace(/,/g, "")}${decimals ?? ""}`);
    const scale = unit && SCALE[unit.toLowerCase()];
    if (scale) value *= scale;
    const words = after.trim().split(/\s+/).filter(Boolean);
    const counted = words.find((w) => !FILLER.has(w.toLowerCase()));
    if (words[0] && TIME_WORDS.test(words[0])) continue;
    // A bare four-digit number is nearly always a year.
    if (!currency && !unit && /^(19|20)\d\d$/.test(digits)) continue;
    // "12 people were killed" counts the killed, not the "were".
    const next = counted && /^(were|was|have|has|had|are|is|been|and|in|on|from|to|for|by)$/i.test(counted) ? words[words.indexOf(counted) + 1] : counted;
    // "killed 12 people" says what is counted before the number.
    const before = next ? undefined : text.slice(Math.max(0, match.index - 25), match.index).match(/([\p{L}-]{4,})\s*$/u)?.[1];
    if (before && TIME_WORDS.test(before)) continue;
    const of = currency ? "money" : unit && PER_CENT.test(unit) ? "percent" : (next ?? before)?.toLowerCase().slice(0, 5);
    if (!of || of.length < 3) continue;
    const amount = whole.slice(0, whole.length - after.length);
    const written = currency || of === "percent" ? amount : `${before ? `${before} ` : ""}${amount}${next ? after.slice(0, after.indexOf(next) + next.length) : after.match(/^\s+\S+/)?.[0] ?? ""}`;
    found.push({ value, of, written: written.trim().replace(/\s+/g, " ") });
    if (found.length >= 60) break;
  }
  return found;
}

const stem = (word: string) => word.toLowerCase().replace(/[,.]/g, "").slice(0, 6);
const stems = (text: string) => new Set((text.match(/[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N},.]*/gu) ?? []).map(stem));

/** How many of a text's telling words another text has. */
function shared(text: string, known: Set<string>): { count: number; share: number } {
  // Numbers are compared on their own, so a different number doesn't hide that it's the same point.
  const words = [...new Set(keywords(text, 16).filter((w) => !/\d/.test(w)).map(stem))];
  const count = words.filter((w) => known.has(w)).length;
  return { count, share: words.length ? count / words.length : 0 };
}

interface Sentence {
  text: string;
  words: Set<string>;
}

/** The sentence in another article on the same point as this claim, if there is one. */
function samePoint(claim: string, others: Sentence[]): string | null {
  let best: { text: string; share: number } | null = null;
  for (const { text, words } of others) {
    const { count, share } = shared(claim, words);
    if (count >= FEWEST_SHARED && share >= SAME_POINT && (!best || share > best.share)) best = { text, share };
  }
  return best?.text ?? null;
}

/** Two sentences on the same point: do their numbers agree? Null when there's nothing to compare. */
export function compareFigures(claim: string, other: string): { agree: true } | { agree: false; here: string; there: string } | null {
  const theirs = figures(other);
  let agreed = false;
  for (const mine of figures(claim)) {
    const same = theirs.filter((f) => f.of === mine.of);
    if (!same.length) continue;
    if (!same.some((f) => Math.abs(f.value - mine.value) <= mine.value * 0.02)) return { agree: false, here: mine.written, there: same[0].written };
    agreed = true;
  }
  return agreed ? { agree: true } : null;
}

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

/** Someone's words in quotation marks, long enough to be found again. */
export const quotes = (text: string) =>
  [...text.matchAll(/["“]([^"“”]{25,400})["”]/g)].map((m) => m[1].trim()).filter((q) => q.split(/\s+/).length >= 6);

/** Where fact-checkers state their answer outright. */
const RULING = /\b(we rate|we rated|our ruling|our rating|our conclusion|in conclusion|to conclude|we conclude|we found (that|no)|our (investigation|fact.?check|research) (found|showed|revealed))\b/i;
const FINDING = /\b(pants on fire|false|fake|hoax|misleading|incorrect|untrue|baseless|fabricated|doctored|satire|no evidence|there is no|not true|never|did not|didn't|does not|doesn't|has not|hasn't|have not|no such|is not|isn't|was not|wasn't|were not|confirmed|is true|out of context|unrelated|old (video|photo|image))\b|नहीं|फर्जी|झूठ|भ्रामक/i;
/** Lines from the list of sources, and links to other stories. */
const REFERENCE = /^[\d"“'‘]|\?["”’']?$|\b(archived|accessed|published by|email interview|phone interview|also read|read more|follow us|subscribe|fact.?check(ing)?:)/i;

/** "Never" and "did not" also appear in passing. These are used only for the finding itself. */
const PLAIN_FINDING = /\b(false|fake|hoax|misleading|untrue|baseless|fabricated|no evidence|not true|out of context)\b|फर्जी|झूठ|भ्रामक/i;
/** Asking for a comment says nothing about the claim. */
const NO_REPLY = /\b(reached out|contacted|respon(d|ded|se)|repl(y|ied)|request for (a )?comment|get back to us)\b/i;

/** The part of a fact-check that gives its answer. */
export function conclusion(article: Article): string {
  const all = sentences(article.body).filter((s) => !REFERENCE.test(s) && !NO_REPLY.test(s));
  const own = all.filter((s) => !/\b(claims?|claimed|claiming|says|post(s|ed)?) (that|to)\b/i.test(s));
  const summary = article.description?.trim() ?? "";
  const answer =
    all.filter((s) => RULING.test(s) && FINDING.test(s)).pop() ??
    // The summary under the headline usually gives the finding. A copy of the claim doesn't.
    (summary.length > 40 && FINDING.test(summary) ? summary : undefined) ??
    own.find((s) => PLAIN_FINDING.test(s)) ??
    // Many fact-checks answer in the headline: "No, NASA didn't confirm Earth will go dark".
    (FINDING.test(article.title) ? article.title : undefined) ??
    own.find((s) => FINDING.test(s));
  return shorten(answer ?? (summary || all[0] || ""), 280);
}

export interface Story {
  title: string;
  body: string;
  /** All claims in order, main ones first. */
  claims: string[];
}

export async function readNews(fetchFn: FetchLike, story: Story, coverage: Coverage | null, factChecks: FactCheck[], claimChecks: FactCheck[][]): Promise<{ reading: NewsReading; otherStories: Set<string> }> {
  // Words can only be compared within one language.
  const hindi = isDevanagari(`${story.title} ${story.body}`);
  // One article per site, outlets we know first.
  const bySite = new Map<string, Coverage["articles"][number]>();
  for (const a of (coverage?.articles ?? []).filter((a) => isDevanagari(a.title) === hindi).sort((a, b) => Number(Boolean(b.established)) - Number(Boolean(a.established)))) if (!bySite.has(a.domain)) bySite.set(a.domain, a);
  const toRead = [...bySite.values()].slice(0, TRY_ARTICLES);
  const checks = factChecks.filter((f) => f.relevance >= 0.5 || f.close).slice(0, MAX_FACT_CHECKS);

  const [opened, checked] = await Promise.all([Promise.all(toRead.map((a) => open(fetchFn, a.url))), Promise.all(checks.map((f) => open(fetchFn, f.url)))]);

  const topic = [story.title, ...story.claims.slice(0, 2)].join(" ");
  const otherStories = new Set<string>();
  const others = toRead.flatMap((listed, i) => {
    const article = opened[i];
    // A page that turned out to be about something else can't confirm anything.
    if (!article) return [];
    if (shared(topic, stems(`${article.title} ${article.body}`)).share < SAME_STORY || differentPlaces(story.title, article.title || listed.title)) {
      otherStories.add(listed.domain);
      return [];
    }
    const lines = sentences(`${article.title}. ${article.body}`).slice(0, 120).map((text) => ({ text, words: stems(text) }));
    return [{ name: listed.established ?? article.siteName ?? listed.domain, listed, article, lines }];
  }).slice(0, MAX_ARTICLES);

  const claims = story.claims.map((claim, i): ClaimResult => {
    const rated = claimChecks[i]?.find((f) => f.relevance >= 0.5 && f.ratingText);
    const agree: string[] = [];
    const differ: ClaimResult["differ"] = [];
    for (const other of others) {
      const same = samePoint(claim, other.lines);
      if (!same) continue;
      if (DENIAL.test(same) && !DENIAL.test(claim)) {
        differ.push({ outlet: other.name, says: shorten(same, 200) });
        continue;
      }
      const numbers = compareFigures(claim, same);
      if (numbers?.agree === false) differ.push({ outlet: other.name, here: numbers.here, there: numbers.there });
      // A claim with a number is only backed up by the same number.
      else if ((numbers || !figures(claim).length) && [...decisive(claim)].every((w) => decisive(same).has(w))) agree.push(other.name);
    }
    return { claim: shorten(claim, 240), rated: rated ? { publisher: rated.publisher, ratingText: rated.ratingText.slice(0, 80), url: rated.url } : null, agree, differ };
  });

  const said = quotes(story.body).slice(0, 5);
  const texts = others.map((o) => ({ name: o.name, text: plain(`${o.article.title} ${o.article.body}`) }));
  const reading: NewsReading = {
    words: story.body.split(/\s+/).filter(Boolean).length,
    articles: others.map(({ name, listed, article }): ReadArticle => ({
      outlet: name, url: listed.url, title: shorten(article.title || listed.title, 160), published: article.published ?? listed.seen, words: article.body.split(/\s+/).length,
      // Sites that carry the same agency copy aren't separate confirmation.
      copied: sameCopy(story.body, article.body),
    })),
    unopened: opened.filter((a) => !a).length,
    offTopic: otherStories.size,
    factChecks: checks.flatMap((f, i): ReadFactCheck[] => {
      const article = checked[i];
      return article ? [{ publisher: f.publisher, url: f.url, rating: f.ratingText.slice(0, 80), exact: f.relevance >= 0.5, says: conclusion(article) }] : [];
    }),
    claims,
    quotes: others.length ? said.map((quote) => ({ quote: shorten(quote, 160), foundIn: texts.filter((t) => t.text.includes(plain(quote).slice(0, 120))).map((t) => t.name) })) : [],
  };
  return { reading, otherStories };
}

/** Coverage without the sites whose article turned out to be about something else. */
export function onlyThisStory(coverage: Coverage, otherStories: Set<string>): Coverage {
  if (!otherStories.size) return coverage;
  const articles = coverage.articles.filter((a) => !otherStories.has(a.domain));
  const dropped = coverage.articles.filter((a) => otherStories.has(a.domain)).map((a) => a.established);
  const seen = articles.map((a) => a.seen).filter((d): d is string => Boolean(d)).sort();
  return {
    ...coverage,
    articles,
    independentSites: Math.max(0, coverage.independentSites - otherStories.size),
    establishedSites: coverage.establishedSites.filter((name) => !dropped.includes(name) || articles.some((a) => a.established === name)),
    firstSeen: seen[0] ?? null,
  };
}

/** Whether most of the shorter article's sentences are in the other word for word. */
export function sameCopy(a: string, b: string): boolean {
  const [x, y] = [a, b].map((t) => sentences(t).map(plain).filter((s) => s.length > 40));
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (short.length < 3) return false;
  const known = new Set(long);
  return short.filter((s) => known.has(s)).length >= short.length * 0.6;
}

/** Whether the story backs up its own headline. Short pages and previews behind a paywall can't show that. */
export function headlineFits(article: Article): boolean {
  if (article.body.length < 1500) return true;
  const { count, share } = shared(article.title, stems(article.body));
  return share >= 0.34 || count >= 3 || keywords(article.title, 14).length < 4;
}

const list = (items: string[]) => (items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

/** Findings from the full read. The first claims already decide the verdict, so only the others are reported here. */
export function storySignals(reading: NewsReading, mainClaims: number): Signal[] {
  const signals: Signal[] = [];
  const further = reading.claims.slice(mainClaims).find((c) => c.rated && /false|fake|mislead|incorrect|hoax|not true|baseless|fabricated/i.test(c.rated.ratingText));
  if (further?.rated) {
    signals.push({ id: "part-rated-false", category: "reputation", label: "A claim inside the story", status: "warning", weight: 30, summary: `${further.rated.publisher} rated something this story also says "${further.rated.ratingText}": ${further.claim}`, source: { name: further.rated.publisher, url: further.rated.url } });
  }
  if (!reading.articles.length) return signals;
  const names = list(reading.articles.map((a) => a.outlet));
  const denied = reading.claims.flatMap((c) => c.differ.filter((d) => d.says))[0];
  const numbers = reading.claims.flatMap((c) => c.differ.filter((d) => d.there))[0];
  if (denied) signals.push({ id: "told-differently", category: "reputation", label: "Told differently elsewhere", status: "info", weight: 10, summary: `${denied.outlet} words one of the claims very differently: "${denied.says}"` });
  if (numbers) signals.push({ id: "numbers-differ", category: "reputation", label: "Numbers differ", status: "info", weight: 10, summary: `This story says "${numbers.here}", ${numbers.outlet} says "${numbers.there}". Early numbers often change, so use the newest report.` });
  const backed = reading.claims.filter((c) => c.agree.length).length;
  signals.push({
    id: "claims-compared", category: "reputation", label: "Claims compared with other articles", status: backed && !denied && !numbers ? "ok" : "info",
    summary: `Read ${reading.articles.length === 1 ? "the article" : `${reading.articles.length} articles`} from ${names}. ${backed ? `${backed} of the ${reading.claims.length} claims we compared ${backed === 1 ? "is" : "are"} in ${reading.articles.length === 1 ? "it" : "at least one of them"} too.` : "None of the claims we compared is worded closely enough to say they confirm it."}`,
  });
  const copies = reading.articles.filter((a) => a.copied);
  if (copies.length) signals.push({ id: "same-copy", category: "reputation", label: "Same text elsewhere", status: "info", summary: `${list(copies.map((a) => a.outlet))} ${copies.length === 1 ? "carries" : "carry"} mostly the same sentences, probably from one news agency. That counts as one source, not ${copies.length + 1}.` });
  return signals;
}
