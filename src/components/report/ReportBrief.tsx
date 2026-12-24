import { useId, useState, type ReactNode } from "react";
import { briefText, type Finding, type ReportBrief as Brief } from "@/lib/report/brief";
import { fullLabel, TONE_BAND, type VerdictStyle } from "@/lib/report/verdict";
import { cn } from "@/lib/utils";
import { AdvisoryLine } from "./ReportExtras";
import { StatusWord } from "./StatusWord";

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="break-inside-avoid">
    <h3 className="mb-1.5 text-xl font-bold">{title}</h3>
    {children}
  </div>
);

function Findings({ items }: { items: Finding[] }) {
  return (
    <ul className="divide-y divide-border border-y border-border">
      {items.map((f, i) => (
        <li key={`${f.label}-${i}`} className="gap-4 py-2.5 sm:grid sm:grid-cols-[6rem_1fr]">
          <StatusWord status={f.status} />
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <span className="font-semibold">{f.label}.</span> {f.text}
            <AdvisoryLine advisory={f.advisory} />
          </div>
        </li>
      ))}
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
      await navigator.clipboard.writeText(briefText(brief, fullLabel(style)));
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied(null), 2500);
  };

  return (
    <article aria-labelledby={heading}>
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 pb-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 id={heading} className="text-2xl font-bold [overflow-wrap:anywhere]">
            {brief.subject}
          </h2>
          <p className="text-muted-foreground">
            {brief.title}, {new Date(brief.checkedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
          </p>
        </div>
        <button type="button" className="text-primary underline underline-offset-4 hover:no-underline print:hidden" onClick={() => void copy()}>
          <span role="status">{copied === "yes" ? "Copied" : copied === "failed" ? "Couldn't copy" : "Copy summary"}</span>
        </button>
      </header>

      <div className={cn("rounded p-5 print:border print:border-foreground sm:p-6", TONE_BAND[style.tone])}>
        <p className="font-display text-3xl font-extrabold leading-tight">{style.label}</p>
        {style.caveat && <p className="mt-1 text-lg font-bold">{style.caveat}</p>}
        <p className="mt-1.5 text-lg">{brief.answer}</p>
        {/* A low number next to a clean result would read as "0% risk", so only warnings get one. */}
        {riskScore !== undefined && (style.tone === "danger" || style.tone === "warn") && <p className="mt-2">Risk score: {riskScore} out of 100</p>}
      </div>

      <div className="mt-6 space-y-7">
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
          <ol className="list-decimal space-y-1 pl-5">
            {brief.actions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ol>
        </Part>
        {brief.notChecked.length > 0 && (
          <p>
            <span className="font-semibold">Not checked:</span> {brief.notChecked.join(", ")}. These gave no answer, so the result leaves them out.
          </p>
        )}
      </div>
    </article>
  );
}

/** Heading that separates the short report from the evidence under it. */
export const EvidenceHeading = () => <h2 className="pt-6 text-2xl font-bold">Full evidence</h2>;
