import { useState } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const FEEDBACK_ENDPOINT = import.meta.env.VITE_FEEDBACK_ENDPOINT;
const LOCAL_KEY = "trustek_report_feedback";

interface Props {
  tool: "website" | "screenshot" | "news";
  subject: string;
  verdict: string;
  version?: string;
}

/**
 * "Was this right?" on every report. Answers are the labelled data that the accuracy tests
 * and, later, model training need. Sent to VITE_FEEDBACK_ENDPOINT when it's set.
 */
export function ReportFeedback({ tool, subject, verdict, version }: Props) {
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
