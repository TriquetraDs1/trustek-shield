import { useId, useState, type ReactNode } from "react";
import { briefText, type Finding, type ReportBrief as Brief } from "@/lib/report/brief";
import { fullLabel, TONE_BAND, type VerdictStyle } from "@/lib/report/verdict";
import { cn } from "@/lib/utils";
import { AdvisoryLine } from "./ReportExtras";
import { Clues, FactsTable, PageQuote, Places, ScoreTable } from "./ReportDetails";
import { StatusWord } from "./StatusWord";

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="break-inside-avoid">
    <h3 className="mb-2.5 text-2xl font-bold">{title}</h3>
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
export function ReportBrief({ brief, style, riskScore, help, children }: { brief: Brief; style: VerdictStyle; riskScore?: number; help?: ReactNode; children?: ReactNode }) {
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
          <h2 id={heading} className="text-3xl font-bold [overflow-wrap:anywhere]">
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

      <div className={cn("rounded-bubble p-6 print:border print:border-foreground sm:p-8", TONE_BAND[style.tone])}>
        {/* A clean result is set smaller than a warning, and its caveat nearly as large, so nobody reads it as a promise. */}
        <p className={cn("font-display text-4xl font-extrabold leading-none", !style.caveat && "sm:text-6xl sm:leading-none")}>{style.label}</p>
        {style.caveat && <p className="mt-3 text-xl font-bold sm:text-2xl">{style.caveat}</p>}
        <p className="mt-3 max-w-xl text-lg sm:text-xl">{brief.answer}</p>
        {/* A low number next to a clean result would read as "0% risk", so only warnings get one. */}
        {riskScore !== undefined && (style.tone === "danger" || style.tone === "warn") && (
          <div className="mt-6 max-w-md">
            <p className="font-semibold">Risk score: {riskScore} out of 100</p>
            <div className="mt-2 h-3.5 overflow-hidden rounded-full border-2 border-current" aria-hidden="true">
              <div className="h-full bg-current" style={{ width: `${riskScore}%` }} />
            </div>
          </div>
        )}
      </div>

      <div className="mt-9 space-y-11">
        <Part title="Summary">
          <p className="text-lg [overflow-wrap:anywhere]">{brief.summary}</p>
          {children}
        </Part>
        {brief.findings.length > 0 && (
          <Part title={brief.findingsTitle}>
            <Findings items={brief.findings} />
          </Part>
        )}
        {brief.clues && brief.clues.length > 0 && (
          <Part title="The words that push you">
            <Clues items={brief.clues} />
          </Part>
        )}
        <Part title="What to do">
          <ol className="list-decimal space-y-1.5 pl-6 text-lg marker:font-bold">
            {brief.actions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ol>
        </Part>
        {help}
        {brief.recovery && brief.recovery.length > 0 && (
          <Part title="If you already…">
            <FactsTable facts={brief.recovery.map((s) => ({ label: s.when, value: s.then }))} />
          </Part>
        )}
        {brief.facts.map((group) => group.facts.length > 0 && (
          <Part key={group.title} title={group.title}>
            <FactsTable facts={group.facts} />
          </Part>
        ))}
        {brief.page && (
          <Part title="What the page says">
            <PageQuote page={brief.page} />
          </Part>
        )}
        {brief.inFavour.length > 0 && (
          <Part title="In its favour">
            <Findings items={brief.inFavour} />
          </Part>
        )}
        {brief.score.length > 0 && riskScore !== undefined && (
          <Part title="How the score was worked out">
            <ScoreTable parts={brief.score} total={riskScore} />
          </Part>
        )}
        {brief.report.length > 0 && (
          <Part title="Help get it taken down">
            <Places items={brief.report} />
          </Part>
        )}
        {brief.lookups.length > 0 && (
          <Part title="Look further yourself">
            <p className="mb-2 text-muted-foreground">These are other people's sites. Nothing goes to them unless you open one.</p>
            <Places items={brief.lookups} />
          </Part>
        )}
        {brief.tips.length > 0 && (
          <Part title="For a firmer answer">
            <ul className="list-disc space-y-1 pl-5">
              {brief.tips.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </Part>
        )}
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
export const EvidenceHeading = () => <h2 className="border-t border-border pt-10 text-3xl font-bold">Full evidence</h2>;
