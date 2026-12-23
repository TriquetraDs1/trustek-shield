import { fetchWithTimeout, googleError } from "../net.ts";
import type { Advisory, FetchLike, ScanEnv, Signal } from "../types.ts";

/** Google's own explanation of each threat, which its terms ask warnings to link to. */
const THREATS: Record<string, { name: string; learnMore: Advisory["learnMore"][number] }> = {
  SOCIAL_ENGINEERING: { name: "phishing or scam", learnMore: { label: "About phishing", url: "https://developers.google.com/search/docs/monitor-debug/security/social-engineering" } },
  MALWARE: { name: "malware", learnMore: { label: "About malware", url: "https://developers.google.com/search/docs/monitor-debug/security/malware" } },
  UNWANTED_SOFTWARE: { name: "unwanted software", learnMore: { label: "About unwanted software", url: "https://developers.google.com/search/docs/monitor-debug/security/malware" } },
  POTENTIALLY_HARMFUL_APPLICATION: { name: "harmful app", learnMore: { label: "About harmful apps", url: "https://developers.google.com/android/play-protect/potentially-harmful-applications" } },
};

export const GOOGLE_ATTRIBUTION = "Advisory provided by Google";

interface Lookup {
  types: string[];
  /** When Google says this answer goes stale, in ms since 1970. */
  expiresAt: number | null;
}

/**
 * Google threat lists, through Web Risk (commercial) or Safe Browsing (non-commercial).
 * With both keys set, Safe Browsing steps in when Web Risk refuses or fails.
 */
export async function googleSignal(fetchFn: FetchLike, env: ScanEnv, urls: string[]): Promise<Signal> {
  if (env.WEB_RISK_API_KEY) {
    try {
      return toSignal(
        await webRiskLookup(fetchFn, env.WEB_RISK_API_KEY, urls),
        { name: "Google Web Risk", url: "https://cloud.google.com/web-risk" },
        "https://docs.cloud.google.com/web-risk/docs/advisory",
      );
    } catch (error) {
      if (!env.SAFE_BROWSING_API_KEY) throw error;
      console.error("Web Risk failed, using Safe Browsing:", error instanceof Error ? error.message : error);
    }
  }
  if (env.SAFE_BROWSING_API_KEY) {
    return toSignal(
      await safeBrowsingLookup(fetchFn, env.SAFE_BROWSING_API_KEY, urls),
      { name: "Google Safe Browsing", url: "https://safebrowsing.google.com/" },
      "https://developers.google.com/safe-browsing/v4/advisory",
    );
  }
  return { ...BASE, status: "skipped", summary: "Not set up yet: add a Safe Browsing or Web Risk API key on the server." };
}

async function webRiskLookup(fetchFn: FetchLike, key: string, urls: string[]): Promise<Lookup> {
  const types: string[] = [];
  let expiresAt: number | null = null;
  for (const url of urls) {
    const query = new URLSearchParams({ uri: url, key });
    for (const type of ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE"]) query.append("threatTypes", type);
    const response = await fetchWithTimeout(fetchFn, `https://webrisk.googleapis.com/v1/uris:search?${query}`);
    if (!response.ok) throw await googleError("Web Risk", response);
    const body = (await response.json()) as { threat?: { threatTypes?: string[]; expireTime?: string } };
    types.push(...(body.threat?.threatTypes ?? []));
    const expires = Date.parse(body.threat?.expireTime ?? "");
    if (!Number.isNaN(expires)) expiresAt = Math.min(expiresAt ?? expires, expires);
  }
  return { types, expiresAt };
}

/**
 * Google requires Safe Browsing answers, clean ones included, to be reused until they expire.
 * Kept per fetch function, so tests and recordings never see each other's answers.
 */
const answers = new WeakMap<FetchLike, Map<string, Lookup & { expiresAt: number }>>();
const MAX_ANSWERS = 1000;

/** Safe Browsing v5. The older v4 stops working on 31 March 2027. */
async function safeBrowsingLookup(fetchFn: FetchLike, key: string, urls: string[]): Promise<Lookup> {
  const cache = answers.get(fetchFn) ?? new Map<string, Lookup & { expiresAt: number }>();
  answers.set(fetchFn, cache);
  const cacheKey = urls.join("\n");
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached;

  // Without alt=json, v5 answers in protobuf.
  const query = new URLSearchParams({ alt: "json", key });
  for (const url of urls) query.append("urls", url);
  const response = await fetchWithTimeout(fetchFn, `https://safebrowsing.googleapis.com/v5/urls:search?${query}`);
  if (!response.ok) throw await googleError("Safe Browsing", response);
  const body = (await response.json()) as { threats?: Array<{ url?: string; threatTypes?: string[] }>; cacheDuration?: string };
  const seconds = Number.parseFloat(body.cacheDuration ?? "") || 0;
  const lookup = {
    // Google adds threat types over time and asks clients to ignore entries with ones they don't know.
    types: (body.threats ?? []).map((t) => t.threatTypes ?? []).filter((types) => types.every((type) => type in THREATS)).flat(),
    expiresAt: Date.now() + seconds * 1000,
  };
  if (cache.size >= MAX_ANSWERS) cache.clear();
  cache.set(cacheKey, lookup);
  return lookup;
}

const BASE = { id: "google-threats", category: "reputation" as const, label: "Google threat lists" };

/** Google's terms: say "suspected", never certain; credit Google; link to what the threat means. */
function toSignal({ types, expiresAt }: Lookup, source: Signal["source"], advisoryUrl: string): Signal {
  const found = [...new Set(types)];
  if (found.length === 0) {
    return { ...BASE, source, status: "ok", summary: "Not on Google's lists of suspected phishing, malware or unwanted-software sites." };
  }
  const kinds = [...new Set(found.map((type) => THREATS[type]?.name ?? type.toLowerCase().replace(/_/g, " ")))];
  return {
    ...BASE,
    source,
    status: "danger",
    weight: 100,
    summary: `Google lists this site as suspected ${kinds.join(" and ")}. It may be unsafe to open.`,
    details: { threats: kinds },
    advisory: {
      text: GOOGLE_ATTRIBUTION,
      url: advisoryUrl,
      learnMore: found.flatMap((type) => (THREATS[type] ? [THREATS[type].learnMore] : [])),
      ...(expiresAt ? { expiresAt: new Date(expiresAt).toISOString() } : {}),
    },
  };
}
