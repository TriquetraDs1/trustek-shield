import type { FetchLike } from "./types.ts";

export class TimeoutError extends Error {
  constructor(ms: number) {
    super(`Timed out after ${ms} ms`);
    this.name = "TimeoutError";
  }
}

/** fetch with a hard timeout. */
export async function fetchWithTimeout(
  fetchFn: FetchLike,
  url: string,
  init: RequestInit = {},
  ms = 6000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) throw new TimeoutError(ms);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** An error that includes Google's reason code, such as SERVICE_DISABLED or BILLING_DISABLED. Never the key or project. */
export async function googleError(service: string, response: Response): Promise<Error> {
  const body = (await response.json().catch(() => null)) as { error?: { status?: string; details?: Array<{ reason?: string }> } } | null;
  const reason = body?.error?.details?.find((d) => d.reason)?.reason ?? body?.error?.status;
  return new Error(`${service} returned HTTP ${response.status}${reason && /^[A-Z_]+$/.test(reason) ? ` (${reason})` : ""}`);
}

interface DohAnswer {
  name: string;
  type: number;
  data: string;
}

export interface DnsResult {
  status: number;
  answers: DohAnswer[];
}

const DNS_TYPES = { A: 1, AAAA: 28, CNAME: 5, MX: 15, TXT: 16, NS: 2 } as const;
export type DnsType = keyof typeof DNS_TYPES;

/** Resolve DNS over HTTPS (Google Public DNS), so the same code runs everywhere. */
export async function resolveDns(fetchFn: FetchLike, name: string, type: DnsType): Promise<DnsResult> {
  const url = `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`;
  const response = await fetchWithTimeout(fetchFn, url, { headers: { accept: "application/dns-json" } }, 4000);
  if (!response.ok) throw new Error(`DNS lookup failed with HTTP ${response.status}`);
  const body = (await response.json()) as { Status: number; Answer?: DohAnswer[] };
  const wanted = DNS_TYPES[type];
  return { status: body.Status, answers: (body.Answer ?? []).filter((a) => a.type === wanted) };
}

/** True for loopback, private, link-local, carrier-grade NAT, multicast and reserved addresses. */
export function isPrivateIp(ip: string): boolean {
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (v6.includes(":")) {
    if (v6 === "::" || v6 === "::1") return true;
    const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(v6);
  }
  return false;
}

/**
 * Refuse to fetch hosts that resolve to internal addresses (SSRF protection).
 * Returns the public addresses the host resolves to.
 */
export async function assertPublicHost(fetchFn: FetchLike, hostname: string): Promise<string[]> {
  if (/^[\d.]+$/.test(hostname) || hostname.includes(":")) {
    if (isPrivateIp(hostname)) throw new Error("This address points to a private network.");
    return [hostname];
  }
  const [a, aaaa] = await Promise.all([
    resolveDns(fetchFn, hostname, "A"),
    resolveDns(fetchFn, hostname, "AAAA").catch(() => ({ status: 0, answers: [] })),
  ]);
  const ips = [...a.answers, ...aaaa.answers].map((answer) => answer.data);
  if (ips.length === 0) throw new Error("The domain doesn't resolve to any address.");
  if (ips.some(isPrivateIp)) throw new Error("This domain points to a private network.");
  return ips;
}
