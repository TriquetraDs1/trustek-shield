import jsQR from "jsqr";

export interface QrFinding {
  raw: string;
  /** A web link to scan, if the QR code holds one. */
  url: string | null;
  /** Details when the QR code is a UPI payment request. */
  upi: { payee: string; name: string | null; amount: string | null; note: string | null } | null;
}

/** Read a QR code from an image in the browser. Returns null when there isn't one. */
export async function readQrCode(image: Blob): Promise<QrFinding | null> {
  const bitmap = await createImageBitmap(image);
  // Large screenshots are scaled down; QR codes stay readable and this keeps it fast.
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const code = jsQR(context.getImageData(0, 0, width, height).data, width, height, { inversionAttempts: "attemptBoth" });
  return code?.data ? describeQr(code.data) : null;
}

export function describeQr(raw: string): QrFinding {
  const text = raw.trim();
  if (/^upi:\/\/pay/i.test(text)) {
    const params = new URLSearchParams(text.slice(text.indexOf("?") + 1));
    return {
      raw: text,
      url: null,
      upi: { payee: params.get("pa") ?? "unknown", name: params.get("pn"), amount: params.get("am"), note: params.get("tn") },
    };
  }
  const url = /^https?:\/\//i.test(text) ? text : /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(text) ? `https://${text}` : null;
  return { raw: text, url, upi: null };
}
