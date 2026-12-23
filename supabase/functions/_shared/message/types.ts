import type { Advisory, ScanReport, Signal, Verdict } from "../scan/types.ts";

export type MessageKind = "message" | "email" | "identifier" | "link";

export interface LinkResult {
  url: string;
  verdict: Verdict;
  riskScore: number;
  headline: string;
  /** Set when the warning comes from Google's threat lists. Must be shown with it. */
  advisory?: Advisory;
}

export interface MessageReport {
  kind: MessageKind;
  verdict: Verdict;
  riskScore: number;
  headline: string;
  /** Three plain lines: what we think, why, what to do. */
  summary: string[];
  signals: Signal[];
  /** Scam types found (ids from scamtypes.ts). */
  scamTypes: string[];
  links: LinkResult[];
  /** Phone numbers and UPI IDs found, masked for display. */
  identifiers: Array<{ kind: "phone" | "upi"; display: string; reporters: number }>;
  /** Full Website check report, when the input was a single link. */
  website?: ScanReport;
  checkedAt: string;
  durationMs: number;
  version: string;
  signature?: string;
}
