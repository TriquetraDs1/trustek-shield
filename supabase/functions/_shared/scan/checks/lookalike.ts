import { BRANDS, OFFICIAL_DOMAINS, type Brand } from "../brands.ts";
import { parseTarget, type ParsedTarget } from "../url.ts";
import type { Signal } from "../types.ts";

/** Words phishing domains add to a brand name to look official. */
export const DECEPTIVE_WORDS = [
  "login", "log-in", "signin", "sign-in", "secure", "security", "verify", "verification", "account",
  "update", "support", "help", "service", "kyc", "wallet", "bank", "banking", "auth", "confirm",
  "unlock", "recover", "recovery", "billing", "payment", "refund", "reward", "bonus", "gift", "claim",
  "alert", "notice", "official", "customer", "care",
];

const CONFUSABLES: Array<[RegExp, string]> = [
  [/rn/g, "m"],
  [/vv/g, "w"],
  [/0/g, "o"],
  [/1/g, "l"],
  [/3/g, "e"],
  [/4/g, "a"],
  [/5/g, "s"],
  [/7/g, "t"],
  [/8/g, "b"],
  [/\|/g, "l"],
];

/** Replace characters people use to fake letters ("paypa1" -> "paypal"). */
export function deconfuse(value: string): string {
  return CONFUSABLES.reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), value.toLowerCase());
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = previous[j];
      previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return previous[b.length];
}

export const isOfficial = (domain: string | null, brands: Brand[] = BRANDS) =>
  domain !== null && (brands === BRANDS ? OFFICIAL_DOMAINS.has(domain) : brands.some((b) => b.domains.includes(domain)));

/** Endings that only checked organisations can register: Indian banks (RBI rule), government, and brands' own endings. */
const RESTRICTED_SUFFIXES = new Set(["bank.in", "gov.in", "nic.in", "mil.in", "microsoft", "google", "apple", "amazon", "sbi"]);

/** Names in their own right that are a letter or two from a brand's: "cloud" from iCloud, "overdrive" (the library app) from OneDrive. */
const NOT_TYPOS = new Set(["cloud", "overdrive"]);

interface Match {
  brand: Brand;
  reason: string;
  severity: "danger" | "warning";
  /** The brand's name is only in the subdomain, with no word like login or verify. */
  subdomainOnly?: boolean;
}

