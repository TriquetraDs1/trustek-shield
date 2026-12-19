const STOPWORDS = new Set(
  ("a an the and or but if then than so of to in on at by for with from as is are was were be been being this that these those it its " +
    "he she they them his her their we our you your i me my not no yes do does did done has have had will would can could should may might " +
    "just also very more most about into over after before under again new says said say report reports according news latest breaking video " +
    "watch read today now here there what when where who why how all any some such only own same other").split(" "),
);

/** Words worth searching for: names, places, numbers, uncommon words. */
export function keywords(text: string, max = 7): string[] {
  const words = text
    .replace(/[“”"'‘’`]/g, " ")
    .replace(/(?<!\d),|,(?!\d)/g, " ") // keep "2,000" whole
    .split(/[^\p{L}\p{N}%₹$.,-]+/u)
    .map((w) => w.replace(/^[.-]+|[.-]+$/g, ""))
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w.toLowerCase()));
  // Prefer capitalised words and numbers (names, places, figures), keep original order.
  const scored = words.map((w, i) => ({ w, i, score: (/^\p{Lu}/u.test(w) ? 2 : 0) + (/\d/.test(w) ? 2 : 0) + Math.min(w.length, 10) / 10 }));
  const seen = new Set<string>();
  return scored
    .sort((a, b) => b.score - a.score)
    .filter(({ w }) => !seen.has(w.toLowerCase()) && seen.add(w.toLowerCase()))
    .slice(0, max)
    .sort((a, b) => a.i - b.i)
    .map(({ w }) => w);
}

/** Split text into sentences. */
export const sentences = (text: string) =>
  text.replace(/\s+/g, " ").split(/(?<=[.!?।])\s+(?=[\p{Lu}\d"“‘])/u).map((s) => s.trim()).filter((s) => s.length > 25);

/**
 * Pick the statements most worth fact-checking: the headline, then sentences with numbers,
 * quotes or claims about named people and places.
 */
export function checkWorthyClaims(title: string, body: string, max = 3): string[] {
  const candidates = sentences(body).slice(0, 40);
  const score = (s: string) =>
    (/\d/.test(s) ? 2 : 0) +
    (/["“].{10,}["”]/.test(s) ? 1 : 0) +
    (s.match(/\b\p{Lu}\p{Ll}+/gu)?.length ?? 0) * 0.3 +
    (/\b(claim|announced|killed|died|arrested|banned|launched|approved|rejected|confirmed|denied|will|caused|found)\b/i.test(s) ? 1 : 0) -
    (s.length > 300 ? 2 : 0);
  const picked = candidates.map((s) => ({ s, v: score(s) })).filter(({ v }) => v >= 2).sort((a, b) => b.v - a.v).map(({ s }) => s);
  // Strip shouty lead-ins ("SHOCKING!!", "BREAKING:") and drop near-duplicates of the headline.
  const clean = (s: string) => s.replace(/^(?:[\p{Lu}\s]{3,}[!:]+\s*)+/u, "").trim();
  const out: string[] = [];
  for (const c of [title, ...picked].map(clean)) {
    if (c.length > 15 && !out.some((o) => o.includes(c) || c.includes(o))) out.push(c);
  }
  return out.slice(0, max);
}

/** Share of meaningful words that two texts have in common (0-1). */
export function overlap(a: string, b: string): number {
  const bag = (t: string) => new Set(keywords(t, 30).map((w) => w.toLowerCase()));
  const [x, y] = [bag(a), bag(b)];
  if (!x.size || !y.size) return 0;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  return shared / Math.min(x.size, y.size);
}
