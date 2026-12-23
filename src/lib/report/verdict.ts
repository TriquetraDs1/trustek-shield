import type { Verdict } from "../../../supabase/functions/_shared/scan/types.ts";

/** What a result means, which decides its colour. "clear" is deliberately not green: finding nothing isn't proof. */
export type Tone = "danger" | "warn" | "good" | "clear" | "unknown";

export interface VerdictStyle {
  label: string;
  tone: Tone;
  /** Said right under the label, for results people could mistake for a promise. */
  caveat?: string;
}

/** The coloured strip a result is shown on. */
export const TONE_BAND: Record<Tone, string> = {
  danger: "bg-danger-band text-white",
  warn: "bg-marigold text-marigold-foreground",
  good: "bg-ok text-ok-foreground",
  clear: "bg-muted text-foreground",
  unknown: "bg-muted text-foreground",
};

/** The same meaning as coloured words, for lists. */
export const TONE_TEXT: Record<Tone, string> = {
  danger: "font-semibold text-destructive",
  warn: "font-semibold text-highlight",
  good: "font-semibold text-ok",
  clear: "text-muted-foreground",
  unknown: "text-muted-foreground",
};

export const VERDICT_STYLES: Record<Verdict, VerdictStyle> = {
  dangerous: { label: "Likely dangerous", tone: "danger" },
  suspicious: { label: "Suspicious", tone: "warn" },
  no_red_flags: { label: "No red flags found", caveat: "This is not a guarantee that it's safe.", tone: "clear" },
  incomplete: { label: "Couldn't fully check", tone: "unknown" },
};

/** The label for places where it travels alone (shared text, history, copied reports), so the caveat goes with it. */
export const fullLabel = (style: VerdictStyle) => (style.caveat ? `${style.label} (not a guarantee)` : style.label);
