import { resolveDns } from "../net.ts";
import type { FetchLike, Signal } from "../types.ts";

/** Services that sit in front of a site and hide the server behind it. */
const FRONTS: Record<string, string> = { "13335": "Cloudflare", "209242": "Cloudflare", "54113": "Fastly", "20940": "Akamai", "16625": "Akamai" };

const clean = (record: string) => record.replace(/^"|"$/g, "").split("|").map((part) => part.trim());

/** "CLOUDFLARENET - Cloudflare, Inc., US" -> "Cloudflare, Inc." */
const networkName = (name: string) => name.replace(/,\s*[A-Z]{2}$/, "").replace(/^[A-Z0-9_-]+\s+-\s+/, "").trim();

/**
 * Which company's network a site is on, from Team Cymru's free IP-to-network lookup over DNS.
 * Background only: good and bad sites share the same hosts. Null when it can't be looked up.
 */
export async function hostingSignal(fetchFn: FetchLike, hostname: string): Promise<Signal | null> {
  const ip = /^\d+(\.\d+){3}$/.test(hostname) ? hostname : (await resolveDns(fetchFn, hostname, "A")).answers[0]?.data;
  if (!ip || !/^\d+(\.\d+){3}$/.test(ip)) return null;
  const origin = (await resolveDns(fetchFn, `${ip.split(".").reverse().join(".")}.origin.asn.cymru.com`, "TXT")).answers[0]?.data;
  if (!origin) return null;
  const [asns, range, country] = clean(origin);
  const asn = asns.split(" ")[0];
  if (!/^\d+$/.test(asn)) return null;
  const record = (await resolveDns(fetchFn, `AS${asn}.asn.cymru.com`, "TXT").catch(() => null))?.answers[0]?.data;
  const front = FRONTS[asn];
  const network = front ?? networkName((record && clean(record)[4]) || `network AS${asn}`);
  return {
    id: "hosting",
    category: "connection",
    label: "Who hosts it",
    status: "info",
    weight: 0,
    source: { name: "Team Cymru IP to ASN", url: "https://team-cymru.com/ip-asn-mapping" },
    summary: front
      ? `Served through ${front}, which hides where the real server is. Honest sites use ${front} too.`
      : `Runs on ${network}'s network.`,
    // The country is where the network is registered, not where the server or the scammer is.
    details: { network, hidesServer: Boolean(front), ipAddress: ip, ipRange: range || null, networkNumber: `AS${asn}`, networkRegisteredIn: country || null },
  };
}
