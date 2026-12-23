import { useState } from "react";
import { AlertOctagon, AlertTriangle, CheckCircle2, ChevronRight, CircleDashed, Download, Eye, EyeOff, HelpCircle, Info, Printer, ShieldAlert, ShieldCheck, ShieldQuestion, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { isWatched, toggleWatch, type ScanReport } from "@/lib/scan/client";
import { EvidenceHeading, ReportBrief } from "@/components/report/ReportBrief";
import { AdvisoryLine, HelpBox, ServicesLine, ShareBar } from "@/components/report/ReportExtras";
import { websiteBrief } from "@/lib/report/brief";
import { ReportFeedback } from "./ReportFeedback";
import { ReportSite } from "./ReportSite";
import type { Signal, SignalStatus, Verdict } from "../../../supabase/functions/_shared/scan/types.ts";

export const VERDICT_STYLES: Record<Verdict, { label: string; className: string; bar: string; icon: typeof ShieldAlert }> = {
  dangerous: { label: "Likely dangerous", className: "border-destructive/50 bg-destructive/10 text-destructive dark:text-red-400", bar: "bg-destructive", icon: ShieldAlert },
  suspicious: { label: "Suspicious", className: "border-highlight/50 bg-highlight/10 text-highlight", bar: "bg-highlight", icon: AlertTriangle },
  no_red_flags: { label: "No red flags found", className: "border-emerald-600/40 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400", bar: "bg-emerald-600", icon: ShieldCheck },
  incomplete: { label: "Couldn't fully check", className: "border-border bg-muted text-muted-foreground", bar: "bg-muted-foreground", icon: ShieldQuestion },
};

const STATUS: Record<SignalStatus, { icon: typeof Info; className: string; label: string }> = {
  danger: { icon: AlertOctagon, className: "text-destructive dark:text-red-400", label: "Danger" },
  warning: { icon: AlertTriangle, className: "text-highlight", label: "Warning" },
  info: { icon: Info, className: "text-primary", label: "Note" },
  ok: { icon: CheckCircle2, className: "text-emerald-600 dark:text-emerald-400", label: "OK" },
  skipped: { icon: CircleDashed, className: "text-muted-foreground", label: "Not set up" },
  error: { icon: XCircle, className: "text-muted-foreground", label: "Couldn't check" },
};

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
  const status = STATUS[signal.status];
  const details = signal.details ? Object.entries(signal.details) : [];
  return (
    <li className="flex gap-3 py-4">
      <status.icon className={cn("mt-0.5 h-5 w-5 shrink-0", status.className)} aria-label={status.label} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h4 className="font-medium">{signal.label}</h4>
          {signal.source && (
            <span className="text-xs text-muted-foreground">
              Source:{" "}
              {signal.source.url ? (
                <a href={signal.source.url} target="_blank" rel="noreferrer noopener" className="underline hover:text-foreground">
                  {signal.source.name}
                </a>
              ) : (
                signal.source.name
              )}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-sm text-muted-foreground">{signal.summary}</p>
        <AdvisoryLine advisory={signal.advisory} />
        {details.length > 0 && (
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">Evidence</summary>
            <dl className="mt-2 grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-1 rounded-md bg-muted/50 p-3 text-xs">
              {details.map(([key, value]) => (
                <div key={key} className="contents">
                  <dt className="text-muted-foreground">{humanize(key)}</dt>
                  <dd className="break-all font-mono">{formatValue(value)}</dd>
                </div>
              ))}
            </dl>
          </details>
        )}
      </div>
    </li>
  );
}

export function VerdictBanner({ verdict, riskScore, headline, compact = false, style: custom }: { verdict: Verdict; riskScore?: number; headline: string; compact?: boolean; style?: (typeof VERDICT_STYLES)[Verdict] }) {
  const style = custom ?? VERDICT_STYLES[verdict];
  return (
    <div className={cn("rounded-lg border p-4", style.className, compact ? "" : "md:p-6")}>
      <div className="flex items-start gap-3">
        <style.icon className={cn("shrink-0", compact ? "h-5 w-5" : "h-7 w-7")} />
        <div className="flex-1">
          <p className={cn("font-semibold", compact ? "" : "text-xl")}>{style.label}</p>
          <p className="text-sm text-foreground/80">{headline}</p>
        </div>
        {riskScore !== undefined && (
          <div className="text-right">
            <p className={cn("font-mono font-semibold", compact ? "text-lg" : "text-3xl")}>{riskScore}</p>
            <p className="text-xs text-foreground/70">risk / 100</p>
          </div>
        )}
      </div>
      {riskScore !== undefined && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-foreground/10" aria-hidden="true">
          <div className={cn("h-full rounded-full", style.bar)} style={{ width: `${Math.max(riskScore, 2)}%` }} />
        </div>
      )}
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
          {new Date(report.checkedAt).toLocaleString()} · {(report.durationMs / 1000).toFixed(1)} s · {report.signals.length} checks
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
          <details key={group.category} open={problems > 0} className="report-group group">
            <summary className="flex cursor-pointer items-baseline gap-2 border-b border-border pb-2 text-sm">
              <ChevronRight className="h-4 w-4 shrink-0 self-center text-muted-foreground transition-transform group-open:rotate-90 print:hidden" aria-hidden="true" />
              <h3 className="flex-1 font-semibold uppercase tracking-wide text-muted-foreground">{CATEGORY_LABELS[group.category]}</h3>
              <span className="shrink-0 text-xs text-muted-foreground">
                {total}, {problems ? `${problems} ${problems === 1 ? "concern" : "concerns"}` : unanswered ? `${unanswered} without an answer` : "no concerns"}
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

      <div className="flex items-start gap-2 rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">
        <HelpCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Automated checks can't prove a site is safe: a brand-new scam can pass every test. If a message pushed you to this link,
          open the company's site yourself instead. Scanner version {report.version}.
        </p>
      </div>

      {!shared && (
        <>
          <ShareBar tool="website" report={report} verdictLabel={VERDICT_STYLES[report.verdict].label} subject={report.registrableDomain ?? report.hostname} headline={report.headline} />
          <ReportFeedback tool="website" subject={report.url} verdict={report.verdict} version={report.version} signals={report.signals} />
          <ReportSite url={report.finalUrl ?? report.url} flagged={report.verdict === "dangerous" || report.verdict === "suspicious"} />
        </>
      )}

      <div className="flex flex-wrap gap-2 print:hidden">
        {!shared && (
          <Button variant="outline" onClick={() => setWatched(toggleWatch(report))}>
            {watched ? <EyeOff className="mr-2 h-4 w-4" /> : <Eye className="mr-2 h-4 w-4" />}
            {watched ? "Stop watching" : "Watch this site"}
          </Button>
        )}
        <Button variant="outline" onClick={() => window.print()}>
          <Printer className="mr-2 h-4 w-4" /> Print or save as PDF
        </Button>
        <Button variant="outline" onClick={download}>
          <Download className="mr-2 h-4 w-4" /> Download data (JSON)
        </Button>
      </div>
    </section>
  );
}
