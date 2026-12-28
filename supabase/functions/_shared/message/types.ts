import type { Advisory, ScanReport, Signal, Verdict } from "../scan/types.ts";

export type MessageKind = "message" | "email" | "identifier" | "link";

export interface LinkResult {
  url: string;
  verdict: Verdict;
  riskScore: number;
  headline: string;
  /** Set when the warning comes from Google's threat lists. Must be shown with it. */
  advisory?: Advisory;
  /** Everything Website check found out about the link. */
  report?: ScanReport;
}

/** What Trustek already knows about the kind of scam a message matches. */
export interface ScamBackground {
  how: string | null;
  /** News reports about it, newest first. */
  reports: Array<{ publisher: string; url: string; date: string | null }>;
  /** Checks on Trustek that matched this kind in the last `days` days. */
  checks: number;
  days: number;
}

/** The organisation a message names, and where its real sites are. */
export interface NamedOrganisation {
  name: string;
  /** A few real sites, for the reader. ".gov.in" means any address with that ending. */
  sites: string[];
  /** Every real site we know. */
  all: string[];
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
  identifiers: Array<{ kind: "phone" | "upi"; display: string; reporters: number; about?: string }>;
  background?: ScamBackground;
  /** Who the message names, and whether its links go to that organisation. */
  names?: { name: string; sites: string[]; linksMatch: boolean | null };
  /** Full Website check report, when the input was a single link. */
  website?: ScanReport;
  checkedAt: string;
  durationMs: number;
  version: string;
  signature?: string;
}
