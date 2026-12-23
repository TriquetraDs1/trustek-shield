import { parse } from "tldts";
import { UserError } from "../errors.ts";

export interface ParsedTarget {
  url: URL;
  hostname: string;
  /** e.g. "example.co.uk" for "login.example.co.uk". Null for IP addresses. */
  registrableDomain: string | null;
  /** The domain without its public suffix, e.g. "example". */
  domainLabel: string | null;
  subdomain: string;
  publicSuffix: string | null;
  isIp: boolean;
  /**
   * Set when the address is a page on a platform where anyone can publish
   * (e.g. "vercel.app" for "paypal-login.vercel.app"). The domain's age and reputation
   * then describe the platform, not this site.
   */
  platform: string | null;
  /** The site's own name on that platform, e.g. "paypal-login". */
  siteLabel: string | null;
}

/** Free hosting and form builders, beyond the ones the Public Suffix List already marks. */
const EXTRA_PLATFORMS = new Set([
  "000webhostapp.com", "weebly.com", "glitch.me", "wixstudio.io", "webflow.io", "jimdosite.com",
  "godaddysites.com", "square.site", "carrd.co", "notion.site", "ipfs.io", "dweb.link", "forms.gle",
]);
/** On the public list of shared domains, but only the owner publishes there. */
const CLOSED_PLATFORMS = new Set(["withgoogle.com"]);
/** Platforms where the path, not the hostname, identifies the page. */
const PATH_PLATFORMS: Array<[string, RegExp]> = [
  ["Google Forms", /^docs\.google\.com\/forms\//],
  ["Google Sites", /^sites\.google\.com\//],
  ["Microsoft Forms", /^forms\.(office|microsoft)\.com\//],
];

/** Accept what people paste ("example.com", " https://x.y/path ") and return a parsed URL. */
export function parseTarget(input: string): ParsedTarget {
  let raw = input.trim();
  if (!raw) throw new UserError("Enter a website address.");
  if (raw.length > 2048) throw new UserError("That address is too long.");
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw}`;

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UserError("That doesn't look like a website address.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UserError("Only http and https addresses can be checked.");
  }
  if (url.username || url.password) {
    // Keep them for the structure check, but never send credentials anywhere.
  }

  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  const info = parse(hostname, { allowPrivateDomains: false });
  if (!info.isIp && (!info.domain || !info.publicSuffix || info.isIcann === false)) {
    throw new UserError("That address doesn't have a valid domain name.");
  }
  const privateInfo = parse(hostname, { allowPrivateDomains: true });
  let platform: string | null = null;
  let siteLabel: string | null = null;
  // Government shared domains (service.gov.uk) are on the same list as free hosting, but aren't open to anyone.
  const government = /(^|\.)gov(\.|$)/.test(info.publicSuffix ?? "");
  if (!info.isIp && !government && !CLOSED_PLATFORMS.has(privateInfo.publicSuffix ?? "") && privateInfo.isPrivate && privateInfo.publicSuffix && privateInfo.domainWithoutSuffix) {
    platform = privateInfo.publicSuffix;
    siteLabel = privateInfo.domainWithoutSuffix;
  } else if (info.domain && EXTRA_PLATFORMS.has(info.domain) && info.subdomain) {
    platform = info.domain;
    siteLabel = info.subdomain.split(".").pop() ?? null;
  } else {
    const hostPath = `${hostname}${url.pathname}`;
    const match = PATH_PLATFORMS.find(([, pattern]) => pattern.test(hostPath));
    if (match) platform = match[0];
  }

  return {
    url,
    hostname,
    platform,
    siteLabel,
    registrableDomain: info.isIp ? null : info.domain,
    domainLabel: info.isIp ? null : info.domainWithoutSuffix,
    subdomain: info.subdomain ?? "",
    publicSuffix: info.publicSuffix,
    isIp: Boolean(info.isIp),
  };
}

/** Remove query string and fragment, which can contain tokens or personal data. */
export function redactUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return url;
  }
}

/** Registrable domain of any URL or hostname, or null. */
export function registrableDomainOf(urlOrHost: string): string | null {
  try {
    const host = urlOrHost.includes("://") ? new URL(urlOrHost).hostname : urlOrHost;
    return parse(host).domain ?? null;
  } catch {
    return null;
  }
}
