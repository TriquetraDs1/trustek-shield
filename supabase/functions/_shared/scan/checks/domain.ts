import { fetchWithTimeout, resolveDns } from "../net.ts";
import { rdapUrls } from "../rdap-servers.ts";
import type { FetchLike, Signal } from "../types.ts";

interface RdapEvent {
  eventAction: string;
  eventDate: string;
}
interface RdapEntity {
  roles?: string[];
  vcardArray?: [string, Array<[string, unknown, string, string]>];
  entities?: RdapEntity[];
}
interface RdapDomain {
  events?: RdapEvent[];
  entities?: RdapEntity[];
  status?: string[];
  nameservers?: Array<{ ldhName?: string }>;
}

const DAY = 24 * 60 * 60 * 1000;

const registrarName = (entities: RdapEntity[] = []) => {
  const registrar = entities.find((entity) => entity.roles?.includes("registrar"));
  const fn = registrar?.vcardArray?.[1]?.find((field) => field[0] === "fn");
  return fn ? String(fn[3]) : null;
};

/** Where the registrar takes complaints about a domain it sold. */
function abuseContact(entities: RdapEntity[] = []): { email: string | null; phone: string | null } {
  const registrar = entities.find((entity) => entity.roles?.includes("registrar"));
  const contact = [...(registrar?.entities ?? []), ...entities].find((entity) => entity.roles?.includes("abuse"));
  const field = (name: string) => {
    const value = contact?.vcardArray?.[1]?.find((f) => f[0] === name)?.[3];
    return typeof value === "string" ? value.replace(/^(tel|mailto):/i, "").trim() : null;
  };
  const email = field("email");
  // This ends up in a mailto: link, so only a plain address is accepted.
  return { email: email && /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(email) ? email : null, phone: field("tel") };
}

/** Ask the registry itself, then rdap.org. "Not found" is a real answer, so it isn't retried. */
async function lookUpRdap(fetchFn: FetchLike, domain: string): Promise<Response> {
  let failure: unknown = null;
  let last: Response | null = null;
  for (const url of rdapUrls(domain)) {
    try {
      const response = await fetchWithTimeout(fetchFn, url, { headers: { accept: "application/rdap+json" } }, 5000);
      if (response.ok || response.status === 404) return response;
      last = response;
    } catch (error) {
      failure = error;
    }
  }
  if (last) return last;
  throw failure;
}

/** Domain age and registration details from RDAP, the modern replacement for WHOIS. */
export async function domainAgeSignal(fetchFn: FetchLike, domain: string, now: Date): Promise<Signal> {
  const base = { id: "domain-age", category: "domain" as const, label: "Domain age" };
  const source = { name: "RDAP registry data", url: `https://rdap.org/domain/${domain}` };
  const response = await lookUpRdap(fetchFn, domain);
  if (response.status === 404) {
    return { ...base, source, status: "warning", weight: 15, summary: "The domain registry has no record of this domain. It may be unregistered or very new." };
  }
  if (!response.ok) throw new Error(`Registry lookup returned HTTP ${response.status}`);
  const body = (await response.json()) as RdapDomain;
  const eventDate = (action: string) => body.events?.find((event) => event.eventAction === action)?.eventDate ?? null;
  const registered = eventDate("registration");
  const expires = eventDate("expiration");
  const registrar = registrarName(body.entities);
  const abuse = abuseContact(body.entities);
  const nameServers = (body.nameservers ?? []).map((n) => n.ldhName?.toLowerCase()).filter((n): n is string => Boolean(n)).slice(0, 4);
  const details = { registered, expires, registrar, registrarAbuseEmail: abuse.email, registrarAbusePhone: abuse.phone, nameServers, registryStatus: body.status ?? [] };

  if (!registered) {
    return { ...base, source, details, status: "info", summary: "The registry doesn't publish when this domain was registered." };
  }
  const ageDays = Math.floor((now.getTime() - new Date(registered).getTime()) / DAY);
  const when = new Date(registered).toISOString().slice(0, 10);
  const ageText = ageDays < 1 ? "today" : ageDays === 1 ? "1 day ago" : `${ageDays} days ago`;
  if (ageDays < 14) {
    return { ...base, source, details, status: "danger", weight: 40, summary: `Registered ${ageText} (${when}). Most phishing sites are only days old.` };
  }
  if (ageDays < 90) {
    return { ...base, source, details, status: "warning", weight: 20, summary: `Registered ${ageText} (${when}). New domains deserve extra care.` };
  }
  const years = Math.floor(ageDays / 365);
  return {
    ...base,
    source,
    details,
    status: "ok",
    summary: years >= 1 ? `Registered ${years} year${years === 1 ? "" : "s"} ago (${when}).` : `Registered ${ageText} (${when}).`,
  };
}

