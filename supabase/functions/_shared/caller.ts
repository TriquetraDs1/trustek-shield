import { ipv6Groups } from "./scan/net.ts";

/**
 * What counts as one caller. Every home and phone on IPv6 gets a block of 2^64 addresses, so a limit or
 * a "three different people reported this" rule on single addresses could be passed by one person.
 */
export function callerNetwork(address: string): string {
  const groups = address.includes(":") ? ipv6Groups(address) : null;
  if (!groups) return address;
  // An IPv4 caller written as IPv6 is one address, not a block.
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) return `${groups[6] >> 8}.${groups[6] & 255}.${groups[7] >> 8}.${groups[7] & 255}`;
  return `${groups.slice(0, 4).map((g) => g.toString(16)).join(":")}::/64`;
}

/** Compare a secret without giving away, through the time it takes, how much of a guess was right. */
export async function sameSecret(given: string | null, secret: string | undefined): Promise<boolean> {
  if (!given || !secret) return false;
  const [a, b] = await Promise.all([given, secret].map(async (text) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))));
  return a.reduce((diff, byte, i) => diff | (byte ^ b[i]), 0) === 0;
}
