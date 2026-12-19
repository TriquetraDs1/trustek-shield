/** Small text helpers for reviews (English, Hindi and Hinglish). */

export const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{M}\p{N}']+/gu) ?? [];

/** Overlapping word triples, the unit for spotting copied text. */
export function shingles(text: string, size = 3): Set<string> {
  const w = words(text);
  const out = new Set<string>();
  for (let i = 0; i + size <= w.length; i++) out.add(w.slice(i, i + size).join(" "));
  return out;
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  const [small, large] = a.size < b.size ? [a, b] : [b, a];
  for (const x of small) if (large.has(x)) shared++;
  return shared / (a.size + b.size - shared);
}

const POSITIVE = /\b(good|great|excellent|awesome|amazing|love|loved|perfect|best|nice|superb|wonderful|fantastic|happy|satisfied|recommend|worth|value for money|paisa vasool|badhiya|accha|achha|mast|zabardast|shandaar)\b|बढ़िया|अच्छा|शानदार|बेहतरीन/gi;
const NEGATIVE = /\b(bad|worst|poor|terrible|horrible|awful|waste|useless|broken|defective|fake|duplicate|cheap quality|stopped working|not working|damaged|refund|return(ed)?|disappointed|pathetic|bekar|bakwas|ghatiya|kharab)\b|बेकार|खराब|घटिया|बकवास/gi;

/** -1 (negative) to +1 (positive), from simple word lists. Rough, but enough to spot 5 stars on an angry text. */
export function sentiment(text: string): number {
  const pos = (text.match(POSITIVE) ?? []).length;
  const neg = (text.match(NEGATIVE) ?? []).length;
  const negated = (text.match(/\b(not|never|no|don'?t|didn'?t|isn'?t|wasn'?t)\s+(good|great|worth|happy|satisfied|recommend|working)\b/gi) ?? []).length;
  const p = pos - negated, n = neg + negated;
  return p + n === 0 ? 0 : (p - n) / (p + n);
}

/** Product types, used to notice reviews that describe a different product than the listing. */
export const PRODUCT_TYPES: Record<string, RegExp> = {
  phone: /\b(phone|smartphone|mobile|iphone|android)\b/i,
  earphones: /\b(earphones?|earbuds?|headphones?|headset|tws|neckband)\b/i,
  charger: /\b(charger|charging cable|adapter|power bank)\b/i,
  laptop: /\b(laptop|notebook|macbook|chromebook)\b/i,
  watch: /\b(smart ?watch|watch)\b/i,
  shoes: /\b(shoes?|sneakers?|sandals?|slippers?|chappals?|footwear)\b/i,
  clothing: /\b(shirt|t-shirt|tshirt|kurta|kurti|saree|sari|jeans|trousers|dress|jacket|lehenga|top)\b/i,
  skincare: /\b(cream|serum|face ?wash|moisturi[sz]er|sunscreen|lotion|shampoo|conditioner|hair oil)\b/i,
  kitchen: /\b(mixer|grinder|cooker|kettle|pan|kadai|bottle|tiffin|utensils?)\b/i,
  book: /\b(book|novel|paperback|hardcover|kindle edition)\b/i,
  toy: /\b(toy|lego|doll|puzzle)\b/i,
  supplement: /\b(protein|whey|vitamin|supplement|capsules?|tablets?)\b/i,
  bag: /\b(bag|backpack|trolley|suitcase|wallet|purse)\b/i,
};

export function productTypes(text: string): string[] {
  return Object.entries(PRODUCT_TYPES).filter(([, rx]) => rx.test(text)).map(([type]) => type);
}

const SUBJECT_TYPES = Object.entries(PRODUCT_TYPES).map(
  ([type, rx]) => [type, new RegExp(`\\b(this|these|my new|received (a|the))\\s+(?:[\\w-]+\\s+){0,2}${rx.source.replace(/^\\b/, "")}`, "i")] as const,
);

/** Product types the review talks about as the thing it is reviewing ("this kurta", "these shoes"). */
export function reviewedTypes(text: string): string[] {
  return SUBJECT_TYPES.filter(([, rx]) => rx.test(text)).map(([type]) => type);
}

/** Words that show the reviewer actually used the product. */
export const SPECIFICS = /\b(\d+(\.\d+)?\s?(days?|weeks?|months?|years?|hours?|mah|gb|tb|kg|g|ml|l|cm|mm|inch(es)?|"|w|v)|battery|size|fit|colou?r|delivery|packaging|sound|screen|camera|fabric|stitch(ing)?|smell|taste|texture|install(ation)?|setup|charging|weight|material|after using|since i bought|compared to|my (son|daughter|wife|husband|mother|father|kid|baby)|returned|replacement|customer (care|service)|warranty)\b/i;
