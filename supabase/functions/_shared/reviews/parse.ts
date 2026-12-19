import type { Review } from "./types.ts";

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};
const iso = (y: number, m: number, d: number) =>
  y > 1990 && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null;

/** Dates as review sites write them. Day-first for numbers (India). Relative dates need `now`. */
export function parseDate(value: string, now: Date): string | null {
  const v = value.toLowerCase().replace(/,/g, " ").replace(/\s+/g, " ").trim();
  let m = v.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = v.match(/\b(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3,9}) (\d{4})\b/);
  if (m && MONTHS[m[2]]) return iso(+m[3], MONTHS[m[2]], +m[1]);
  m = v.match(/\b([a-z]{3,9}) (\d{1,2})(?:st|nd|rd|th)? (\d{4})\b/);
  if (m && MONTHS[m[1]]) return iso(+m[3], MONTHS[m[1]], +m[2]);
  m = v.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/);
  if (m) return iso(+m[3], +m[2], +m[1]);
  m = v.match(/\b([a-z]{3,9}) (\d{4})\b/); // Flipkart: "Mar, 2024"
  if (m && MONTHS[m[1]]) return iso(+m[2], MONTHS[m[1]], 1);
  m = v.match(/\b(\d+|a|an) (day|week|month|year)s? ago\b/);
  if (m) {
    const n = m[1] === "a" || m[1] === "an" ? 1 : +m[1];
    const days = { day: 1, week: 7, month: 30, year: 365 }[m[2] as "day"] * n;
    return new Date(now.getTime() - days * 864e5).toISOString().slice(0, 10);
  }
  if (/\b(today|just now|\d+ hours? ago)\b/.test(v)) return now.toISOString().slice(0, 10);
  if (/\byesterday\b/.test(v)) return new Date(now.getTime() - 864e5).toISOString().slice(0, 10);
  return null;
}

/** Stars from "4.0 out of 5 stars", "★★★★☆", "4/5", "4 stars", "Rated 4". */
export function parseStars(value: string): number | null {
  let m = value.match(/(\d(?:\.\d)?) out of 5/i);
  if (m) return Math.round(+m[1]);
  const filled = (value.match(/★/g) ?? []).length;
  if (filled && /[★☆]{3,}/.test(value)) return Math.min(5, filled);
  m = value.match(/\b([1-5])(?:\.0)?\s*(?:\/\s*5|stars?\b|⭐)/i);
  if (m) return +m[1];
  m = value.match(/^⭐{1,5}$/u);
  if (m) return [...value].length;
  m = value.match(/\brated\s*([1-5])\b/i);
  if (m) return +m[1];
  return null;
}

const NOISE = /^(helpful|report( abuse)?|read more|read less|translate review to english|see more reviews|permalink|\d+ (people|person) found this helpful|one person found this helpful|share|like|dislike|\d+\s*$|\d+ ?[kK]?$)$/i;
const VERIFIED = /\b(verified purchase|certified buyer)\b/i;
const FREE_PRODUCT = /\b(vine customer review of free product|vine voice|received (this|the) product (for free|free of charge))\b/i;
const AMAZON_START = /^(\d(?:\.\d)?) out of 5 stars\s*(.*)$/i;
const AMAZON_DATE = /^Reviewed in (.+?) on (.+)$/i;
const VARIANT = /^(colou?r|size|style|pattern|capacity|configuration|edition|material|flavou?r)( name)?\s*:/i;

function finish(r: Partial<Review>, body: string[]): Review | null {
  const text = body.join(" ").replace(/\s+/g, " ").trim();
  if (!text && !r.title) return null;
  return { text, title: r.title ?? null, stars: r.stars ?? null, date: r.date ?? null, author: r.author ?? null, verified: r.verified ?? null, freeProduct: r.freeProduct ?? null, helpfulVotes: r.helpfulVotes ?? null };
}

