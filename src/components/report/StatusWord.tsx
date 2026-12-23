import type { SignalStatus } from "../../../supabase/functions/_shared/scan/types.ts";
import { TONE_TEXT, type Tone } from "@/lib/report/verdict";

const STATUS: Record<SignalStatus, { word: string; tone: Tone }> = {
  danger: { word: "Serious", tone: "danger" },
  warning: { word: "Warning", tone: "warn" },
  info: { word: "Note", tone: "clear" },
  ok: { word: "Fine", tone: "good" },
  skipped: { word: "Not set up", tone: "unknown" },
  error: { word: "No answer", tone: "unknown" },
};

/** How a single check came out, as a word, so it doesn't depend on seeing colour. */
export const StatusWord = ({ status }: { status: SignalStatus }) => <p className={TONE_TEXT[STATUS[status].tone]}>{STATUS[status].word}</p>;
