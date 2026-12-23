import { fetchWithTimeout } from "../net.ts";
import type { FetchLike, ScanEnv, Signal } from "../types.ts";

const THREAT_NAMES: Record<string, string> = {
  MALWARE: "malware",
  SOCIAL_ENGINEERING: "phishing or scam",
  UNWANTED_SOFTWARE: "unwanted software",
  POTENTIALLY_HARMFUL_APPLICATION: "harmful app",
  SOCIAL_ENGINEERING_EXTENDED_COVERAGE: "phishing or scam",
};

/** Google threat lists, through Web Risk (commercial) or Safe Browsing (non-commercial). */
export async function googleSignal(fetchFn: FetchLike, env: ScanEnv, urls: string[]): Promise<Signal> {
  const base = { id: "google-threats", category: "reputation" as const, label: "Google threat lists" };

  if (env.WEB_RISK_API_KEY) {
    const source = { name: "Google Web Risk", url: "https://cloud.google.com/web-risk" };
    const found: string[] = [];
    for (const url of urls) {
      const query = new URLSearchParams({ uri: url, key: env.WEB_RISK_API_KEY });
      for (const type of ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE"]) query.append("threatTypes", type);
      const response = await fetchWithTimeout(fetchFn, `https://webrisk.googleapis.com/v1/uris:search?${query}`);
      if (!response.ok) throw new Error(`Web Risk returned HTTP ${response.status}`);
      const body = (await response.json()) as { threat?: { threatTypes?: string[] } };
      for (const type of body.threat?.threatTypes ?? []) found.push(THREAT_NAMES[type] ?? type.toLowerCase());
    }
    return listed(base, source, found);
  }

  if (env.SAFE_BROWSING_API_KEY) {
    const source = { name: "Google Safe Browsing", url: "https://safebrowsing.google.com/" };
    const response = await fetchWithTimeout(
      fetchFn,
      `https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(env.SAFE_BROWSING_API_KEY)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          client: { clientId: "trustek-shield", clientVersion: "1.0" },
          threatInfo: {
            threatTypes: ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE", "POTENTIALLY_HARMFUL_APPLICATION"],
            platformTypes: ["ANY_PLATFORM"],
            threatEntryTypes: ["URL"],
            threatEntries: urls.map((url) => ({ url })),
          },
        }),
      },
    );
    if (!response.ok) throw new Error(`Safe Browsing returned HTTP ${response.status}`);
    const body = (await response.json()) as { matches?: Array<{ threatType: string }> };
    return listed(base, source, (body.matches ?? []).map((m) => THREAT_NAMES[m.threatType] ?? m.threatType.toLowerCase()));
  }

  return { ...base, status: "skipped", summary: "Not set up yet: add a Web Risk or Safe Browsing API key on the server." };
}

function listed(base: Pick<Signal, "id" | "category" | "label">, source: Signal["source"], found: string[]): Signal {
  const kinds = [...new Set(found)];
  if (kinds.length === 0) {
    return { ...base, source, status: "ok", summary: "Not on Google's lists of phishing, malware or unwanted-software sites." };
  }
  return { ...base, source, status: "danger", weight: 100, summary: `Google lists this site for ${kinds.join(" and ")}.`, details: { threats: kinds } };
}

