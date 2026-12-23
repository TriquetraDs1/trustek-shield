import { useId, useState, type ReactNode } from "react";
import { AlertOctagon, AlertTriangle, Check, CheckCircle2, Copy, Info, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { briefText, type Finding, type ReportBrief as Brief } from "@/lib/report/brief";
import { AdvisoryLine } from "./ReportExtras";
import { cn } from "@/lib/utils";

export interface VerdictStyle {
  label: string;
  className: string;
  bar: string;
  icon: LucideIcon;
}

const FINDING_ICON: Partial<Record<Finding["status"], { icon: LucideIcon; className: string; label: string }>> = {
  danger: { icon: AlertOctagon, className: "text-destructive dark:text-red-400", label: "Serious" },
  warning: { icon: AlertTriangle, className: "text-highlight", label: "Warning" },
  ok: { icon: CheckCircle2, className: "text-emerald-600 dark:text-emerald-400", label: "Good sign" },
};
const NOTE_ICON = { icon: Info, className: "text-primary", label: "Note" };

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="break-inside-avoid">
    <h3 className="mb-2 font-semibold">{title}</h3>
    {children}
  </div>
);

function Findings({ items }: { items: Finding[] }) {
  return (
    <ul className="space-y-3 text-sm">
      {items.map((f, i) => {
        const mark = FINDING_ICON[f.status] ?? NOTE_ICON;
        return (
          <li key={`${f.label}-${i}`} className="flex gap-3">
            <mark.icon className={cn("mt-0.5 h-4 w-4 shrink-0", mark.className)} aria-label={mark.label} />
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <span className="font-medium">{f.label}.</span> <span className="text-muted-foreground">{f.text}</span>
              <AdvisoryLine advisory={f.advisory} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The first page of every report: the answer, a short summary, the reasons, what to do and
 * what wasn't checked. The full evidence follows below it.
 */
export function ReportBrief({ brief, style, riskScore, children }: { brief: Brief; style: VerdictStyle; riskScore?: number; children?: ReactNode }) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const heading = useId();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(briefText(brief, style.label));
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied(null), 2500);
  };

  return (
    <article aria-labelledby={heading} className="overflow-hidden rounded-lg border border-border bg-card">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border p-4 md:px-6">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted-foreground">
            {brief.title} · {new Date(brief.checkedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
          </p>
          <h2 id={heading} className="text-lg font-semibold [overflow-wrap:anywhere]">
            {brief.subject}
          </h2>
        </div>
        <Button variant="outline" size="sm" className="print:hidden" onClick={() => void copy()}>
          {copied === "yes" ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
          <span role="status">{copied === "yes" ? "Copied" : copied === "failed" ? "Couldn't copy" : "Copy summary"}</span>
        </Button>
      </header>

      <div className={cn("flex items-start gap-3 border-b p-4 md:p-6", style.className)}>
        <style.icon className="h-7 w-7 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-xl font-semibold">{style.label}</p>
          <p className="text-foreground/90">{brief.answer}</p>
        </div>
        {riskScore !== undefined && (
          <div className="shrink-0 text-right">
            <p className="font-mono text-3xl font-semibold">{riskScore}</p>
            <p className="text-xs text-foreground/70">risk / 100</p>
          </div>
        )}
      </div>

      <div className="space-y-6 p-4 md:p-6">
        <Part title="Summary">
          <p className="[overflow-wrap:anywhere]">{brief.summary}</p>
          {children}
        </Part>
        {brief.findings.length > 0 && (
          <Part title={brief.findingsTitle}>
            <Findings items={brief.findings} />
          </Part>
        )}
        {brief.inFavour.length > 0 && (
          <Part title="In its favour">
            <Findings items={brief.inFavour} />
          </Part>
        )}
        <Part title="What to do">
          <ol className="list-decimal space-y-1 pl-5 text-sm marker:text-muted-foreground">
            {brief.actions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ol>
        </Part>
        {brief.notChecked.length > 0 && (
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Not checked:</span> {brief.notChecked.join(", ")}. These gave no answer, so the result leaves them out.
          </p>
        )}
      </div>
    </article>
  );
}

/** Heading that separates the short report from the evidence under it. */
export const EvidenceHeading = () => <h2 className="pt-2 text-lg font-semibold">Full evidence</h2>;
