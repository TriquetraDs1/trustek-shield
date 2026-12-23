import type { Store } from "../../store.ts";
import type { Signal } from "../types.ts";
import type { ParsedTarget } from "../url.ts";

const MIN_SIMILARITY = 0.7;

/** The part of an address its owner chose: "paypal-login" in paypal-login.vercel.app. */
export function chosenName(target: ParsedTarget): string {
  const host = target.hostname.replace(/^www\./, "");
  const suffix = target.platform && target.siteLabel ? target.platform : target.publicSuffix;
  return suffix && host.endsWith(`.${suffix}`) ? host.slice(0, -suffix.length - 1) : host;
}

/** Is this address, or one with nearly the same name, on the scam lists Trustek has collected? */
export async function knownScamSignal(store: Store | undefined, target: ParsedTarget): Promise<Signal[]> {
  if (!store || target.isIp) return [];
  const match = await store.matchKnownScam(target.hostname.replace(/^www\./, ""), chosenName(target), MIN_SIMILARITY);
  if (!match) return [];
  const same = match.similarity >= 1 && match.host === target.hostname.replace(/^www\./, "");
  return [
    {
      id: "known-scams",
      category: "reputation",
      label: same ? "On a public scam list" : "Nearly the same name as a known scam",
      status: "warning",
      // Public lists contain some mistakes, so this warns rather than calling the site dangerous alone.
      weight: same ? 60 : 20,
      summary: same
        ? `This address is on a public list of scam sites (${match.source}).`
        : `The name is ${Math.round(match.similarity * 100)}% similar to ${match.host}, which is on a public list of scam sites.`,
      details: { since: match.first_seen.slice(0, 10) },
    },
  ];
}
