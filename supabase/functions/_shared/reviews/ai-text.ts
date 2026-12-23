import { AI_TEXT_MODEL } from "./ai-text-weights.ts";

/**
 * Tells reviews written by AI from ones written by people, by their wording.
 * Trained by scripts/train/reviews/ (see the README there). The training code repeats the text
 * handling below, so change both together. AI wording isn't proof that a review is fake: some
 * buyers use AI to tidy up their own words.
 */
export interface AiTextModel {
  version: string;
  /** Number of weights is 2^bits. */
  bits: number;
  bias: number;
  scale: number;
  /** About 1 in 100 held-out human reviews reach this score. */
  cut: number;
  /** One signed byte per weight, base64. */
  weights: string;
  trainedOn: { ai: number; human: number };
}

/** Shorter reviews don't have enough wording to judge. */
const MIN_WORDS = 12;

const tokens = (text: string) =>
  text.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...").match(/[A-Za-z0-9']+|[!-/:-@[-`{-~]/g) ?? [];

let decoded: { source: string; weights: Int8Array } | null = null;

export function aiTextScore(text: string, model: AiTextModel = AI_TEXT_MODEL): number {
  if (decoded?.source !== model.weights) {
    decoded = { source: model.weights, weights: Int8Array.from(atob(model.weights), (c) => c.charCodeAt(0)) };
  }
  const words = tokens(text);
  const on = new Set<number>();
  const add = (piece: string) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < piece.length; i++) h = Math.imul(h ^ piece.charCodeAt(i), 0x01000193);
    on.add((h & (2 ** model.bits - 1)) >>> 0);
  };
  words.forEach((word, i) => {
    add(word);
    if (i) add(`${words[i - 1]} ${word}`);
  });
  let sum = 0;
  for (const i of on) sum += decoded.weights[i];
  return model.bias + (sum * model.scale) / Math.sqrt(on.size || 1);
}

/** True or false for English reviews long enough to judge, otherwise null. */
export function readsLikeAi(text: string, model: AiTextModel = AI_TEXT_MODEL): boolean | null {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  const latin = text.match(/[A-Za-z]/g)?.length ?? 0;
  if (text.trim().split(/\s+/).length < MIN_WORDS || latin < letters * 0.9) return null;
  return aiTextScore(text, model) >= model.cut;
}
