import { fetchWithTimeout } from "../scan/net.ts";
import { registrableDomainOf } from "../scan/url.ts";
import type { FetchLike } from "../scan/types.ts";
import { establishedOutlet } from "./sources.ts";

export interface Coverage {
  query: string;
  articles: Array<{ url: string; title: string; domain: string; seen: string | null; language: string | null; established: string | null }>;
  /** Distinct sites other than the one being checked. */
  independentSites: number;
  establishedSites: string[];
  firstSeen: string | null;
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

/** Search worldwide news coverage (GDELT, last three months) for the same story. */
export async function findCoverage(fetchFn: FetchLike, words: string[], ownDomain: string | null, sourceLanguage?: string): Promise<Coverage> {
  const terms = words.slice(0, 6).map((w) => (/\s/.test(w) ? `"${w}"` : w)).join(" ");
  const query = sourceLanguage ? `${terms} sourcelang:${sourceLanguage}` : terms;
  const params = new URLSearchParams({ query, mode: "artlist", format: "json", maxrecords: "75", sort: "hybridrel" });
  const response = await fetchWithTimeout(fetchFn, `https://api.gdeltproject.org/api/v2/doc/doc?${params}`, {}, 10000);
  const raw = await response.text();
  if (!response.ok) throw new Error(`GDELT returned HTTP ${response.status}`);
  let body: { articles?: GdeltArticle[] } = {};
  try {
    body = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    // GDELT answers in plain text when a query is too short or too vague.
    throw new Error(raw.slice(0, 120) || "GDELT couldn't run this search");
  }
  const articles = (body.articles ?? []).map((a) => {
    const domain = registrableDomainOf(a.url) ?? a.domain ?? "";
    return { url: a.url, title: a.title, domain, seen: gdeltDate(a.seendate), language: a.language ?? null, established: establishedOutlet(domain)?.name ?? null };
  });
  const others = articles.filter((a) => a.domain && a.domain !== ownDomain);
  const sites = new Set(others.map((a) => a.domain));
  const seen = articles.map((a) => a.seen).filter((d): d is string => Boolean(d)).sort();
  return {
    query,
    articles: others.slice(0, 12),
    independentSites: sites.size,
    establishedSites: [...new Set(others.map((a) => a.established).filter((n): n is string => Boolean(n)))],
    firstSeen: seen[0] ?? null,
  };
}