export function findLookalike(target: ParsedTarget, brands: Brand[] = BRANDS): Match | null {
  if (target.isIp || !target.domainLabel) return null;
  if (target.publicSuffix && RESTRICTED_SUFFIXES.has(target.publicSuffix)) return null;
  const onPlatform = Boolean(target.platform && target.siteLabel);
  if (isOfficial(target.registrableDomain, brands) && !onPlatform) return null;

  // On hosting platforms, judge the site's own name ("paypal-login" in paypal-login.vercel.app).
  const label = (onPlatform ? target.siteLabel! : target.domainLabel).toLowerCase();
  const labelTokens = label.split("-").filter(Boolean);
  const subdomain = onPlatform ? target.hostname.slice(0, Math.max(0, target.hostname.length - target.platform!.length - label.length - 2)) : target.subdomain;
  const subTokens = subdomain.toLowerCase().split(/[.-]/).filter(Boolean);
  const host = target.hostname;
  const hasDeceptiveWord = DECEPTIVE_WORDS.some((word) => host.includes(word));
  const squashed = deconfuse(label.replace(/-/g, ""));

  let best: Match | null = null;
  const consider = (match: Match) => {
    if (!best || (best.severity === "warning" && match.severity === "danger")) best = match;
  };

  for (const brand of brands) {
    const keyword = brand.keyword;

    // A real address used as a prefix: office.com.go.example.com
    const embedded = brand.domains.find((d) => d.split(".")[0].length >= 4 && `.${host}`.includes(`.${d}.`));
    if (embedded) {
      consider({ brand, severity: "danger", reason: `The address starts like ${brand.name}'s real site (${embedded}), but it really belongs to ${target.registrableDomain}.` });
      continue;
    }

    // Everyday words need more evidence than the word itself.
    if (brand.commonWord) {
      if (hasDeceptiveWord && [...labelTokens, ...subTokens].includes(keyword)) {
        consider({ brand, severity: onPlatform ? "danger" : "warning", reason: `Uses the name "${brand.name}" together with words like login, verify or help, on a domain ${brand.name} doesn't use.` });
      }
      continue;
    }

    // Brand name in the subdomain of someone else's domain: paypal.com.secure-check.xyz
    if (subTokens.some((token) => deconfuse(token) === keyword)) {
      consider({ brand, severity: "danger", subdomainOnly: !hasDeceptiveWord, reason: `"${brand.name}" appears in the subdomain, but the site is really ${target.registrableDomain}.` });
      continue;
    }

    // Misspelt brand in the subdomain, next to a scam word: amazonn.com-verification.example.site
    if (keyword.length >= 6 && hasDeceptiveWord && subTokens.some((token) => !NOT_TYPOS.has(token) && levenshtein(deconfuse(token), keyword) === 1)) {
      consider({ brand, severity: "danger", reason: `A misspelling of "${brand.name}" appears in the subdomain, but the site is really ${target.registrableDomain}.` });
      continue;
    }

    // Faked letters: paypa1.com, g00gle.com, rnicrosoft.com
    if (keyword.length >= 4 && squashed === keyword && label !== keyword) {
      consider({ brand, severity: "danger", reason: `"${label}" imitates "${keyword}" by swapping look-alike characters.` });
      continue;
    }

    // Same brand word on another domain ending: paypal.co.xyz, hdfc-bank-kyc.in
    const brandToken = labelTokens.some((token) => deconfuse(token) === keyword) || squashed === keyword;
    if (brandToken) {
      consider({
        brand,
        // Real brands do publish on platforms (e.g. microsoft.github.io), so a bare brand name there is only a warning.
        severity: hasDeceptiveWord || (labelTokens.length === 1 && !onPlatform) ? "danger" : "warning",
        reason: hasDeceptiveWord
          ? `Uses the name "${brand.name}" together with words like login, verify or KYC, on a domain ${brand.name} doesn't use.`
          : `Uses the name "${brand.name}", but ${brand.name}'s real sites are ${brand.domains.slice(0, 3).join(", ")}.`,
      });
      continue;
    }

    // Brand glued to a scam word: paypalsecure.com, sbikycupdate.com
    if (keyword.length >= 3 && hasDeceptiveWord && squashed.includes(keyword)) {
      const withoutBrand = squashed.replace(keyword, "");
      if (DECEPTIVE_WORDS.some((word) => withoutBrand.includes(word.replace("-", "")))) {
        consider({ brand, severity: "danger", reason: `Combines "${brand.name}" with words like login, verify or KYC on a domain ${brand.name} doesn't use.` });
        continue;
      }
    }

    // Typos: paypall.com, netfliix.com, amazom.com
    // (Short brand words are skipped: "steam" vs "stream" is a real word, not a typo.)
    if (keyword.length >= 6 && !NOT_TYPOS.has(label)) {
      const distance = levenshtein(squashed, keyword);
      const limit = keyword.length >= 8 ? 2 : 1;
      if (distance > 0 && distance <= limit) {
        consider({ brand, severity: "danger", reason: `"${label}" is one or two letters away from "${keyword}".` });
      }
    }
  }
  return best;
}

export function lookalikeSignal(target: ParsedTarget): Signal {
  const base = { id: "lookalike", category: "address" as const, label: "Lookalike of a known brand" };
  if (target.isIp) {
    return { ...base, status: "info", summary: "Not checked, because the address is a raw IP address." };
  }
  if (isOfficial(target.registrableDomain) && !target.platform) {
    const brand = BRANDS.find((b) => b.domains.includes(target.registrableDomain!));
    return { ...base, status: "ok", summary: `${target.registrableDomain} is an official ${brand?.name ?? "brand"} domain.` };
  }
  const match = findLookalike(target);
  if (!match) {
    return { ...base, status: "ok", summary: `Doesn't imitate any of the ${BRANDS.length} brands most often copied by scammers.` };
  }
  return {
    ...base,
    status: match.severity,
    summary: match.reason,
    details: { impersonates: match.brand.name, realDomains: match.brand.domains.slice(0, 5) },
    ...(match.subdomainOnly ? { subdomainOnly: true } : {}),
    weight: match.severity === "danger" ? 45 : 20,
  };
}

/** When a harmless-looking link lands on another domain, judge that address too. */
export function destinationLookalikeSignal(target: ParsedTarget, finalUrl: string): Signal | null {
  let destination: ParsedTarget;
  try {
    destination = parseTarget(finalUrl);
  } catch {
    return null; // Not a normal public address; other checks cover that.
  }
  if (destination.hostname === target.hostname || findLookalike(target)) return null;
  const match = findLookalike(destination);
  if (!match) return null;
  return {
    id: "lookalike-destination",
    category: "address",
    label: "Ends up on a lookalike address",
    status: match.severity,
    summary: `The link leads to ${destination.hostname}. ${match.reason}`,
    details: { impersonates: match.brand.name, realDomains: match.brand.domains.slice(0, 5) },
    weight: match.severity === "danger" ? 45 : 20,
  };
}
