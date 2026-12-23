import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { isWatched, toggleWatch, type ScanReport } from "@/lib/scan/client";
import { EvidenceHeading, ReportBrief } from "@/components/report/ReportBrief";
import { AdvisoryLine, HelpBox, ServicesLine, ShareBar } from "@/components/report/ReportExtras";
import { StatusWord } from "@/components/report/StatusWord";
import { websiteBrief } from "@/lib/report/brief";
import { fullLabel, TONE_BAND, VERDICT_STYLES } from "@/lib/report/verdict";
import { ReportFeedback } from "./ReportFeedback";
import { ReportSite } from "./ReportSite";
import type { Signal, SignalStatus, Verdict } from "../../../supabase/functions/_shared/scan/types.ts";

const CATEGORY_LABELS: Record<Signal["category"], string> = {
  reputation: "Threat lists",
  address: "The address",
  domain: "Domain and registration",
  connection: "Connection and redirects",
  content: "What's on the page",
};
const CATEGORY_ORDER: Signal["category"][] = ["reputation", "address", "domain", "connection", "content"];
const STATUS_ORDER: SignalStatus[] = ["danger", "warning", "info", "ok", "error", "skipped"];

const formatValue = (value: unknown): string => {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.length ? value.join(", ") : "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
};
const humanize = (key: string) => key.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());

export function SignalRow({ signal }: { signal: Signal }) {
  const details = signal.details ? Object.entries(signal.details) : [];
  return (
    <li className="gap-4 py-3 sm:grid sm:grid-cols-[6rem_1fr]">
      <StatusWord status={signal.status} />
      <div className="min-w-0">
        <h4 className="font-semibold">{signal.label}</h4>
        <p className="[overflow-wrap:anywhere]">{signal.summary}</p>
        {signal.source && (
          <p className="text-sm text-muted-foreground">
            Source:{" "}
            {signal.source.url ? (
              <a href={signal.source.url} target="_blank" rel="noreferrer noopener" className="underline hover:no-underline">
                {signal.source.name}
              </a>
            ) : (
              signal.source.name
            )}
          </p>
        )}
        <AdvisoryLine advisory={signal.advisory} />
        {details.length > 0 && (
          <details className="mt-1 text-sm">
            <summary className="text-muted-foreground hover:text-foreground">Details</summary>
            <dl className="mt-2 grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-1 rounded bg-muted p-3">
              {details.map(([key, value]) => (
                <div key={key} className="contents">
                  <dt className="text-muted-foreground">{humanize(key)}</dt>
                  <dd className="break-all">{formatValue(value)}</dd>
                </div>
              ))}
            </dl>
          </details>
        )}
      </div>
    </li>
  );
}

export function VerdictBanner({ verdict, riskScore, headline, compact = false }: { verdict: Verdict; riskScore: number; headline: string; compact?: boolean }) {
  const style = VERDICT_STYLES[verdict];
  return (
    <div className={cn("rounded", TONE_BAND[style.tone], compact ? "px-4 py-3" : "p-5 sm:p-6")}>
      <p className={cn("font-display font-extrabold", compact ? "text-xl" : "text-3xl")}>{style.label}</p>
      {style.caveat && <p className="font-bold">{style.caveat}</p>}
      <p>{headline}</p>
      {(style.tone === "danger" || style.tone === "warn") && <p>Risk score: {riskScore} out of 100</p>}
    </div>
  );
}

export function ScanReportView({ report, shared = false }: { report: ScanReport; shared?: boolean }) {
  const [watched, setWatched] = useState(() => isWatched(report.url));
  const grouped = CATEGORY_ORDER.map((category) => ({
    category,
    signals: report.signals
      .filter((s) => s.category === category)
      .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status)),
  })).filter((group) => group.signals.length);

  const download = () => {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `trustek-report-${report.hostname}-${report.checkedAt.slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <section aria-label="Scan report" className="space-y-6">
      <ReportBrief brief={websiteBrief(report)} style={VERDICT_STYLES[report.verdict]} riskScore={report.riskScore} />
      <HelpBox show={report.verdict === "dangerous" || report.verdict === "suspicious"} />

      <EvidenceHeading />
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[8rem_1fr]">
        <dt className="text-muted-foreground">Checked</dt>
        <dd className="break-all font-mono">{report.url}</dd>
        {report.finalUrl && report.finalUrl !== report.url && (
          <>
            <dt className="text-muted-foreground">Ends up at</dt>
            <dd className="break-all font-mono">{report.finalUrl}</dd>
          </>
        )}
        <dt className="text-muted-foreground">Domain</dt>
        <dd className="font-mono">{report.registrableDomain ?? report.hostname}</dd>
        <dt className="text-muted-foreground">When</dt>
        <dd>
          {new Date(report.checkedAt).toLocaleString()}, {report.signals.length} checks in {(report.durationMs / 1000).toFixed(1)} seconds
        </dd>
        {report.model && (
          <>
            <dt className="text-muted-foreground">Model estimate</dt>
            <dd>
              {Math.round(report.model.phishingProbability * 100)}% chance of phishing, based on past scam sites
              {report.model.usedForVerdict ? " (raised the verdict)" : " (for comparison only)"}.
            </dd>
          </>
        )}
      </dl>
      <ServicesLine services={report.services} />

      {grouped.map((group) => {
        const problems = group.signals.filter((s) => s.status === "danger" || s.status === "warning").length;
        const unanswered = group.signals.filter((s) => s.status === "error" || s.status === "skipped").length;
        const total = `${group.signals.length} ${group.signals.length === 1 ? "check" : "checks"}`;
        return (
          // Groups with nothing to worry about start closed, so the problems are easy to find.
          <details key={group.category} open={problems > 0} className="report-group">
            <summary className="border-b-2 border-foreground pb-1">
              <h3 className="inline text-lg font-bold">{CATEGORY_LABELS[group.category]}</h3>{" "}
              <span className="text-muted-foreground">
                ({total}, {problems ? `${problems} ${problems === 1 ? "concern" : "concerns"}` : unanswered ? `${unanswered} without an answer` : "no concerns"})
              </span>
            </summary>
            <ul className="divide-y divide-border">
              {group.signals.map((signal) => (
                <SignalRow key={`${signal.id}-${signal.label}`} signal={signal} />
              ))}
            </ul>
          </details>
        );
      })}

      <p className="text-sm text-muted-foreground">
        No check can prove a site is safe. If a message sent you to this link, open the company's site yourself instead. Scanner version {report.version}.
      </p>

      {!shared && (
        <>
          <ShareBar tool="website" report={report} verdictLabel={fullLabel(VERDICT_STYLES[report.verdict])} subject={report.registrableDomain ?? report.hostname} headline={report.headline} />
          <ReportFeedback tool="website" subject={report.url} verdict={report.verdict} version={report.version} signals={report.signals} />
          <ReportSite url={report.finalUrl ?? report.url} flagged={report.verdict === "dangerous" || report.verdict === "suspicious"} />
        </>
      )}

      <div className="flex flex-wrap gap-2 print:hidden">
        {!shared && (
          <Button variant="outline" onClick={() => setWatched(toggleWatch(report))}>
            {watched ? "Stop watching" : "Watch this site"}
          </Button>
        )}
        <Button variant="outline" onClick={() => window.print()}>
          Print or save as PDF
        </Button>
        <Button variant="outline" onClick={download}>
          Download data (JSON)
        </Button>
      </div>
    </section>
  );
}