/** DNS records: does it resolve, and is email set up like a real organisation's. */
export async function dnsSignals(fetchFn: FetchLike, hostname: string, domain: string): Promise<Signal[]> {
  const source = { name: "Google Public DNS", url: "https://dns.google/" };
  const [a, mx, spf, dmarc] = await Promise.all([
    resolveDns(fetchFn, hostname, "A"),
    resolveDns(fetchFn, domain, "MX"),
    resolveDns(fetchFn, domain, "TXT"),
    resolveDns(fetchFn, `_dmarc.${domain}`, "TXT"),
  ]);
  const signals: Signal[] = [];
  if (a.status === 3) {
    signals.push({ id: "dns-resolves", category: "domain", label: "Domain exists", source, status: "warning", weight: 15, summary: "This domain doesn't exist in DNS. The link is broken or the site was taken down." });
    return signals;
  }
  signals.push({
    id: "dns-resolves",
    category: "domain",
    label: "Domain exists",
    source,
    status: a.answers.length ? "ok" : "info",
    summary: a.answers.length ? `Resolves to ${a.answers.map((x) => x.data).slice(0, 3).join(", ")}.` : "The domain exists but has no web address (A record).",
  });

  const hasMx = mx.answers.length > 0;
  const hasSpf = spf.answers.some((r) => r.data.replace(/"/g, "").startsWith("v=spf1"));
  const hasDmarc = dmarc.answers.some((r) => r.data.replace(/"/g, "").startsWith("v=DMARC1"));
  const missing = [!hasMx && "a mail server (MX)", !hasSpf && "SPF", !hasDmarc && "DMARC"].filter(Boolean) as string[];
  signals.push({
    id: "email-setup",
    category: "domain",
    label: "Email setup",
    source,
    status: missing.length === 0 ? "ok" : "info",
    weight: missing.length === 3 ? 5 : 0,
    summary:
      missing.length === 0
        ? "Has a mail server, SPF and DMARC, like most established organisations."
        : `Missing ${missing.join(", ").replace(/, ([^,]*)$/, " and $1")}. Common for small sites, but established businesses usually have these.`,
    details: { mailServers: mx.answers.map((r) => r.data).slice(0, 5), spf: hasSpf, dmarc: hasDmarc },
  });
  return signals;
}

interface CertificateEntry {
  not_before: string;
  issuer_name: string;
  /** Addresses the certificate covers, one a line. */
  name_value?: string;
}

/** First certificate seen in public Certificate Transparency logs. */
export async function certificateHistorySignal(fetchFn: FetchLike, domain: string, now: Date): Promise<Signal> {
  const base = { id: "certificate-history", category: "connection" as const, label: "Certificate history" };
  let entries: CertificateEntry[];
  let source = { name: "Certificate Transparency logs (crt.sh)", url: `https://crt.sh/?q=${domain}` };
  try {
    const response = await fetchWithTimeout(fetchFn, `https://crt.sh/?q=${encodeURIComponent(domain)}&output=json&exclude=expired`, {}, 5000);
    if (!response.ok) throw new Error(`crt.sh returned HTTP ${response.status}`);
    entries = (await response.json()) as CertificateEntry[];
  } catch (crtError) {
    // crt.sh is often overloaded. Cert Spotter reads the same public logs and has a free, keyless API.
    try {
      entries = await certSpotter(fetchFn, domain, now);
      source = { name: "Certificate Transparency logs (Cert Spotter)", url: `https://sslmate.com/ct_search_api/` };
    } catch (spotterError) {
      const reason = (e: unknown) => (e instanceof Error ? e.message.replace(/\.$/, "") : "no answer");
      throw new Error(`neither public log search answered (crt.sh: ${reason(crtError)}; Cert Spotter: ${reason(spotterError)}).`);
    }
  }
  if (entries.length === 0) {
    return { ...base, source, status: "info", summary: "No current certificates found in public logs." };
  }
  const first = entries.map((e) => e.not_before).sort()[0];
  const days = Math.floor((now.getTime() - new Date(first + "Z").getTime()) / DAY);
  const issuers = [...new Set(entries.map((e) => (e.issuer_name.match(/O=([^,]+)/)?.[1] ?? e.issuer_name).trim()))].slice(0, 3);
  const names = [...new Set(entries.flatMap((e) => (e.name_value ?? "").toLowerCase().split("\n")).filter(Boolean))].sort().slice(0, 12);
  return {
    ...base,
    source,
    details: { oldestCurrentCertificate: first.slice(0, 10), issuers, certificates: entries.length, addressesCovered: names },
    status: days < 7 ? "warning" : "ok",
    weight: days < 7 ? 10 : 0,
    summary: days < 7 ? `Its oldest current certificate was issued ${days} day${days === 1 ? "" : "s"} ago.` : `Has current certificates from ${issuers.join(", ")}.`,
  };
}

/** Current certificates for a domain from Cert Spotter (SSLMate), in the same shape as crt.sh. */
async function certSpotter(fetchFn: FetchLike, domain: string, now: Date): Promise<CertificateEntry[]> {
  const ask = (subdomains: string) =>
    fetchWithTimeout(fetchFn, `https://api.certspotter.com/v1/issuances?domain=${encodeURIComponent(domain)}${subdomains}&expand=issuer&expand=dns_names`, {}, 6000);
  let response = await ask("&include_subdomains=true");
  // Whole domains have a much smaller free allowance than single names, and the single name still gives the dates.
  if (response.status === 429) response = await ask("");
  if (!response.ok) throw new Error(`Cert Spotter returned HTTP ${response.status}`);
  const rows = (await response.json()) as Array<{ not_before: string; not_after: string; dns_names?: string[]; issuer?: { friendly_name?: string; name?: string } }>;
  return rows
    .filter((r) => new Date(r.not_after) > now)
    .map((r) => ({ not_before: r.not_before.replace(/Z$/, "").replace(/\.\d+$/, ""), issuer_name: `O=${r.issuer?.friendly_name ?? r.issuer?.name ?? "unknown"}`, name_value: r.dns_names?.join("\n") }));
}
