import type { ScamCategory } from "../store.ts";

/**
 * Every address on the public scam lists, about a million, in under 10 MB. The known_scams table holds
 * full details for 300,000, which is all the free database has room for; this holds only enough to say
 * "yes, this exact address is listed, as this kind".
 *
 * Each address becomes 48 bits of its SHA-256 hash. The first 12 pick one of 4,096 parts, so a check reads
 * one row of about 2 KB. In that row each address is the next 36 bits after its kind: 5 bytes. Two different
 * addresses share all 48 bits about once in 280 million million, so with a million listed the chance that
 * an address is taken for another is about 1 in 280 million.
 */
export const PARTS = 4096;
const SIZE = 5;
const KINDS: ScamCategory[] = ["phishing", "scam", "fraud", "betting"];

async function place(host: string): Promise<{ part: number; rest: number[] }> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(host)));
  return { part: (hash[0] << 4) | (hash[1] >> 4), rest: [hash[1] & 15, hash[2], hash[3], hash[4], hash[5]] };
}

const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));

/** Every part, empty ones too, so an address taken off the lists goes from the saved copy as well. */
export async function buildScamIndex(rows: Array<{ host: string; category: ScamCategory }>): Promise<Array<{ part: number; data: string }>> {
  const parts: number[][] = Array.from({ length: PARTS }, () => []);
  for (const { host, category } of rows) {
    const { part, rest } = await place(host);
    parts[part].push((KINDS.indexOf(category) << 4) | rest[0], ...rest.slice(1));
  }
  return parts.map((bytes, part) => ({ part, data: toBase64(new Uint8Array(bytes)) }));
}

/** What kind of list this exact address is on, or null. */
export async function lookUpScamIndex(read: (part: number) => Promise<string | null>, host: string): Promise<ScamCategory | null> {
  const { part, rest } = await place(host);
  const data = atob((await read(part)) ?? "");
  for (let i = 0; i + SIZE <= data.length; i += SIZE) {
    if ((data.charCodeAt(i) & 15) === rest[0] && rest.slice(1).every((byte, n) => data.charCodeAt(i + 1 + n) === byte)) return KINDS[data.charCodeAt(i) >> 4] ?? null;
  }
  return null;
}
