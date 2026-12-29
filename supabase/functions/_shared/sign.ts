/**
 * Reports are signed when they are made, so a shared link can only ever show a real Trustek result.
 * Without this, anyone could share a doctored "No red flags" report for a scam site.
 */
const encoder = new TextEncoder();

async function hmac(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(text));
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const withoutSignature = (report: Record<string, unknown>) => {
  const { signature: _ignored, ...rest } = report;
  return JSON.stringify(rest);
};

export async function signReport<T extends object>(report: T, secret: string): Promise<T & { signature: string }> {
  return { ...report, signature: await hmac(secret, withoutSignature(report as Record<string, unknown>)) };
}

export async function verifyReport(report: unknown, secret: string): Promise<boolean> {
  if (!report || typeof report !== "object" || Array.isArray(report)) return false;
  const given = (report as Record<string, unknown>).signature;
  if (typeof given !== "string" || given.length !== 64) return false;
  const expected = await hmac(secret, withoutSignature(report as Record<string, unknown>));
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

/** Proof that a call comes from another of our own functions. */
export const internalToken = (name: string, secret: string) => hmac(secret, `internal:${name}`);

/** Short random id for share links: 10 characters, about 59 bits. */
export function shareId(): string {
  const alphabet = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
}
