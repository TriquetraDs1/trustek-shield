import type { Store } from "../store.ts";

/**
 * Shared types for the Website check. This folder has no Node- or Deno-specific code,
 * so it runs in the Supabase Edge Function, the local dev server and the tests.
 */

export type SignalStatus = "danger" | "warning" | "ok" | "info" | "skipped" | "error";

export type SignalCategory = "reputation" | "domain" | "address" | "connection" | "content";

/** Credit and links that Google's terms require next to a warning based on its threat lists. */
export interface Advisory {
  text: string;
  url: string;
  learnMore: Array<{ label: string; url: string }>;
  /** Don't repeat the warning from a cache after this time (ISO). */
  expiresAt?: string;
}

export interface Signal {
  /** Stable id, e.g. "domain-age". */
  id: string;
  category: SignalCategory;
  /** Short name of the check, e.g. "Domain age". */
  label: string;
  status: SignalStatus;
  /** One plain sentence with the finding. */
  summary: string;
  /** Optional extra facts shown in the report. */
  details?: Record<string, string | number | boolean | string[] | null>;
  /** Where the evidence came from. */
  source?: { name: string; url?: string };
  /** How much this signal counts toward the risk score (0-100). */
  weight?: number;
  /** Set when the warning comes from Google's threat lists. Must be shown with it. */
  advisory?: Advisory;
  /** A brand's name is only in the subdomain, with no word like login or verify. Counts for less on an old domain. */
  subdomainOnly?: boolean;
}

export interface PageView {
  /** Some sites show an error to computers and their real page only to phones. */
  seenAs: "computer" | "phone";
  title: string;
  /** The start of the visible text. */
  excerpt: string;
  /** What its forms ask for, such as "a password". */
  asksFor: string[];
  /** What the page is built from. Missing in older reports. */
  inside?: PageContents;
}

export interface PageContents {
  /** Other sites its forms send what you type to. */
  formsSendTo: string[];
  /** Other sites its scripts and frames come from. */
  loadsFrom: string[];
  /** Tracking and advertising IDs. The same ID on two sites usually means one owner. */
  trackingIds: string[];
  /** App files it offers, which is how banking malware spreads. */
  appFiles: number;
  /** Chat apps it links to. */
  chats: string[];
  /** Whether it links to a contact, privacy or terms page, as real businesses do. */
  hasPolicies: boolean;
}

/** One more page of the same site, opened for the full read. */
export interface SitePage {
  /** What kind of page it is, such as "Contact page". */
  kind: string;
  /** Without anything after "?" that could be private. */
  url: string;
  /** "missing" is a page the site links to that doesn't exist. */
  result: "read" | "missing" | "no_answer";
  title: string;
  words: number;
  asksFor: string[];
}

export interface CompanyNumber {
  kind: "GST" | "CIN";
  value: string;
  /** False when the number can't be a real one. */
  valid: boolean;
  /** What the number itself says, such as "Registered in Delhi in 2019". */
  says: string | null;
}

/** What the whole site says, not only the page that was pasted. Kept short: it travels with shared reports. */
export interface SiteReading {
  pages: SitePage[];
  /** Words read on all pages together. */
  words: number;
  /** The site's own scripts that were read. */
  scripts: number;
  phones: string[];
  emails: string[];
  upiIds: string[];
  companyNumbers: CompanyNumber[];
  /** Text a template came with and nobody replaced. */
  leftovers: string[];
}

export type Verdict = "dangerous" | "suspicious" | "no_red_flags" | "incomplete";

export interface ScanReport {
  input: string;
  url: string;
  hostname: string;
  registrableDomain: string | null;
  finalUrl: string | null;
  verdict: Verdict;
  /** 0 (no risk found) to 100 (known dangerous). */
  riskScore: number;
  headline: string;
  /** Three plain lines: what we think, why, what to do. */
  summary?: string[];
  /** Which outside services answered during this check. */
  services?: Array<{ name: string; status: "answered" | "failed" | "not_set_up" }>;
  signals: Signal[];
  /** What the page said when we opened it, in its own words. Missing when it couldn't be read. */
  page?: PageView;
  /** What the rest of the site says. Only when someone checks one site on purpose. */
  site?: SiteReading;
  /** Proof that Trustek made this report, so it can be shared without being altered. */
  signature?: string;
  /** Estimate from the trained model, when one is available (see model.ts). */
  model?: { phishingProbability: number; version: string; usedForVerdict: boolean } | null;
  checkedAt: string;
  durationMs: number;
  version: string;
}

export interface ScanEnv {
  /** Google Safe Browsing key. Free, but non-commercial use only. Used when there is no Web Risk key. */
  SAFE_BROWSING_API_KEY?: string;
  /** Google Cloud Web Risk key. Free up to 100,000 lookups a month; allowed for commercial use. */
  WEB_RISK_API_KEY?: string;
  /** Screenshot worker (workers/screenshot) for comparing pages against real login pages. */
  SCREENSHOT_WORKER_URL?: string;
  SCREENSHOT_WORKER_SECRET?: string;
  /** "1" lets the trained model raise a verdict. Otherwise it only reports its estimate. */
  USE_MODEL?: string;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface ScanDeps {
  fetch: FetchLike;
  now?: () => Date;
  /** Trustek's own database (blocklist, reports). Optional so the engine runs without one. */
  store?: Store;
  /** Look up background facts for a report a person will read. Left off for bulk scans. */
  background?: boolean;
  /** Read the rest of the site too: up to a dozen more requests, so only when a person checks this one site. */
  deep?: boolean;
  /** Keyed hash for looking up reported phone numbers and UPI IDs, which are stored only as hashes. */
  hash?: (value: string) => Promise<string>;
}
