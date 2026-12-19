import type { ScanReport } from "../../../supabase/functions/_shared/scan/types.ts";

import type { NewsReport } from "../../../supabase/functions/_shared/news/types.ts";
import type { ReviewReport } from "../../../supabase/functions/_shared/reviews/types.ts";

export type { ScanReport, NewsReport, ReviewReport };

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

async function callFunction<T>(name: "scan-url" | "check-news" | "check-reviews" | "report-site" | "feedback", payload: unknown): Promise<T> {
  const endpoint = SUPABASE_URL ? `${SUPABASE_URL.replace(/\/$/, "")}/functions/v1/${name}` : `/api/${name}`;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (SUPABASE_URL && SUPABASE_ANON_KEY) {
    headers.apikey = SUPABASE_ANON_KEY;
    // Legacy anon keys are JWTs; new publishable keys (sb_publishable_...) go only in the apikey header.
    if (SUPABASE_ANON_KEY.startsWith("eyJ")) headers.authorization = `Bearer ${SUPABASE_ANON_KEY}`;
  }
  let response: Response;
  try {
    response = await fetch(endpoint, { method: "POST", headers, body: JSON.stringify(payload) });
  } catch {
    throw new Error("Couldn't reach the checking service. Check your connection and try again.");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) {
    throw new Error(body?.error ?? `The checking service failed (HTTP ${response.status}).`);
  }
  return body as T;
}

/** Ask the backend to scan a URL. Uses Supabase in production and the local dev API otherwise. */
export const scanUrl = (url: string) => callFunction<ScanReport>("scan-url", { url });

/** Ask the backend to check a news article link or pasted text. */
export const checkNews = (input: { url?: string; text?: string; imageHash?: string }) => callFunction<NewsReport>("check-news", input);

/** Check a batch of reviews (pasted text, OCR text, or structured reviews from the extension). */
export const checkReviews = (input: { text?: string; productTitle?: string; pageUrl?: string; source?: "paste" | "screenshot" }) =>
  callFunction<ReviewReport>("check-reviews", input);

/** Report a site as a scam (or as wrongly flagged). Goes to a review queue, not straight to the blocklist. */
export const reportSite = (input: { url: string; kind: "scam" | "safe"; note?: string }) => callFunction<{ ok: true }>("report-site", input);

/** "Was this result right?" with the signal statuses, which become training data. */
export const sendFeedback = (input: { tool: "website" | "news" | "reviews"; subject: string; verdict: string; correct: boolean; comment?: string; signals: Record<string, string>; version?: string }) =>
  callFunction<{ ok: true }>("feedback", input);

const HISTORY_KEY = "trustek_scan_history";

export interface HistoryEntry {
  url: string;
  verdict: ScanReport["verdict"];
  riskScore: number;
  checkedAt: string;
}

export function loadHistory(): HistoryEntry[] {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]") as HistoryEntry[];
  } catch {
    return [];
  }
}

export function saveToHistory(report: ScanReport) {
  const entry: HistoryEntry = { url: report.url, verdict: report.verdict, riskScore: report.riskScore, checkedAt: report.checkedAt };
  const history = [entry, ...loadHistory().filter((h) => h.url !== entry.url)].slice(0, 20);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
}
