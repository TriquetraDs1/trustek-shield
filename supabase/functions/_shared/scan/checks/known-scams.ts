import type { KnownScamMatch, Store } from "../../store.ts";
import type { Signal } from "../types.ts";
import { lookUpScamIndex } from "../scam-index.ts";
import type { ParsedTarget } from "../url.ts";

const MIN_SIMILARITY = 0.7;

/** Without a source and date when the address is only in the short list. */
type Match = Omit<KnownScamMatch, "source" | "first_seen"> & Partial<Pick<KnownScamMatch, "source" | "first_seen">>;

/** The part of an address its owner chose: "paypal-login" in paypal-login.vercel.app. */
export function chosenName(target: ParsedTarget): string {
  const host = target.hostname.replace(/^www\./, "");
  const suffix = target.platform && target.siteLabel ? target.platform : target.publicSuffix;
  return suffix && host.endsWith(`.${suffix}`) ? host.slice(0, -suffix.length - 1) : host;
}

/** Is this address, or one with nearly the same name, on the scam lists Trustek has collected? */
export async function knownScamSignal(store: Store | undefined, target: ParsedTarget): Promise<Signal[]> {
  if (!store || target.isIp) return [];
  const host = target.hostname.replace(/^www\./, "");
  const [detailed, listed] = await Promise.all([
    store.matchKnownScam(host, chosenName(target), MIN_SIMILARITY),
    // Only adds addresses there was no room for in the first list, so a failure here hides nothing it would have shown.
    lookUpScamIndex((part) => store.scamIndexPart(part), host).catch(() => null),
  ]);
  const isSame = (m: Match | null) => m !== null && m.similarity >= 1 && m.host === host;
  const match: Match | null = !isSame(detailed) && listed ? { host, category: listed, similarity: 1 } : detailed;
  if (!match) return [];
  const same = isSame(match);
  const from = match.source ? ` (${match.source})` : "";
  const since: Record<string, string> = match.first_seen ? { since: match.first_seen.slice(0, 10) } : {};
  if (match.category === "betting") {
    // Only exact matches reach here (the database never matches betting sites by similar name).
    return [
      {
        id: "known-scams",
        category: "reputation",
        label: "Listed as a betting or gambling site",
        status: "warning",
        weight: 40,
        summary: `This address is on a public list of betting and gambling sites${from}. Real-money online betting is banned in India (Online Gaming Act, 2025), so money paid to such a site has no legal protection.`,
        details: { ...since, category: "betting" },
      },
    ];
  }
  const kind = match.category === "fraud" ? "fraud" : "scam";
  return [
    {
      id: "known-scams",
      category: "reputation",
      label: same ? `On a public ${kind} list` : `Nearly the same name as a known ${kind} site`,
      status: "warning",
      // Public lists contain some mistakes, so this warns rather than calling the site dangerous alone.
      weight: same ? 60 : 20,
      summary: same
        ? `This address is on a public list of ${kind} sites${from}.`
        : `The name is ${Math.round(match.similarity * 100)}% similar to ${match.host}, which is on a public list of ${kind} sites.`,
      details: { ...since, category: match.category ?? "phishing" },
    },
  ];
}
