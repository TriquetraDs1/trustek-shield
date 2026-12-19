import { BRANDS } from "../brands.ts";
import { BRAND_REFS } from "../brand-refs.ts";
import { assertPublicHost, fetchWithTimeout } from "../net.ts";
import type { FetchLike, Signal } from "../types.ts";
import { isOfficial } from "./lookalike.ts";

const MAX_ICON_BYTES = 200_000;

/** The page's declared icon, or /favicon.ico. */
export function faviconUrl(html: string | null, pageUrl: string): string {
  const links = html?.match(/<link\b[^>]*>/gi) ?? [];
  for (const tag of links) {
    const rel = tag.match(/\brel\s*=\s*["']?([^"'>]+)/i)?.[1]?.toLowerCase() ?? "";
    const href = tag.match(/\bhref\s*=\s*["']?([^"' >]+)/i)?.[1];
    if (href && /(^|\s)(shortcut\s+)?icon(\s|$)/.test(rel)) {
      try {
        return new URL(href, pageUrl).toString();
      } catch {
        break;
      }
    }
  }
  return new URL("/favicon.ico", pageUrl).toString();
}

export async function sha256Hex(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Phishing kits usually copy the real brand's icon file byte for byte.
 * Returns null when there are no reference icons or the site has no icon.
 */
export async function faviconSignal(
  fetchFn: FetchLike,
  html: string | null,
  pageUrl: string,
  registrableDomain: string | null,
  refs: Record<string, string> = BRAND_REFS.favicons,
): Promise<Signal | null> {
  if (Object.keys(refs).length === 0 || pageUrl.startsWith("data:")) return null;
  const iconUrl = faviconUrl(html, pageUrl);
  if (!/^https?:/.test(iconUrl)) return null;
  await assertPublicHost(fetchFn, new URL(iconUrl).hostname);
  const response = await fetchWithTimeout(fetchFn, iconUrl, { redirect: "follow" }, 4000);
  if (!response.ok) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_ICON_BYTES) return null;
  const hash = await sha256Hex(bytes);
  const keyword = refs[hash];
  const base = { id: "favicon", category: "content" as const, label: "Site icon" };
  if (!keyword) return { ...base, status: "ok", summary: `The site icon isn't a copy of any of the ${new Set(Object.values(refs)).size} brand icons we know.` };
  const brand = BRANDS.find((b) => b.keyword === keyword);
  if (!brand || isOfficial(registrableDomain, [brand])) {
    return { ...base, status: "ok", summary: `Uses ${brand?.name ?? "the brand"}'s own icon on an official ${brand?.name ?? ""} domain.`.replace("  ", " ") };
  }
  return {
    ...base,
    status: "danger",
    weight: 60,
    summary: `Uses an exact copy of ${brand.name}'s site icon, but this isn't a ${brand.name} domain.`,
    details: { copies: brand.name, iconUrl },
  };
}
