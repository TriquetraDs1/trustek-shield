import { resolveDns } from "../scan/net.ts";
import { UserError } from "../errors.ts";
import { parseTarget } from "../scan/url.ts";
import type { FetchLike } from "../scan/types.ts";

/** The DNS TXT record a business adds to prove it owns its domain. */
export const verificationRecord = (token: string) => `trustek-verify=${token}`;

export function brandDomain(input: string): { domain: string; label: string } {
  const target = parseTarget(input);
  if (!target.registrableDomain || !target.domainLabel || target.platform) throw new UserError("Enter your own domain, like yourshop.in.");
  return { domain: target.registrableDomain, label: target.domainLabel };
}

/** True when the domain has the TXT record. */
export async function hasVerificationRecord(fetchFn: FetchLike, domain: string, token: string): Promise<boolean> {
  const result = await resolveDns(fetchFn, domain, "TXT");
  return result.answers.some((a) => a.data.replace(/"/g, "").trim() === verificationRecord(token));
}
