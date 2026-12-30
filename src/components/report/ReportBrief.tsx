import { useId, useState, type ReactNode } from "react";
import { briefText, type Finding, type ReportBrief as Brief } from "@/lib/report/brief";
import { fullLabel, TONE_BAND, type VerdictStyle } from "@/lib/report/verdict";
import { cn } from "@/lib/utils";
import { AdvisoryLine } from "./ReportExtras";
import { Clues, FactsTable, PageQuote, Places, ScoreTable } from "./ReportDetails";
import { StatusWord } from "./StatusWord";
import { useReportText, useLocale } from "@/lib/report/use-report-text";

function Part({ title, children }: { title: string; children: ReactNode }) {
  const tr = useReportText();
  return (
    <div className="break-inside-avoid">
      <h3 className="mb-1.5 text-xl font-bold">{tr(title)}</h3>
      {children}
    </div>
  );
}

/** A part most people don't need at first: its heading is there to press. Printing shows it open (index.css). */
function Fold({ title, children }: { title: string; children: ReactNode }) {
  const tr = useReportText();
  return (
    <details className="report-group">
      <summary className="py-2.5">
        <h3 className="inline text-lg font-bold">{tr(title)}</h3>
      </summary>
      <div className="pb-4 pt-1">{children}</div>
    </details>
  );
}

function Findings({ items }: { items: Finding[] }) {
  const tr = useReportText();
  const stop = useLocale() ? ":" : ".";
  return (
    <ul className="divide-y divide-border border-y border-border">
      {items.map((f, i) => (
        <li key={`${f.label}-${i}`} className="gap-4 py-2.5 sm:grid sm:grid-cols-[6rem_1fr]">
          <StatusWord status={f.status} />
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <span className="font-semibold">{tr(f.label)}{stop}</span> {tr(f.text)}
            <AdvisoryLine advisory={f.advisory} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * The first page of every report: the answer, a short summary, the reasons, what to do and the key facts.
 * The rest is folded away under its headings, and the full evidence follows below it.
 */
export function ReportBrief({ brief, style, riskScore, help, children }: { brief: Brief; style: VerdictStyle; riskScore?: number; help?: ReactNode; children?: ReactNode }) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const heading = useId();
  const tr = useReportText();
  const locale = useLocale();

  const [keyFacts, ...otherFacts] = brief.facts.filter((group) => group.facts.length > 0);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(briefText(brief, fullLabel(style), tr));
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
            {tr(brief.subject)}
          </h2>
          <p className="text-muted-foreground">
            {tr(brief.title)}, {new Date(brief.checkedAt).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })}
          </p>
        </div>
        <button type="button" className="text-primary underline underline-offset-4 hover:no-underline print:hidden" onClick={() => void copy()}>
          <span role="status">{tr(copied === "yes" ? "Copied" : copied === "failed" ? "Couldn't copy" : "Copy summary")}</span>
        </button>
      </header>

      <div className={cn("rounded p-5 print:border print:border-foreground sm:p-6", TONE_BAND[style.tone])}>
        <p className="font-display text-3xl font-extrabold leading-tight">{tr(style.label)}</p>
        {style.caveat && <p className="mt-1 text-lg font-bold">{tr(style.caveat)}</p>}
        <p className="mt-1.5 text-lg">{tr(brief.answer)}</p>
        {/* A low number next to a clean result would read as "0% risk", so only warnings get one. */}
        {riskScore !== undefined && (style.tone === "danger" || style.tone === "warn") && <p className="mt-2">{tr(`Risk score: ${riskScore} out of 100`)}</p>}
      </div>

      <div className="mt-6 space-y-7">
        <Part title="Summary">
          <p className="[overflow-wrap:anywhere]">{tr(brief.summary)}</p>
          {children}
        </Part>
        {brief.findings.length > 0 && (
          <Part title={brief.findingsTitle}>
            <Findings items={brief.findings} />
          </Part>
        )}
        <Part title="What to do">
          <ol className="list-decimal space-y-1 pl-5">
            {brief.actions.map((a) => (
              <li key={a}>{tr(a)}</li>
            ))}
          </ol>
        </Part>
        {help}
        {keyFacts && (
          <Part title={keyFacts.title}>
            <FactsTable facts={keyFacts.facts} />
          </Part>
        )}
        <div className="divide-y divide-border border-y border-border empty:hidden">
          {brief.clues && brief.clues.length > 0 && (
            <Fold title="The words that push you">
              <Clues items={brief.clues} />
            </Fold>
          )}
          {brief.recovery && brief.recovery.length > 0 && (
            <Fold title="If you already opened it, paid or shared something">
              <FactsTable facts={brief.recovery.map((s) => ({ label: s.when, value: s.then }))} />
            </Fold>
          )}
          {otherFacts.map((group) => (
            <Fold key={group.title} title={group.title}>
              <FactsTable facts={group.facts} />
            </Fold>
          ))}
          {brief.page && (
            <Fold title="What the page says">
              <PageQuote page={brief.page} />
            </Fold>
          )}
          {brief.inFavour.length > 0 && (
            <Fold title="In its favour">
              <Findings items={brief.inFavour} />
            </Fold>
          )}
          {brief.score.length > 0 && riskScore !== undefined && (
            <Fold title="How the score was worked out">
              <ScoreTable parts={brief.score} total={riskScore} />
            </Fold>
          )}
          {brief.report.length > 0 && (
            <Fold title="Help get it taken down">
              <Places items={brief.report} />
            </Fold>
          )}
          {brief.lookups.length > 0 && (
            <Fold title="Look further yourself">
              <p className="mb-2 text-muted-foreground">{tr("These are other people's sites. Nothing goes to them unless you open one.")}</p>
              <Places items={brief.lookups} />
            </Fold>
          )}
          {brief.tips.length > 0 && (
            <Fold title="For a firmer answer">
              <ul className="list-disc space-y-1 pl-5">
                {brief.tips.map((t) => (
                  <li key={t}>{tr(t)}</li>
                ))}
              </ul>
            </Fold>
          )}
        </div>
        {brief.notChecked.length > 0 && (
          <p>
            <span className="font-semibold">{tr("Not checked:")}</span> {brief.notChecked.map(tr).join(", ")}{locale ? "। " : ". "}{tr("These gave no answer, so the result leaves them out.")}
          </p>
        )}
      </div>
    </article>
  );
}

/** Heading that separates the short report from the evidence under it. */
export function EvidenceHeading() {
  const tr = useReportText();
  return <h2 className="pt-6 text-2xl font-bold">{tr("Full evidence")}</h2>;
}
