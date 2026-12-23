import type { FetchLike } from "./scan/types.ts";

/**
 * Google Gemini (free tier) helpers. Optional: everything works without GEMINI_API_KEY,
 * these only add text reading from photos and short plain-language explanations.
 */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

interface GeminiPart {
  text?: string;
  inline_data?: { mime_type: string; data: string };
}

export async function gemini(fetchFn: FetchLike, apiKey: string, model: string | undefined, parts: GeminiPart[], maxOutputTokens = 400): Promise<string | null> {
  const response = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model || DEFAULT_GEMINI_MODEL)}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { temperature: 0.1, maxOutputTokens } }),
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim() || null;
}

const toBase64 = (bytes: Uint8Array) => {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

/** Read the text in a screenshot or photo. */
export function readImageText(fetchFn: FetchLike, apiKey: string, model: string | undefined, bytes: Uint8Array, mimeType: string): Promise<string | null> {
  return gemini(fetchFn, apiKey, model, [
    { inline_data: { mime_type: mimeType, data: toBase64(bytes) } },
    { text: "Copy out all the text in this image exactly as written, including links, phone numbers and UPI IDs. Output only the text. If there is no text, output nothing." },
  ], 1500);
}
