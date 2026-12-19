import { DHASH_INPUT_SIZE, dHash, rgbaToGray } from "../../../supabase/functions/_shared/news/dhash.ts";

/** Fingerprint an uploaded image in the browser. Only this 16-character hash is sent to the server. */
export async function imageFingerprint(file: Blob): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = DHASH_INPUT_SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser can't read images.");
  ctx.drawImage(bitmap, 0, 0, DHASH_INPUT_SIZE, DHASH_INPUT_SIZE);
  bitmap.close();
  const { data } = ctx.getImageData(0, 0, DHASH_INPUT_SIZE, DHASH_INPUT_SIZE);
  return dHash(rgbaToGray(data), DHASH_INPUT_SIZE, DHASH_INPUT_SIZE);
}
