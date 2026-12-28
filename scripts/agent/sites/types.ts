import type { SiteScan } from "../../../supabase/functions/_shared/store.ts";

/** Why an address is in the queue. */
export type Reason = "listed" | "lookalike" | "again" | "new";

export interface QueueItem {
  host: string;
  reason: Reason;
  country: string;
  kind: string;
  source: string;
  longUsed: boolean;
}

/** What a scanner hands over: nothing but the finding, never text from the page. */
export interface ScanResult {
  host: string;
  /** Null when the site didn't answer. */
  scan: Pick<SiteScan, "verdict" | "risk_score" | "http_status" | "signals" | "scanner_version" | "scanned_at"> | null;
}
