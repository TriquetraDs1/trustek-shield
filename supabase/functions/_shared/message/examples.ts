import type { Signal } from "../scan/types.ts";
import type { ScamMessageMatch, Store } from "../store.ts";
import { SCAM_TYPES } from "./scamtypes.ts";

/**
 * Compares a message with known scam messages (data/scam-messages). Scammers reuse the same text with a
 * new link, number or bank name, so what is left after removing those is nearly the same every time.
 */

/** The kinds in data/scam-messages, each with the Message check type it belongs to, if there is one. */
export const EXAMPLE_KINDS: Record<string, { label: string; type?: string }> = {
  "bank-kyc-sbi": { label: "fake SBI or YONO block", type: "kyc-update" },
  "bank-kyc-other": { label: "fake bank KYC or PAN update", type: "kyc-update" },
  "wallet-kyc": { label: "fake Paytm or wallet KYC", type: "kyc-update" },
  "sim-block": { label: "fake SIM block", type: "kyc-update" },
  "electricity-bill": { label: "fake electricity disconnection", type: "electricity-bill" },
  "reward-points": { label: "fake reward points", type: "prize-refund" },
  "lottery-prize": { label: "fake lottery or prize", type: "prize-refund" },
  "job-task": { label: "fake job or paid task", type: "job-task" },
  "loan-fee": { label: "fake loan", type: "loan" },
  parcel: { label: "fake parcel problem", type: "parcel" },
  "traffic-challan": { label: "fake traffic challan", type: "traffic-challan" },
  "fake-trading": { label: "fake trading tips or app", type: "investment" },
  "fake-shopping": { label: "fake shopping offer" },
  "government-refund": { label: "fake government refund or scheme", type: "govt-scheme" },
  "tower-rent": { label: "fake mobile tower rent offer", type: "tower-rent" },
  "upi-refund": { label: "UPI refund trick", type: "upi-refund" },
  "digital-arrest": { label: "\"digital arrest\" threat", type: "digital-arrest" },
  "known-person": { label: "someone pretending to be family or your boss" },
  "video-blackmail": { label: "video-call blackmail", type: "sextortion" },
};

/** Genuine bank, bill and delivery messages scored at most 0.48 against the reported texts, so 0.55 leaves room. */
const NEAR = 0.55;
/** From here only small changes are left, such as another bank's name. */
const SAME = 0.7;
/** Shorter texts share too many common words to compare. */
const MIN_WORDS = 7;

/**
 * Drops a link from one run of non-space characters: "sbi.co/x" whole, or from "https://" on.
 * Done with indexOf because a pattern for it took minutes on a long text of dots.
 */
function withoutLink(run: string): string {
  const dot = run.indexOf(".", 1);
  if (dot > 0 && run.lastIndexOf("/") > dot + 1) return " ";
  return run.replace(/https?:\/\/.*/i, " ");
}

/** A message's words alone: no links, numbers, tags, punctuation or invisible characters. */
export function exampleWords(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[\u200B-\u200F\u2060\uFEFF\u00AD]/g, "")
    .replace(/<[A-Z_]+>/g, " ")
    .replace(/\S+/g, withoutLink)
    .toLowerCase()
    .replace(/['’‘`]/g, "")
    .replace(/[^\p{L}\p{M}]+/gu, " ")
    .trim();
}

export async function exampleSignal(text: string, store: Store | undefined): Promise<{ signal: Signal; type?: string } | null> {
  const words = exampleWords(text);
  if (!store || words.split(" ").length < MIN_WORDS) return null;
  let matches: ScamMessageMatch[];
  try {
    matches = await store.matchScamMessage(words.slice(0, 2000), NEAR);
  } catch (error) {
    // The rules still work without the examples.
    console.error("scam examples:", error);
    return null;
  }
  const best = (origin: ScamMessageMatch["origin"]) => matches.find((m) => m.origin === origin);
  const reported = best("reported");
  const match = reported ?? best("written");
  const kind = match && EXAMPLE_KINDS[match.kind];
  if (!match || !kind || (!reported && match.similarity < SAME)) return null;
  const same = Boolean(reported) && match.similarity >= SAME;
  const advice = SCAM_TYPES.find((t) => t.id === kind.type)?.advice ?? "Don't open the link, call the number or pay. Contact the company or person yourself, in a way you already know.";
  return {
    type: kind.type,
    signal: {
      id: "scam-example",
      category: "reputation",
      label: reported ? "Nearly the same as a reported scam message" : "Worded like a common scam",
      status: same ? "danger" : "warning",
      weight: same ? 75 : 45,
      summary: reported
        ? `${Math.round(match.similarity * 100)}% of the wording matches a scam message that someone in India reported (${kind.label}). ${advice}`
        : `The wording is close to one of our examples of a common scam (${kind.label}). ${advice}`,
    },
  };
}
