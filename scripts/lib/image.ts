import sharp from "sharp";
import { DHASH_INPUT_SIZE, dHash } from "../../supabase/functions/_shared/news/dhash.ts";

/** Same fingerprint as the browser computes (src/lib/scan/imagehash.ts). */
export async function imageHashFromBytes(bytes: Uint8Array): Promise<string> {
  const { data } = await sharp(bytes).resize(DHASH_INPUT_SIZE, DHASH_INPUT_SIZE, { fit: "fill" }).grayscale().raw().toBuffer({ resolveWithObject: true });
  return dHash(data, DHASH_INPUT_SIZE, DHASH_INPUT_SIZE);
}

export async function downloadImage(url: string, maxBytes = 8_000_000): Promise<Uint8Array> {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "Mozilla/5.0 (compatible; trustek-sync)" } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (!/^image\//.test(response.headers.get("content-type") ?? "image/")) throw new Error("not an image");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > maxBytes) throw new Error("image too large");
  return bytes;
}
