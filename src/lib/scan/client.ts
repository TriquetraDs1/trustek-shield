import type { ScanReport } from "../../../supabase/functions/_shared/scan/types.ts";

export type { ScanReport };

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** Ask the backend to scan a URL. Uses Supabase in production and the local dev API otherwise. */
export async function scanUrl(url: string): Promise<ScanReport> {
  const endpoint = SUPABASE_URL ? `${SUPABASE_URL.replace(/\/$/, "")}/functions/v1/scan-url` : "/api/scan-url";
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (SUPABASE_URL && SUPABASE_ANON_KEY) {
    headers.apikey = SUPABASE_ANON_KEY;
    headers.authorization = `Bearer ${SUPABASE_ANON_KEY}`;
  }
  let response: Response;
  try {
    response = await fetch(endpoint, { method: "POST", headers, body: JSON.stringify({ url }) });
  } catch {
    throw new Error("Couldn't reach the checking service. Check your connection and try again.");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) {
    throw new Error(body?.error ?? `The checking service failed (HTTP ${response.status}).`);
  }
  return body as ScanReport;
}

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
