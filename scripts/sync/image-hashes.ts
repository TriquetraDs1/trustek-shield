/**
 * Build the archive of fact-checked images. For each new fact-check saved by the sync function,
 * fetch the article's main image (og:image), fingerprint it, and store the fingerprint.
 * News check then compares uploaded pictures against these.
 *
 *   npx tsx scripts/sync/image-hashes.ts [--limit 100]
 *   npx tsx scripts/sync/image-hashes.ts --add <image url> --label "what the image claims" --source <fact-check url> [--rating false]
 *
 * Limitation: some fact-checkers stamp "FAKE" over the picture or use a collage, which changes the
 * fingerprint. Add important images by hand with --add (from the original viral copy) when that happens.
 */
import { hexToSigned64 } from "../../supabase/functions/_shared/store.ts";
import { downloadImage, imageHashFromBytes } from "../lib/image.ts";
import { arg } from "../lib/env-store.ts";

const URL_ = process.env.SUPABASE_URL?.replace(/\/$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_ || !KEY) {
  console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}
const headers = { apikey: KEY, authorization: `Bearer ${KEY}`, "content-type": "application/json" };

async function rest(path: string, init: RequestInit = {}) {
  const response = await fetch(`${URL_}/rest/v1${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) } });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status} ${await response.text()}`);
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

async function saveHash(hash: string, label: string, source: string, publisher: string | null, rating: string | null) {
  await rest("/image_hashes?on_conflict=hash,source_url", {
    method: "POST",
    headers: { prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify({ hash: hexToSigned64(hash), label: label.slice(0, 300), source_url: source, publisher, rating }),
  });
}

export function ogImage(html: string, pageUrl: string): string | null {
  const tag = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]*>/i)?.[0];
  const content = tag?.match(/content=["']([^"']+)["']/i)?.[1];
  if (!content) return null;
  try {
    return new URL(content.replace(/&amp;/g, "&"), pageUrl).toString();
  } catch {
    return null;
  }
}

async function main() {
  const add = arg("add", "");
  if (add) {
    const hash = await imageHashFromBytes(await downloadImage(add));
    await saveHash(hash, arg("label", "Debunked image"), arg("source", add), arg("publisher", "") || null, arg("rating", "false"));
    console.log(`Saved ${hash}`);
    return;
  }
  const limit = Number(arg("limit", "100"));
  const rows = (await rest(`/fact_checks?select=url,claim,publisher,rating&image_checked=eq.false&order=created_at.desc&limit=${limit}`)) as Array<{ url: string; claim: string; publisher: string; rating: string }>;
  let saved = 0;
  for (const row of rows) {
    try {
      const page = await fetch(row.url, { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "Mozilla/5.0 (compatible; trustek-sync)" } });
      const image = page.ok ? ogImage(await page.text(), row.url) : null;
      if (image) {
        await saveHash(await imageHashFromBytes(await downloadImage(image)), row.claim, row.url, row.publisher, row.rating);
        saved++;
      }
    } catch (error) {
      console.warn(`${row.url}: ${(error as Error).message}`);
    }
    await rest(`/fact_checks?url=eq.${encodeURIComponent(row.url)}`, { method: "PATCH", headers: { prefer: "return=minimal" }, body: JSON.stringify({ image_checked: true }) });
  }
  console.log(`Checked ${rows.length} fact-checks, saved ${saved} image fingerprints.`);
  if (rows.length >= 20 && !saved) throw new Error("Not one picture could be fingerprinted.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
