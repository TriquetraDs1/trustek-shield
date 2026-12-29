import type { Signal } from "../scan/types.ts";
import type { ImageMatch } from "../store.ts";
import type { Coverage } from "./coverage.ts";
import type { FactCheck } from "./factcheck.ts";

export type NewsVerdict =
  | "rated_false"
  | "rated_misleading"
  | "rated_true"
  | "satire"
  | "widely_reported"
  /** From an outlet with a public track record, but not found in enough other places. */
  | "known_outlet"
  | "unverified"
  | "cant_tell";

/** What other outlets and fact-checkers say about one claim in the story. */
export interface ClaimResult {
  claim: string;
  rated: { publisher: string; ratingText: string; url: string } | null;
  /** Outlets whose article says the same. */
  agree: string[];
  /** Outlets whose article gives another number, or denies it (then `says` holds their sentence). */
  differ: Array<{ outlet: string; here?: string; there?: string; says?: string }>;
}

export interface ReadArticle {
  outlet: string;
  url: string;
  title: string;
  published: string | null;
  words: number;
  /** Mostly the same sentences as the story, so not separate confirmation. */
  copied: boolean;
}

export interface ReadFactCheck {
  publisher: string;
  url: string;
  rating: string;
  /** False when it's about a similar claim, not this one. */
  exact: boolean;
  /** Its conclusion, in its own words. */
  says: string;
}

/** The full read: the whole story compared with what others published. */
export interface NewsReading {
  words: number;
  articles: ReadArticle[];
  /** Listed articles that didn't open, and ones that turned out to be about something else. */
  unopened: number;
  offTopic: number;
  factChecks: ReadFactCheck[];
  claims: ClaimResult[];
  quotes: Array<{ quote: string; foundIn: string[] }>;
}

export interface NewsReport {
  /** Set when the link leads to a front page or section instead of one story. */
  frontPage?: boolean;
  /** Set when the page wouldn't open, so only its headline was checked. */
  headlineOnly?: boolean;
  /** Set when that headline came from the link's own wording, which doesn't prove the outlet published it. */
  addressOnly?: boolean;
  /** Proof that Trustek made this report (see sign.ts). */
  signature?: string;
  input: { url: string | null; text: string | null };
  url: string | null;
  outlet: { domain: string | null; name: string | null; established: boolean; factChecker: boolean; satire: boolean };
  title: string;
  author: string | null;
  published: string | null;
  claims: string[];
  /** Claims picked out by Gemini (News check v2), when GEMINI_API_KEY is set. */
  aiClaims?: string[];
  /** Two or three plain sentences about the evidence, written by Gemini from the findings only. */
  explanation?: string | null;
  verdict: NewsVerdict;
  headline: string;
  factChecks: FactCheck[];
  coverage: Coverage | null;
  /** What reading the other articles and fact-checks in full showed. */
  reading?: NewsReading;
  /** Fact-checked images that match an uploaded picture. */
  imageMatches?: ImageMatch[];
  /** "en" or "hi". */
  language?: string;
  signals: Signal[];
  checkedAt: string;
  durationMs: number;
  version: string;
}

export interface NewsEnv {
  /** Google API key with the Fact Check Tools API enabled. */
  FACTCHECK_API_KEY?: string;
  /** Optional (News check v2): Gemini free tier picks out claims and explains the evidence in plain words. */
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}