/** Amazon copy-paste: name / "5.0 out of 5 stars Title" / "Reviewed in India on 12 March 2025" / Verified Purchase / text. */
function parseAmazon(lines: string[], now: Date): Review[] {
  const out: Review[] = [];
  let current: Partial<Review> | null = null;
  let body: string[] = [];
  let lastLine = "";
  const flush = () => {
    if (current) {
      const review = finish(current, body);
      if (review) out.push(review);
    }
  };
  for (const line of lines) {
    const start = line.match(AMAZON_START);
    if (start) {
      // The reviewer's name is the line just before the star line; remove it from the previous review.
      if (current && body.length && body[body.length - 1] === lastLine) body.pop();
      flush();
      current = { stars: Math.round(+start[1]), title: start[2]?.trim() || null, author: lastLine && lastLine.length < 40 ? lastLine : null };
      body = [];
    } else if (current) {
      const date = line.match(AMAZON_DATE);
      const helpful = line.match(/^(\d+|one) (?:people|person) found this helpful/i);
      if (date) current.date = parseDate(date[2], now);
      else if (VERIFIED.test(line) && line.length < 40) current.verified = true;
      else if (FREE_PRODUCT.test(line) && line.length < 60) current.freeProduct = true;
      else if (helpful) current.helpfulVotes = helpful[1] === "one" ? 1 : +helpful[1];
      else if (VARIANT.test(line) || NOISE.test(line)) {
        // skip
      } else body.push(line);
    }
    lastLine = line;
  }
  flush();
  for (const r of out) if (r.verified === null) r.verified = false;
  return out;
}

/** Flipkart copy-paste: "5" / Title / text / READ MORE / Name / "Certified Buyer, City" / "3 months ago". */
function parseFlipkart(lines: string[], now: Date): Review[] {
  const out: Review[] = [];
  let i = 0;
  while (i < lines.length) {
    const starLine = lines[i].match(/^([1-5])\s*★?$/);
    if (!starLine) {
      i++;
      continue;
    }
    const review: Partial<Review> = { stars: +starLine[1], verified: false };
    const body: string[] = [];
    let j = i + 1;
    if (j < lines.length && lines[j].length < 60 && !/^[1-5]\s*★?$/.test(lines[j])) review.title = lines[j++];
    for (; j < lines.length; j++) {
      const line = lines[j];
      if (/^[1-5]\s*★?$/.test(line)) break;
      if (VERIFIED.test(line)) {
        review.verified = true;
        if (!review.author && body.length && body[body.length - 1].length < 40) review.author = body.pop()!;
        continue;
      }
      const date = parseDate(line, now);
      if (date && line.length < 25) {
        review.date = date;
        continue;
      }
      if (NOISE.test(line)) continue;
      body.push(line);
    }
    const r = finish(review, body);
    if (r) out.push(r);
    i = j;
  }
  return out;
}

/** Anything else: reviews separated by blank lines (or one per line), stars and dates wherever they appear. */
function parseGeneric(text: string, now: Date): Review[] {
  const blocks = text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const chunks = blocks.length >= 2 ? blocks : text.split("\n").map((l) => l.trim()).filter((l) => l.length > 3);
  return chunks.flatMap((chunk) => {
    const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
    let stars: number | null = null;
    let date: string | null = null;
    let verified: boolean | null = null;
    const body: string[] = [];
    for (const line of lines) {
      const s = line.length < 40 ? parseStars(line) : null;
      const d = line.length < 40 ? parseDate(line, now) : null;
      if (s !== null && stars === null) stars = s;
      else if (d && !date) date = d;
      else if (VERIFIED.test(line) && line.length < 40) verified = true;
      else if (!NOISE.test(line)) body.push(line);
    }
    if (stars === null) stars = parseStars(chunk.slice(0, 30));
    const r = finish({ stars, date, verified }, body);
    return r && r.text.length >= 2 ? [r] : [];
  });
}

/** Turn pasted text into reviews, recognising Amazon and Flipkart layouts. */
export function parseReviews(text: string, now: Date): { reviews: Review[]; platform: "amazon" | "flipkart" | null } {
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.filter((l) => AMAZON_START.test(l)).length >= 2) return { reviews: parseAmazon(lines, now), platform: "amazon" };
  if (lines.filter((l) => /^certified buyer\b/i.test(l) || /,\s*certified buyer/i.test(l) || /^certified buyer,/i.test(l)).length >= 2) {
    return { reviews: parseFlipkart(lines, now), platform: "flipkart" };
  }
  return { reviews: parseGeneric(text, now), platform: null };
}
