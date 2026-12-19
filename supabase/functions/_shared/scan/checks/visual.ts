import { hammingDistance } from "../../store.ts";
import { BRANDS } from "../brands.ts";
import { BRAND_REFS } from "../brand-refs.ts";
import { fetchWithTimeout } from "../net.ts";
import type { FetchLike, ScanEnv, Signal } from "../types.ts";
import { isOfficial } from "./lookalike.ts";

/** Hashes this close (out of 64 bits) count as "looks the same". */
export const VISUAL_MATCH_DISTANCE = 8;

export interface RenderResult {
  /** 64-bit difference hash of the screenshot, as 16 hex digits. */
  hash: string;
  finalUrl: string;
  title?: string;
}

/** Ask the screenshot worker (a sandboxed browser on Cloudflare) to render the page. */
export async function renderPage(fetchFn: FetchLike, env: ScanEnv, url: string): Promise<RenderResult> {
  const response = await fetchWithTimeout(
    fetchFn,
    env.SCREENSHOT_WORKER_URL!,
    { method: "POST", headers: { "content-type": "application/json", "x-worker-secret": env.SCREENSHOT_WORKER_SECRET ?? "" }, body: JSON.stringify({ url }) },
    20000,
  );
  if (response.status === 429) throw new Error("the screenshot service has used today's free quota");
  if (!response.ok) throw new Error(`the screenshot service returned HTTP ${response.status}`);
  const body = (await response.json()) as RenderResult;
  if (!/^[0-9a-f]{16}$/.test(body.hash ?? "")) throw new Error("the screenshot service sent an unexpected answer");
  return body;
}

/** Compare a rendered page against screenshots of real brand login pages. */
export function visualSignal(render: RenderResult, registrableDomain: string | null, refs = BRAND_REFS.visual): Signal {
  const base = { id: "visual", category: "content" as const, label: "Looks like a known login page", source: { name: "Sandboxed browser screenshot" } };
  let best: { brand: string; url: string; distance: number } | null = null;
  for (const ref of refs) {
    const distance = hammingDistance(render.hash, ref.hash);
    if (distance <= VISUAL_MATCH_DISTANCE && (!best || distance < best.distance)) best = { brand: ref.brand, url: ref.url, distance };
  }
  if (!best) {
    return { ...base, status: "ok", summary: refs.length ? `Doesn't look like any of the ${refs.length} brand login pages we compare against.` : "Rendered the page; no brand pages to compare against yet." };
  }
  const brand = BRANDS.find((b) => b.keyword === best!.brand);
  if (brand && isOfficial(registrableDomain, [brand])) {
    return { ...base, status: "ok", summary: `Looks like ${brand.name}'s login page, and it is on ${brand.name}'s own domain.` };
  }
  const name = brand?.name ?? best.brand;
  return {
    ...base,
    status: "danger",
    weight: 55,
    summary: `Looks almost identical to ${name}'s real login page (${Math.round((1 - best.distance / 64) * 100)}% match), but isn't on a ${name} domain.`,
    details: { looksLike: name, realPage: best.url, differingBits: best.distance },
  };
}
