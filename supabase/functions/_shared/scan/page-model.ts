import { PAGE_MODEL } from "./page-weights.ts";
import type { Signal } from "./types.ts";

/**
 * A model that has learned how scam pages are worded, from saved scam pages and real ones. It reads
 * the page's title and visible text, so it can spot a new scam whose address gives nothing away.
 * Trained by scripts/train/page/ (see the README there). The training code repeats the text
 * handling below, so change both together.
 */
export interface PageModel {
  version: string;
  /** Number of weights is 2^bits. */
  bits: number;
  bias: number;
  scale: number;
  /** Held-out real pages pass "strong" 1 time in 400 (short pages 1 in 200) and "mild" 1 time in 100. */
  cuts: Record<"short" | "long", { strong: number; mild: number }>;
  trainedOn: { scam: number; real: number };
  /** One signed byte per weight, base64. */
  weights: string;
}

const TITLE_WORDS = 30;
const TEXT_WORDS = 300;
/** Pages with fewer words than this don't have enough wording to judge. */
const MIN_WORDS = 20;
/** Pages under this many words are judged by the "short" cut-offs. */
const SHORT_WORDS = 60;

/** Lowercase words without accents. Fancy letters scammers use to dodge filters become plain ones. */
export function pageWords(text: string, limit: number): string[] {
  const plain = text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const out: string[] = [];
  for (const [word] of plain.matchAll(/[a-z0-9]+|(?:(?![a-z0-9])[\p{L}\p{N}])+/gu)) {
    out.push(/^[0-9]+$/.test(word) ? "0" : word);
    if (out.length === limit) break;
  }
  return out;
}

let decoded: { source: string; weights: Int8Array } | null = null;

/** Higher means worded more like known scam pages. Null when there's too little text. */
export function pageScore(title: string, text: string, model: PageModel = PAGE_MODEL): number | null {
  const body = pageWords(text.slice(0, 6000), TEXT_WORDS);
  if (body.length < MIN_WORDS) return null;
  if (decoded?.source !== model.weights) {
    decoded = { source: model.weights, weights: Int8Array.from(atob(model.weights), (c) => c.charCodeAt(0)) };
  }
  const on = new Set<number>();
  const add = (piece: string) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < piece.length; i++) h = Math.imul(h ^ piece.charCodeAt(i), 0x01000193);
    on.add((h & (2 ** model.bits - 1)) >>> 0);
  };
  for (const word of pageWords(title, TITLE_WORDS)) add(`t:${word}`);
  body.forEach((word, i) => {
    add(word);
    if (i) add(`${body[i - 1]} ${word}`);
  });
  let sum = 0;
  for (const i of on) sum += decoded.weights[i];
  return model.bias + (sum * model.scale) / Math.sqrt(on.size);
}

/** What the wording says about this page, or null when it says nothing. */
export function pageWordingSignal(title: string, text: string, model: PageModel = PAGE_MODEL): Signal | null {
  const score = pageScore(title, text, model);
  const cuts = model.cuts[pageWords(text, SHORT_WORDS).length < SHORT_WORDS ? "short" : "long"];
  if (score === null || score < cuts.mild) return null;
  const strong = score >= cuts.strong;
  return {
    id: "page-wording",
    category: "content",
    label: "Worded like known scam pages",
    status: strong ? "warning" : "info",
    weight: strong ? 35 : 20,
    summary: strong
      ? "The page's wording closely matches known scam pages. Fewer than 1 in 100 real pages read like this."
      : "The page's wording is similar to known scam pages. Some real sign-in pages read like this too.",
    details: { comparedWith: `${model.trainedOn.scam.toLocaleString("en-US")} scam and ${model.trainedOn.real.toLocaleString("en-US")} real pages` },
  };
}
