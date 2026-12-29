import type { ScanReport } from "../../../supabase/functions/_shared/scan/types.ts";

import type { NewsReport } from "../../../supabase/functions/_shared/news/types.ts";
import type { ReviewReport } from "../../../supabase/functions/_shared/reviews/types.ts";
import type { MessageReport } from "../../../supabase/functions/_shared/message/types.ts";
import type { AlertsPayload } from "../../../supabase/functions/_shared/site/alerts.ts";
import type { ScamItem, ScamsPayload } from "../../../supabase/functions/_shared/site/scams.ts";
import type { AccuracyPayload } from "../../../supabase/functions/_shared/site/accuracy.ts";
import type { ScanTotals } from "../../../supabase/functions/_shared/store.ts";
import type { QuickResult } from "../../../supabase/functions/_shared/site/quick.ts";

export type { ScanReport, NewsReport, ReviewReport, MessageReport, AlertsPayload, ScamItem, ScamsPayload, AccuracyPayload, QuickResult, ScanTotals };

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** Supabase's answer when a check was stopped for using too much processor time. */
const OUT_OF_RESOURCES = 546;

async function callFunction<T>(name: "scan-url" | "check-news" | "check-reviews" | "report-site" | "feedback" | "check-message" | "site", payload: unknown): Promise<T> {
  const endpoint = SUPABASE_URL ? `${SUPABASE_URL.replace(/\/$/, "")}/functions/v1/${name}` : `/api/${name}`;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (SUPABASE_URL && SUPABASE_ANON_KEY) {
    headers.apikey = SUPABASE_ANON_KEY;
    // Legacy anon keys are JWTs; new publishable keys (sb_publishable_...) go only in the apikey header.
    if (SUPABASE_ANON_KEY.startsWith("eyJ")) headers.authorization = `Bearer ${SUPABASE_ANON_KEY}`;
  }
  const send = (body: unknown) => fetch(endpoint, { method: "POST", headers, body: JSON.stringify(body) });
  let response: Response;
  try {
    response = await send(payload);
    // Several long checks at once can use up the server's allowance. Ask again without reading the other pages.
    if (response.status === OUT_OF_RESOURCES && (name === "scan-url" || name === "check-news")) {
      await new Promise((done) => setTimeout(done, 1000 + Math.random() * 1500));
      response = await send({ ...(payload as object), quick: true });
    }
  } catch {
    throw new Error("Couldn't reach the checking service. Check your connection and try again.");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) {
    throw new Error(body?.error ?? (response.status === OUT_OF_RESOURCES ? "The checking service is busy. Try again in a minute." : `The checking service failed (HTTP ${response.status}).`));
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

/** Check a message, an email, or a phone number / UPI ID. "auto" works out which it is. */
export const checkMessage = (kind: "auto" | "message" | "email" | "identifier", text: string) => callFunction<MessageReport>("check-message", { kind, text });

export type ShareTool = "website" | "news" | "reviews" | "message";
export type SharedReport = { tool: ShareTool; report: ScanReport | NewsReport | ReviewReport | MessageReport; createdAt?: string };

/** Save a signed report and get a link id. */
export const shareReport = (tool: ShareTool, report: object) => callFunction<{ id: string }>("site", { action: "share", tool, report });
export const getSharedReport = (id: string) => callFunction<SharedReport>("site", { action: "shared", id });
export const sendAppeal = (input: { url: string; contact: string; note?: string }) => callFunction<{ ok: true }>("site", { action: "appeal", ...input });
export const reportNumber = (input: { value: string; category?: string; note?: string }) => callFunction<{ ok: true }>("site", { action: "report-number", ...input });
export const getAlerts = () => callFunction<AlertsPayload>("site", { action: "alerts" });
export const getScams = () => callFunction<ScamsPayload>("site", { action: "scams" });
export const getScanTotals = () => callFunction<{ totals: ScanTotals; updatedAt: string } | null>("site", { action: "totals" });
export const getAccuracy = () => callFunction<AccuracyPayload>("site", { action: "accuracy" });
export const registerBrand = (domain: string, contact: string) => callFunction<{ domain: string; record: string }>("site", { action: "brand-register", domain, contact });
export const verifyBrand = (domain: string) => callFunction<{ verified: boolean; record?: string }>("site", { action: "brand-verify", domain });

/** Public address of the site, for share links. */
export const SITE_URL = (import.meta.env.VITE_SITE_URL || (typeof window !== "undefined" ? window.location.origin : "")).replace(/\/$/, "");

/** "Was this result right?" with the signal statuses, which become training data. */
export const sendFeedback = (input: { tool: "website" | "news" | "reviews"; subject: string; verdict: string; correct: boolean; comment?: string; signals: Record<string, string>; version?: string }) =>
  callFunction<{ ok: true }>("feedback", input);

const HISTORY_KEY = "trustek_scan_history";
const ACTIVITY_KEY = "trustek_activity";
const REPORTS_KEY = "trustek_reports";
const WATCH_KEY = "trustek_watchlist";

/** Every check run on this device (all tools), newest first. Stays on the device. */
export interface ActivityEntry {
  tool: ShareTool;
  subject: string;
  verdict: string;
  verdictLabel: string;
  checkedAt: string;
  /** Finds the full report in this browser, while it's still kept. */
  id?: string;
}

export function loadActivity(): ActivityEntry[] {
  try {
    return JSON.parse(localStorage.getItem(ACTIVITY_KEY) ?? "[]") as ActivityEntry[];
  } catch {
    return [];
  }
}

export type AnyReport = ScanReport | NewsReport | ReviewReport | MessageReport;
interface SavedReport {
  id: string;
  tool: ShareTool;
  subject: string;
  checkedAt: string;
  report: AnyReport;
}
/** Full reports are large, and a browser gives each site only a few megabytes. */
const REPORTS_KEPT = 20;

function loadReports(): SavedReport[] {
  try {
    return JSON.parse(localStorage.getItem(REPORTS_KEY) ?? "[]") as SavedReport[];
  } catch {
    return [];
  }
}

export const loadReport = (id: string) => loadReports().find((r) => r.id === id) ?? null;

/** Remember a check on this device, with its full report so it can be opened again. */
export function saveActivity(entry: ActivityEntry, report?: AnyReport) {
  const same = (a: { tool: string; subject: string }) => a.tool === entry.tool && a.subject === entry.subject;
  const id = report && Math.random().toString(36).slice(2, 12);
  try {
    const list = [{ ...entry, id }, ...loadActivity().filter((a) => !same(a))].slice(0, 50);
    localStorage.setItem(ACTIVITY_KEY, JSON.stringify(list));
  } catch {
    // Storage is full or blocked. The check itself worked, so carry on without remembering it.
    return;
  }
  if (!report || !id) return;
  let reports = [{ id, tool: entry.tool, subject: entry.subject, checkedAt: entry.checkedAt, report }, ...loadReports().filter((r) => !same(r))].slice(0, REPORTS_KEPT);
  while (reports.length) {
    try {
      localStorage.setItem(REPORTS_KEY, JSON.stringify(reports));
      return;
    } catch {
      reports = reports.slice(0, Math.floor(reports.length / 2)); // No room: let the oldest go.
    }
  }
}

/** The recent checks whose full report is still kept. */
export const openableReports = () => new Set(loadReports().map((r) => r.id));

export function clearActivity() {
  localStorage.removeItem(ACTIVITY_KEY);
  localStorage.removeItem(HISTORY_KEY);
  localStorage.removeItem(REPORTS_KEY);
}

/** Sites the person asked to keep an eye on. Rechecked when they open the dashboard. */
export interface WatchEntry {
  url: string;
  verdict: ScanReport["verdict"];
  riskScore: number;
  checkedAt: string;
  /** Set when the latest recheck gave a worse verdict than before. */
  changedFrom?: ScanReport["verdict"] | null;
}

export function loadWatchlist(): WatchEntry[] {
  try {
    return JSON.parse(localStorage.getItem(WATCH_KEY) ?? "[]") as WatchEntry[];
  } catch {
    return [];
  }
}

export function saveWatchlist(list: WatchEntry[]) {
  localStorage.setItem(WATCH_KEY, JSON.stringify(list.slice(0, 30)));
}

export const isWatched = (url: string) => loadWatchlist().some((w) => w.url === url);

export function toggleWatch(report: ScanReport): boolean {
  const list = loadWatchlist();
  if (list.some((w) => w.url === report.url)) {
    saveWatchlist(list.filter((w) => w.url !== report.url));
    return false;
  }
  saveWatchlist([{ url: report.url, verdict: report.verdict, riskScore: report.riskScore, checkedAt: report.checkedAt }, ...list]);
  return true;
}

/** A site that turned our server away once hasn't got worse, so "incomplete" raises no alarm. */
const SEVERITY: Record<ScanReport["verdict"], number> = { no_red_flags: 0, incomplete: 0, suspicious: 1, dangerous: 2 };

/** Recheck watched sites not checked in the last day (at most a few per visit, to stay inside free limits). */
export async function recheckWatchlist(max = 3, scan: (url: string) => Promise<ScanReport> = scanUrl): Promise<WatchEntry[]> {
  const list = loadWatchlist();
  const due = list.filter((w) => Date.now() - new Date(w.checkedAt).getTime() > 864e5).slice(0, max);
  for (const entry of due) {
    try {
      const report = await scan(entry.url);
      entry.changedFrom = SEVERITY[report.verdict] > SEVERITY[entry.verdict] ? entry.verdict : null;
      entry.verdict = report.verdict;
      entry.riskScore = report.riskScore;
      entry.checkedAt = report.checkedAt;
    } catch {
      // Try again next visit.
    }
  }
  saveWatchlist(list);
  return list;
}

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
