import type { Signal } from "../scan/types.ts";

/** One review, as parsed from pasted text or read from the page by the browser extension. */
export interface Review {
  text: string;
  title?: string | null;
  /** 1-5 */
  stars?: number | null;
  /** ISO date (YYYY-MM-DD) */
  date?: string | null;
  author?: string | null;
  /** "Verified Purchase" (Amazon) / "Certified Buyer" (Flipkart). Null when unknown. */
  verified?: boolean | null;
  /** The platform marks it as a free or discounted product review (e.g. Amazon Vine). */
  freeProduct?: boolean | null;
  helpfulVotes?: number | null;
  /** What the extension can see about the reviewer, when the page shows it. */
  reviewer?: { totalReviews?: number | null; profileUrl?: string | null } | null;
}

export interface ReviewInput {
  /** Already-structured reviews (browser extension). */
  reviews?: Review[];
  /** Pasted text: reviews copied from a page, OCR of screenshots, or a forwarded message. */
  text?: string;
  productTitle?: string;
  /** Page the reviews came from, if known. */
  pageUrl?: string;
  source?: "paste" | "screenshot" | "extension";
}

export type ReviewVerdict = "coordinated" | "some_warning_signs" | "no_unusual_patterns" | "too_little" | "job_scam";

export interface FlaggedReview {
  index: number;
  excerpt: string;
  stars: number | null;
  score: number;
  reasons: string[];
}

export interface ReviewReport {
  /** Proof that Trustek made this report (see sign.ts). */
  signature?: string;
  verdict: ReviewVerdict;
  headline: string;
  source: ReviewInput["source"] | null;
  platform: string | null;
  productTitle: string | null;
  counts: { reviews: number; withStars: number; withDates: number; withVerified: number; flagged: number };
  rating: { average: number | null; adjusted: number | null };
  stars: Record<"1" | "2" | "3" | "4" | "5", number>;
  /** Reviews per day, oldest first (only days with reviews). */
  timeline: Array<{ date: string; count: number; fiveStar: number }>;
  signals: Signal[];
  flagged: FlaggedReview[];
  /** Copied or templated text shared by several reviews. */
  duplicateGroups: Array<{ indexes: number[]; sample: string }>;
  /** What unflagged reviewers mention most. */
  themes: { praise: string[]; complaints: string[] };
  /** Optional plain-language summary of genuine complaints (AI, when configured). */
  summary: string | null;
  /** Shadow-mode model: average suspicion of each review ("reviews") or chance the batch is coordinated ("batch"). */
  model?: { score: number; version: string; kind?: "reviews" | "batch" } | null;
  checkedAt: string;
  version: string;
}

export interface ReviewEnv {
  /** Optional: Google AI Studio key for a short summary of real complaints. */
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}
