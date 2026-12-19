/**
 * Difference hash (dHash): a 64-bit fingerprint of how brightness changes across a picture.
 * Re-saved, resized or lightly cropped copies of the same image get nearly the same hash,
 * so a few differing bits still means "same picture".
 *
 * Both sides first scale the image to 256x256 grayscale (canvas in the browser, sharp in
 * scripts/sync), then call this, so the hashes are comparable.
 */
export const DHASH_INPUT_SIZE = 256;

/** gray: width*height luminance values (0-255), row by row. Returns 16 hex digits. */
export function dHash(gray: ArrayLike<number>, width: number, height: number): string {
  // Average-pool down to 9x8.
  const cols = 9, rows = 8;
  const cells = new Array<number>(cols * rows).fill(0);
  for (let r = 0; r < rows; r++) {
    const y0 = Math.floor((r * height) / rows), y1 = Math.max(y0 + 1, Math.floor(((r + 1) * height) / rows));
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor((c * width) / cols), x1 = Math.max(x0 + 1, Math.floor(((c + 1) * width) / cols));
      let sum = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sum += gray[y * width + x];
      cells[r * cols + c] = sum / ((y1 - y0) * (x1 - x0));
    }
  }
  let bits = 0n;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols - 1; c++) {
      bits = (bits << 1n) | (cells[r * cols + c] > cells[r * cols + c + 1] ? 1n : 0n);
    }
  }
  return bits.toString(16).padStart(16, "0");
}

/** Luminance from RGBA pixels (canvas ImageData). */
export function rgbaToGray(rgba: ArrayLike<number>): Uint8Array {
  const gray = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < gray.length; i++) gray[i] = Math.round(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]);
  return gray;
}
