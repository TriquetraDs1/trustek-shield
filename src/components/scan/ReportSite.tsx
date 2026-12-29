import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { reportSite } from "@/lib/scan/client";
import { useReportText } from "@/lib/report/use-report-text";

/**
 * Community reports. A scam report puts the site in a review queue; reports from several
 * different people show as a warning to others, and only a reviewed site is blocked outright.
 */
export function ReportSite({ url, flagged }: { url: string; flagged: boolean }) {
  const tr = useReportText();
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
      setStatus({ error: error instanceof Error ? error.message : tr("Couldn't send the report.") });
    }
  };

  if (status === "sent") {
    return (
      <p className="text-sm text-muted-foreground print:hidden" role="status">
        {kind === "scam"
          ? tr("Thanks. Your report is in the review queue. If other people report it too, Website check will warn them.")
          : tr("Thanks. We'll review this result.")}
      </p>
    );
  }

  return (
    <div className="space-y-2 print:hidden">
      {!open ? (
        <button type="button" className="text-primary underline hover:no-underline" onClick={() => setOpen(true)}>
          {kind === "scam" ? tr("Report this site as a scam") : tr("I know this site is genuine")}
        </button>
      ) : (
        <div className="space-y-2">
          <label htmlFor="report-note" className="text-sm font-semibold">
            {kind === "scam" ? tr("What happened? (optional)") : tr("How do you know it's genuine? (optional)")}
          </label>
          <Textarea
            id="report-note"
            rows={2}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={kind === "scam" ? tr("For example: got an SMS saying my KYC expired, and this page asked for my card PIN.") : tr("For example: this is my bank's real login page.")}
          />
          <p className="text-sm text-muted-foreground">{tr("Don't include passwords, card numbers or other personal details.")}</p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void send()} disabled={status === "sending"}>
              {status === "sending" ? tr("Sending…") : tr("Send report")}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setOpen(false)}>
              {tr("Cancel")}
            </Button>
          </div>
          {typeof status === "object" && <p className="text-sm text-destructive">{tr(status.error)}</p>}
        </div>
      )}
    </div>
  );
}
