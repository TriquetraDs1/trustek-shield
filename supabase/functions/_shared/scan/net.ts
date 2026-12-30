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
    const [a, b, c] = [Number(v4[1]), Number(v4[2]), Number(v4[3])];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      // Not all of 192.0.x.x: WordPress.com serves millions of ordinary sites from 192.0.78.x.
      (a === 192 && b === 0 && (c === 0 || c === 2)) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (!ip.includes(":")) return false;
  const groups = ipv6Groups(ip);
  // Something that looks like an address but can't be read isn't worth the risk.
  if (!groups) return true;
  const [a, b] = groups;
  // An IPv4 address written as IPv6 is judged as the IPv4 address it leads to.
  const embedded = (hi: number, lo: number) => isPrivateIp(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  if (groups.slice(0, 5).every((g) => g === 0) && (groups[5] === 0 || groups[5] === 0xffff)) return embedded(groups[6], groups[7]); // ::, ::1, ::ffff:127.0.0.1
  if (groups.slice(0, 4).every((g) => g === 0) && groups[4] === 0xffff && groups[5] === 0) return embedded(groups[6], groups[7]); // ::ffff:0:127.0.0.1
  if (a === 0x64 && b === 0xff9b) return groups.slice(2, 6).some((g) => g !== 0) || embedded(groups[6], groups[7]); // NAT64
  if (a === 0x2002) return embedded(b, groups[2]); // 6to4
  // Everything on the public internet is in 2000::/3. Teredo (2001:0::/32) and documentation (2001:db8::/32) aren't sites.
  return (a & 0xe000) !== 0x2000 || (a === 0x2001 && (b === 0 || b === 0xdb8));
}

/** The eight 16-bit parts of an IPv6 address, however it is written, or null when it isn't one. */
export function ipv6Groups(ip: string): number[] | null {
  let text = ip.toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];
  const v4 = text.match(/^(.*:)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [w, x, y, z] = v4.slice(2).map(Number);
    if ([w, x, y, z].some((n) => n > 255)) return null;
    text = `${v4[1]}${((w << 8) | x).toString(16)}:${((y << 8) | z).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const [head, tail] = halves.map((half) => (half ? half.split(":") : []));
  const missing = 8 - head.length - (tail?.length ?? 0);
  if (tail ? missing < 1 : missing !== 0) return null;
  const parts = tail ? [...head, ...Array<string>(missing).fill("0"), ...tail] : head;
  return parts.every((p) => /^[0-9a-f]{1,4}$/.test(p)) ? parts.map((p) => parseInt(p, 16)) : null;
}

const MAX_REDIRECTS = 10;

export interface SafeResponse {
  response: Response;
  finalUrl: string;
  /** Every address on the way, with what it answered. */
  hops: Array<{ url: string; status: number }>;
}

/**
 * Fetch an address a stranger chose. Follows redirects one hop at a time, and at every hop refuses
 * anything but http(s) and any host inside a private network.
 */
export async function fetchPublic(fetchFn: FetchLike, startUrl: string, headers: Record<string, string> = {}, ms = 8000): Promise<SafeResponse> {
  const hops: SafeResponse["hops"] = [];
  let current = startUrl;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const url = new URL(current);
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("The link leads to something that isn't a web page.");
    await assertPublicHost(fetchFn, url.hostname);
    const response = await fetchWithTimeout(fetchFn, current, { redirect: "manual", headers }, ms);
    hops.push({ url: current, status: response.status });
    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location) return { response, finalUrl: current, hops };
    await response.body?.cancel().catch(() => undefined);
    current = new URL(location, current).toString();
  }
  throw new Error(`Gave up after ${MAX_REDIRECTS} redirects.`);
}

/** The start of a response, up to a size and a time, so an endless or very slow one can't hold up a check. */
export async function readCapped(response: Response, maxBytes: number, ms = 8000): Promise<Uint8Array> {
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<{ done: true; value: undefined }>((stop) => (timer = setTimeout(() => stop({ done: true, value: undefined }), ms)));
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await Promise.race([reader.read(), late]);
      if (done || !value) break;
      chunks.push(value.subarray(0, maxBytes - total));
      total += chunks[chunks.length - 1].length;
    }
  } finally {
    clearTimeout(timer);
    // Not waited for: a stalled server may never confirm it.
    reader.cancel().catch(() => undefined);
  }
  const all = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    all.set(chunk, offset);
    offset += chunk.length;
  }
  return all;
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
