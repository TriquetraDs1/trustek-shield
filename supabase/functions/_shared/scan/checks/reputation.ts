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

/** abuse.ch URLhaus: community-reported malware distribution sites. */
export async function urlhausSignal(fetchFn: FetchLike, env: ScanEnv, host: string): Promise<Signal> {
  const base = { id: "urlhaus", category: "reputation" as const, label: "URLhaus malware list" };
  const source = { name: "abuse.ch URLhaus", url: `https://urlhaus.abuse.ch/host/${host}/` };
  if (!env.URLHAUS_AUTH_KEY) {
    return { ...base, status: "skipped", summary: "Not set up yet: add a free URLhaus Auth-Key on the server." };
  }
  const response = await fetchWithTimeout(fetchFn, "https://urlhaus-api.abuse.ch/v1/host/", {
    method: "POST",
    headers: { "Auth-Key": env.URLHAUS_AUTH_KEY, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ host }).toString(),
  });
  if (!response.ok) throw new Error(`URLhaus returned HTTP ${response.status}`);
  const body = (await response.json()) as {
    query_status: string;
    url_count?: string;
    urls?: Array<{ url_status: string; threat: string; date_added: string }>;
  };
  if (body.query_status === "no_results") {
    return { ...base, source, status: "ok", summary: "No malware reports for this host." };
  }
  if (body.query_status !== "ok") throw new Error(`URLhaus: ${body.query_status}`);
  const urls = body.urls ?? [];
  const online = urls.filter((u) => u.url_status === "online").length;
  const latest = urls.map((u) => u.date_added).sort().pop() ?? null;
  return {
    ...base,
    source,
    status: online > 0 ? "danger" : "warning",
    weight: online > 0 ? 90 : 25,
    summary:
      online > 0
        ? `${online} malware link${online === 1 ? " is" : "s are"} active on this host right now.`
        : `This host was used to spread malware before (${urls.length} reported link${urls.length === 1 ? "" : "s"}, now offline).`,
    details: { reportedLinks: Number(body.url_count ?? urls.length), activeNow: online, lastReported: latest },
  };
}
