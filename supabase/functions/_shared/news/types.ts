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
  | "unverified"
  | "cant_tell";

export interface NewsReport {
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
