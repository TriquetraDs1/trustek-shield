import { ADDRESS_MODEL } from "./address-weights.ts";
import type { Signal } from "./types.ts";
import type { ParsedTarget } from "./url.ts";

/**
 * A model that has learned what scam addresses look like, from hundreds of thousands of known scam
 * and real addresses. It only reads the site's name, so it works even when a page is already gone.
 * Trained by scripts/train/address/ (see the README there). The training code repeats the hashing
 * below, so change both together.
 */
export interface AddressModel {
  version: string;
  /** Number of weights is 2^bits. */
  bits: number;
  bias: number;
  scale: number;
  /** One signed byte per weight, base64. */
  weights: string;
  /** Real held-out sites pass "strong" 1 time in 500 and "mild" 1 time in 50. Free hosting has its own, slightly looser. */
  cuts: Record<"own" | "hosted", { strong: number; mild: number }>;
  trainedOn: { scam: number; real: number };
}

/**
 * The text the model reads. On free hosting that's only the site's own name: the platform's name
 * would otherwise count against everyone who publishes there.
 */
export function addressText(target: ParsedTarget): string {
  let host = target.hostname.replace(/^www\./, "");
  const hosted = Boolean(target.platform && target.siteLabel && host.endsWith(`.${target.platform}`));
  if (hosted) host = host.slice(0, -target.platform!.length - 1);
  return `${hosted ? "~" : "^"}${host}$`;
}

/** Shape of the name, as extra tokens: length, hyphens, digits and vowels. */
export function shapeTokens(text: string): string[] {
  const name = text.slice(1, -1);
  const letters = name.replace(/[^a-z]/g, "").length;
  const vowels = name.replace(/[^aeiou]/g, "").length;
  return [
    `#l${Math.min(20, Math.floor(name.length / 3))}`,
    `#h${Math.min(6, name.split("-").length - 1)}`,
    `#d${Math.min(10, name.replace(/[^0-9]/g, "").length)}`,
    `#v${letters ? Math.floor((10 * vowels) / letters) : 0}`,
    `#s${Math.min(6, name.split(".").length - 1)}`,
  ];
}

function hash(text: string, from: number, to: number): number {
  let h = 0x811c9dc5;
  for (let i = from; i < to; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** Which weights a text switches on: every 3-, 4- and 5-letter piece, plus its shape. */
export function addressFeatures(text: string, bits: number): Set<number> {
  const mask = 2 ** bits - 1;
  const on = new Set<number>();
  for (const n of [3, 4, 5]) for (let i = 0; i + n <= text.length; i++) on.add((hash(text, i, i + n) & mask) >>> 0);
  for (const token of shapeTokens(text)) on.add((hash(token, 0, token.length) & mask) >>> 0);
  return on;
}

let decoded: { source: string; weights: Int8Array } | null = null;

/** Higher means more like known scam addresses. Compare with the model's cut-offs. */
export function addressScore(model: AddressModel, target: ParsedTarget): number {
  if (decoded?.source !== model.weights) {
    decoded = { source: model.weights, weights: Int8Array.from(atob(model.weights), (c) => c.charCodeAt(0)) };
  }
  const on = addressFeatures(addressText(target), model.bits);
  let sum = 0;
  for (const i of on) sum += decoded.weights[i];
  return model.bias + (sum * model.scale) / Math.sqrt(on.size);
}

/** What the model thinks of this address, or null when it has nothing to say. */
export function addressSignal(target: ParsedTarget, model: AddressModel = ADDRESS_MODEL): Signal | null {
  if (target.isIp) return null;
  const score = addressScore(model, target);
  const cuts = model.cuts[target.platform ? "hosted" : "own"];
  if (score < cuts.mild) return null;
  const strong = score >= cuts.strong;
  return {
    id: "address-pattern",
    category: "address",
    label: "Reads like known scam addresses",
    status: strong ? "warning" : "info",
    // Free hosting already adds its own weight, so a mild match there counts for less.
    weight: strong ? 35 : target.platform ? 10 : 15,
    summary: strong
      ? "The name closely matches the patterns of known scam addresses. Fewer than 1 in 100 real sites look like this."
      : "The name has some patterns common in scam addresses. Not a problem on its own.",
    details: { comparedWith: `${model.trainedOn.scam.toLocaleString("en-US")} scam and ${model.trainedOn.real.toLocaleString("en-US")} real addresses` },
  };
}
