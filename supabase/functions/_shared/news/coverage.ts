import { fetchWithTimeout } from "../scan/net.ts";
import { registrableDomainOf } from "../scan/url.ts";
import type { FetchLike } from "../scan/types.ts";
import type { Store } from "../store.ts";
import { searchHeadlines } from "./headlines.ts";
import { differentPlaces } from "./places.ts";
import { establishedOutlet } from "./sources.ts";

export interface CoverageArticle {
  url: string;
  title: string;
  domain: string;
  seen: string | null;
  language: string | null;
  established: string | null;
}

export interface Coverage {
  query: string;
  articles: CoverageArticle[];
  /** Distinct sites other than the one being checked. */
  independentSites: number;
  establishedSites: string[];
  firstSeen: string | null;
  /** Where the search reaches back to, when it covered less than GDELT's three months. */
  since: string | null;
}

interface GdeltArticle {
  url: string;
  title: string;
  seendate?: string;
  domain?: string;
  language?: string;
}

const gdeltDate = (value?: string) =>
  value && /^\d{8}T\d{6}Z$/.test(value)
    ? `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}T${value.slice(9, 11)}:${value.slice(11, 13)}:${value.slice(13, 15)}Z`
    : null;

/** Count the other sites among these reports of a story. */
function summarise(query: string, articles: CoverageArticle[], ownDomain: string | null, since: string | null): Coverage {
  const others = articles.filter((a) => a.domain && a.domain !== ownDomain);
  const seen = articles.map((a) => a.seen).filter((d): d is string => Boolean(d)).sort();
  return {
    query,
    articles: others.slice(0, 12),
    independentSites: new Set(others.map((a) => a.domain)).size,
    establishedSites: [...new Set(others.map((a) => a.established).filter((n): n is string => Boolean(n)))],
    firstSeen: seen[0] ?? null,
    since,
  };
}

/** GDELT's search is slow when it answers and often doesn't, so with our own index it gets less time. */
const GDELT_TIMEOUT_MS = 10000;
const GDELT_BACKUP_TIMEOUT_MS = 5000;

/**
 * Who else reports this story: Trustek's own headline index first, then GDELT's search
 * when the index is empty or has too little to go on.
 */
export async function findCoverage(
  fetchFn: FetchLike,
  store: Store | undefined,
  story: { texts: string[]; words: string[]; ownDomain: string | null; sourceLanguage?: string },
): Promise<Coverage> {
  const { texts, words, ownDomain, sourceLanguage } = story;
  const indexed = store ? await searchHeadlines(store, texts, establishedOutlet(ownDomain) ? "trusted" : "anyone", ownDomain ? texts[0] : null).catch(() => null) : null;
  // GDELT looks for the words anywhere in an article, so its answers can be the same kind of story from another city.
  const wide = async (timeoutMs: number) => (await searchGdelt(fetchFn, words, sourceLanguage, timeoutMs)).filter((a) => !differentPlaces(texts[0], a.title));
  if (!indexed) return summarise(words.join(" "), await wide(GDELT_TIMEOUT_MS), ownDomain, null);
  const fromIndex = summarise(words.join(" "), indexed.articles, ownDomain, indexed.since);
  if (fromIndex.independentSites >= 2) return fromIndex;
  try {
    const wider = await wide(GDELT_BACKUP_TIMEOUT_MS);
    const urls = new Set(indexed.articles.map((a) => a.url));
    return summarise(words.join(" "), [...indexed.articles, ...wider.filter((a) => !urls.has(a.url))], ownDomain, null);
  } catch {
    return fromIndex;
  }
}

/** Search worldwide news coverage (GDELT, last three months). */
async function searchGdelt(fetchFn: FetchLike, words: string[], sourceLanguage: string | undefined, timeoutMs: number): Promise<CoverageArticle[]> {
  const terms = words.slice(0, 6).map((w) => (/\s/.test(w) ? `"${w}"` : w)).join(" ");
  const query = sourceLanguage ? `${terms} sourcelang:${sourceLanguage}` : terms;
  const params = new URLSearchParams({ query, mode: "artlist", format: "json", maxrecords: "75", sort: "hybridrel" });
  const response = await fetchWithTimeout(fetchFn, `https://api.gdeltproject.org/api/v2/doc/doc?${params}`, {}, timeoutMs);
  const raw = await response.text();
  if (!response.ok) throw new Error(`GDELT returned HTTP ${response.status}`);
  let body: { articles?: GdeltArticle[] } = {};
  try {
    body = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    // GDELT answers in plain text when a query is too short or too vague.
    throw new Error(raw.slice(0, 120) || "GDELT couldn't run this search");
  }
  return (body.articles ?? []).map((a) => {
    const domain = registrableDomainOf(a.url) ?? a.domain ?? "";
    return { url: a.url, title: a.title, domain, seen: gdeltDate(a.seendate), language: a.language ?? null, established: establishedOutlet(domain)?.name ?? null };
  });
}
