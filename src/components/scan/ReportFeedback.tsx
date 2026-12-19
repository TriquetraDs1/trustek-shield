import { useState } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { sendFeedback } from "@/lib/scan/client";
import type { Signal } from "../../../supabase/functions/_shared/scan/types.ts";

const FEEDBACK_ENDPOINT = import.meta.env.VITE_FEEDBACK_ENDPOINT;
const LOCAL_KEY = "trustek_report_feedback";

interface Props {
  tool: "website" | "screenshot" | "news" | "reviews";
  subject: string;
  verdict: string;
  version?: string;
  /** The report's findings, sent along so answers can train the scoring model. */
  signals?: Signal[];
}

/**
 * "Was this right?" on every report. Answers are the labelled data that the accuracy tests
 * and model training need. Website and News answers go to the feedback function; screenshot
 * answers (which contain message text) stay on the device unless VITE_FEEDBACK_ENDPOINT is set.
 */
export function ReportFeedback({ tool, subject, verdict, version, signals = [] }: Props) {
  const [answer, setAnswer] = useState<"right" | "wrong" | null>(null);
  const [comment, setComment] = useState("");
  const [status, setStatus] = useState<"idle" | "sent" | "local" | "failed">("idle");

  const submit = async (value: "right" | "wrong", note = "") => {
    const entry = { type: "report-feedback", tool, subject, verdict, version, answer: value, comment: note, at: new Date().toISOString() };
    try {
      const saved = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "[]") as unknown[];
      localStorage.setItem(LOCAL_KEY, JSON.stringify([entry, ...saved].slice(0, 100)));
    } catch {
      // Storage full or blocked: still try to send.
    }
    if (tool !== "screenshot") {
      try {
        await sendFeedback({
          tool,
          subject,
          verdict,
          correct: value === "right",
          comment: note || undefined,
          signals: Object.fromEntries(signals.map((s) => [s.id, s.status])),
          version,
        });
        setStatus("sent");
        return;
      } catch {
        if (!FEEDBACK_ENDPOINT) {
          setStatus("failed");
          return;
        }
      }
    }
    if (!FEEDBACK_ENDPOINT) {
      setStatus("local");
      return;
    }
    try {
      const response = await fetch(FEEDBACK_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(entry),
      });
      setStatus(response.ok ? "sent" : "failed");
    } catch {
      setStatus("failed");
    }
  };

  if (status !== "idle") {
    return (
      <p className="text-sm text-muted-foreground print:hidden" role="status">
        {status === "sent" && "Thanks. Your answer helps us improve the checks."}
        {status === "local" && "Thanks. Sending answers isn't connected yet, so it's saved on this device only."}
        {status === "failed" && "Thanks. We couldn't send it right now, so it's saved on this device."}
      </p>
    );
  }

  return (
    <div className="space-y-3 rounded-md border border-border p-4 print:hidden">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm font-medium">Was this result right?</p>
        <Button size="sm" variant="outline" onClick={() => void submit("right")} aria-pressed={answer === "right"}>
          <ThumbsUp className="mr-2 h-4 w-4" /> Yes
        </Button>
        <Button size="sm" variant="outline" onClick={() => setAnswer("wrong")} aria-pressed={answer === "wrong"}>
          <ThumbsDown className="mr-2 h-4 w-4" /> No
        </Button>
      </div>
      {answer === "wrong" && (
        <div className="space-y-2">
          <Textarea
            rows={3}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="What was wrong? For example: this is my bank's real site, or I know this is a scam."
          />
          <Button size="sm" onClick={() => void submit("wrong", comment)}>
            Send
          </Button>
        </div>
      )}
    </div>
  );
}
