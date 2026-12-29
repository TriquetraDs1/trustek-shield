import { MESSAGE } from "./message";
import { NEWS_REVIEWS } from "./news-reviews";
import { PAGES } from "./pages";
import { SCAMS } from "./scams";
import { WEBSITE } from "./website";
import { WORDS } from "./words";

/**
 * Report text in Hindi. The checks write their findings in English, on the server and in shared reports,
 * so this swaps known sentences for their Hindi when a report is shown. Quotes, names and addresses stay
 * as they are, and a sentence it doesn't know stays in English. When you change a sentence in a check,
 * change it here too: src/test/hindi.test.tsx fails when a common report has English left in it.
 *
 * Each entry is [English as the checks write it, Hindi]. {0}, {1}… stand for whatever is in that place
 * (a name, a number, or more words from these lists), and [s] marks a letter that may be missing.
 * In a short entry a place only takes a number, an address or known words, so "{0} of {1}" can't match someone's
 * headline; {0*} takes anything.
 */
export type Entry = [english: string, hindi: string];

interface Template {
  pattern: RegExp;
  hindi: string;
  /** Places inside quotation marks hold someone else's words, which are never translated. */
  quoted: Set<number>;
  /** Letters that must match, so the most specific template is tried first. */
  fixed: number;
  /** Places that take only a number, an address or known words. */
  strict: Set<number>;
  sentences: number;
}

const SENTENCE_END = /(?<=[.!?][")”]?)\s+/;
const sentences = (text: string) => text.split(SENTENCE_END).length;
const SHORT = 12;

const EXACT = new Map<string, string>();
const TEMPLATES: Template[] = [];
for (const [english, hindi] of [...WORDS, ...SCAMS, ...MESSAGE, ...WEBSITE, ...NEWS_REVIEWS, ...PAGES]) {
  if (!/\{\d\*?\}/.test(english)) {
    EXACT.set(english, hindi);
    continue;
  }
  const source = english
    .replace(/[.*+?^$()|\\/]/g, "\\$&")
    .replace(/\[(\w+)\]/g, "(?:$1)?")
    .replace(/"\{\d\*?\}"/g, '"([^"]+|.+?)"')
    .replace(/\{\d\\?\*?\}/g, "(.+?)");
  const fixed = english.replace(/\{\d\*?\}|\[\w+\]|\W/g, "").length;
  const quoted = new Set([...english.matchAll(/["@]\{(\d)\*?\}/g)].map((m) => Number(m[1])));
  TEMPLATES.push({
    pattern: new RegExp(`^${source}$`, "s"),
    hindi,
    quoted,
    fixed,
    strict: new Set(fixed < SHORT ? [...english.matchAll(/\{(\d)\}/g)].map((m) => Number(m[1])).filter((n) => !quoted.has(n)) : []),
    sentences: sentences(english),
  });
}
TEMPLATES.sort((a, b) => b.fixed - a.fixed);

const MONTHS: Record<string, string> = { Jan: "जनवरी", Feb: "फ़रवरी", Mar: "मार्च", Apr: "अप्रैल", May: "मई", Jun: "जून", Jul: "जुलाई", Aug: "अगस्त", Sep: "सितंबर", Sept: "सितंबर", Oct: "अक्टूबर", Nov: "नवंबर", Dec: "दिसंबर" };
const DATE = /^(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec) (\d{4})$/;

const cache = new Map<string, string | null>();

/** The Hindi for one sentence or phrase, or null when there is none. */
function find(text: string): string | null {
  const known = cache.get(text);
  if (known !== undefined) return known;
  if (cache.size > 5000) cache.clear();
  const result = look(text, 1);
  cache.set(text, result);
  return result;
}

function look(text: string, atLeast: number): string | null {
  const exact = EXACT.get(text);
  if (exact) return exact;
  const date = DATE.exec(text);
  if (date) return `${date[1]} ${MONTHS[date[2]]} ${date[3]}`;
  for (const { pattern, hindi: translation, quoted, strict, sentences: count } of TEMPLATES) {
    if (count < atLeast) continue;
    const match = pattern.exec(text);
    if (!match) continue;
    if ([...strict].some((n) => !/^\S*[\d@./]\S*$/.test(match[n + 1]) && !list(match[n + 1]))) continue;
    return translation.replace(/\{(\d)\}/g, (_, n: string) => (quoted.has(Number(n)) ? match[Number(n) + 1] : part(match[Number(n) + 1])));
  }
  return null;
}

/** "a password, card details and an OTP": one piece at a time, when all of them are known. */
function list(text: string): string | null {
  const exact = EXACT.get(text);
  if (exact) return exact;
  // Pieces first: "1 raised a warning and 5 raised no concern" also fits the entry for its last piece.
  for (const separator of text.matchAll(/, and |, |; | and /g)) {
    const first = find(text.slice(0, separator.index));
    const rest = first && list(text.slice(separator.index + separator[0].length));
    if (rest) return `${first}${separator[0].includes("and") ? " और " : separator[0]}${rest}`;
  }
  return find(text);
}

/** What stood in one of a template's places: known words, or a name, number or address to keep. */
const part = (text: string): string => list(text) ?? text.replace(/ and (?=\S+(?: \S+){0,3}$)/, " और ");

/** A name or title can hold a full stop, so a sentence may come back in this many pieces. */
const MAX_PIECES = 5;

export function hindi(text: string): string {
  const whole = EXACT.get(text);
  if (whole) return whole;
  // "https://example.com: what we found there", "On its contact page (/contact): what we found there"
  const place = /^(https?:\/\/\S+|On its [a-z ]+ \(\S+\)): (.+)$/s.exec(text);
  if (place) return `${hindi(place[1])}: ${hindi(place[2])}`;
  const pieces = text.split(SENTENCE_END);
  const done: string[] = [];
  let at = 0;
  while (at < pieces.length) {
    let used = Math.min(MAX_PIECES, pieces.length - at);
    let found: string | null = null;
    // Entries of several sentences first, then the fewest pieces that make a known sentence.
    for (; used > 1 && !found; used--) {
      found = look(pieces.slice(at, at + used).join(" "), used);
      if (found) break;
    }
    if (!found) {
      for (used = 1; used <= MAX_PIECES && at + used <= pieces.length; used++) {
        found = list(pieces.slice(at, at + used).join(" "));
        if (found) break;
      }
    }
    done.push(found ?? pieces[at]);
    at += found ? used : 1;
  }
  return done.join(" ");
}
