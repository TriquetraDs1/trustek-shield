import { useState } from "react";
import { Flag, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { reportSite } from "@/lib/scan/client";

/**
 * Community reports. A scam report puts the site in a review queue; reports from several
 * different people show as a warning to others, and only a reviewed site is blocked outright.
 */
export function ReportSite({ url, flagged }: { url: string; flagged: boolean }) {
  const kind = flagged ? "safe" : "scam";
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | { error: string }>("idle");

  const send = async () => {
    setStatus("sending");
    try {
      await reportSite({ url, kind, note: note.trim() || undefined });
      setStatus("sent");
    } catch (error) {
      setStatus({ error: error instanceof Error ? error.message : "Couldn't send the report." });
    }
  };

  if (status === "sent") {
    return (
      <p className="text-sm text-muted-foreground print:hidden" role="status">
        {kind === "scam"
          ? "Thanks. Your report is in the review queue. If other people report it too, Website check will warn them."
          : "Thanks. We'll review this result."}
      </p>
    );
  }

  return (
    <div className="space-y-2 print:hidden">
      {!open ? (
        <Button variant="ghost" size="sm" className="px-0 text-muted-foreground hover:bg-transparent hover:text-foreground" onClick={() => setOpen(true)}>
          {kind === "scam" ? <Flag className="mr-2 h-4 w-4" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
          {kind === "scam" ? "Report this site as a scam" : "I know this site is genuine"}
        </Button>
      ) : (
        <div className="space-y-2 rounded-md border border-border p-4">
          <label htmlFor="report-note" className="text-sm font-medium">
            {kind === "scam" ? "What happened? (optional)" : "How do you know it's genuine? (optional)"}
          </label>
          <Textarea
            id="report-note"
            rows={2}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={kind === "scam" ? "For example: got an SMS saying my KYC expired, and this page asked for my card PIN." : "For example: this is my bank's real login page."}
          />
          <p className="text-xs text-muted-foreground">Don't include passwords, card numbers or other personal details.</p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void send()} disabled={status === "sending"}>
              {status === "sending" ? "Sending…" : "Send report"}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
          {typeof status === "object" && <p className="text-sm text-destructive">{status.error}</p>}
        </div>
      )}
    </div>
  );
}
