import { BRANDS } from "./brands.ts";
import { isOfficial } from "./checks/lookalike.ts";
import { parseTarget, redactUrl } from "./url.ts";

/**
 * Which name a community report is filed under. Usually the registrable domain, but on hosting
 * platforms it's the site's own hostname, so one bad Vercel app doesn't flag all of vercel.app.
 */
export function reportKey(input: string): { domain: string; url: string } | { error: string } {
  let target;
  try {
    target = parseTarget(input);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "That isn't a valid web address." };
  }
  if (target.platform && !target.siteLabel) {
    return { error: `Pages on ${target.platform} can't be reported by address yet. Report the page to ${target.platform} directly.` };
  }
  const domain = target.platform ? target.hostname : target.registrableDomain ?? target.hostname;
  if (!target.platform && isOfficial(target.registrableDomain)) {
    const brand = BRANDS.find((b) => b.domains.includes(target.registrableDomain!));
    return { error: `${target.registrableDomain} is an official ${brand?.name ?? "brand"} domain. If a message sent you here, the link may be fine but the message may not be.` };
  }
  return { domain, url: redactUrl(target.url.toString()) };
}
