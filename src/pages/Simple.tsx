import { FormEvent, lazy, Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2, MessageCircle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PageShell } from "@/components/layout/PageShell";
import { AdvisoryLine, HelpBox } from "@/components/report/ReportExtras";
import { useLanguage } from "@/lib/i18n";
import { checkMessage, saveActivity, shareReport, SITE_URL, type MessageReport } from "@/lib/scan/client";
import { cn } from "@/lib/utils";

const MessageReportView = lazy(() => import("@/components/scan/MessageCheck").then((m) => ({ default: m.MessageReportView })));

const BIG: Record<MessageReport["verdict"], { emoji: string; className: string }> = {
  dangerous: { emoji: "🔴", className: "border-destructive bg-destructive/10" },
  suspicious: { emoji: "🟠", className: "border-highlight bg-highlight/10" },
  no_red_flags: { emoji: "🟢", className: "border-emerald-600 bg-emerald-600/10" },
  incomplete: { emoji: "⚪", className: "border-border bg-muted" },
};

/** Text shared from another app (the phone's share menu) arrives as ?text=, ?url= or ?title=. */
export function sharedInput(params: URLSearchParams): string {
  return [params.get("text"), params.get("url"), params.get("title")].filter((v): v is string => Boolean(v?.trim())).filter((v, i, all) => all.indexOf(v) === i && !all.some((o, j) => j !== i && o.includes(v) && o !== v)).join("\n").trim();
}

/**
 * Simple mode: one big box, big text, Hindi or English, one answer. Made for parents and anyone
 * who just wants to know "is this a scam?". Also where the phone's share menu sends things.
 */
export default function Simple() {
  const { t, lang } = useLanguage();
  const [params] = useSearchParams();
  const [text, setText] = useState(() => sharedInput(params));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<MessageReport | null>(null);
  const [details, setDetails] = useState(false);

  const run = async (value: string) => {
    if (!value.trim()) return;
    setLoading(true);
    setError(null);
    setReport(null);
    setDetails(false);
    try {
      const result = await checkMessage("auto", value);
      setReport(result);
      saveActivity({ tool: result.kind === "link" ? "website" : "message", subject: value.replace(/\s+/g, " ").slice(0, 60), verdict: result.verdict, verdictLabel: t(`verdict.${result.verdict}`), checkedAt: result.checkedAt });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The check failed.");
    } finally {
      setLoading(false);
    }
  };

  const started = useRef(false);
  useEffect(() => {
    if (text && !started.current && sharedInput(params)) {
      started.current = true;
      void run(text);
    }
    // Run once for something shared from another app.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const advisory = report?.links.find((l) => l.advisory)?.advisory;

  const sendToFamily = async () => {
    if (!report) return;
    const win = window.open("", "_blank");
    if (win) win.opener = null;
    let link = "";
    try {
      const signedReport = report.kind === "link" && report.website ? report.website : report;
      const { id } = await shareReport(report.kind === "link" ? "website" : "message", signedReport);
      link = `${SITE_URL}/r/${id}`;
    } catch {
      link = SITE_URL;
    }
    const credit = advisory ? `\n${advisory.text}: ${advisory.url}` : "";
    const message = `${BIG[report.verdict].emoji} Trustek Shield: ${t(`verdict.${report.verdict}`)}\n${t(`advice.${report.verdict}`)}${credit}\n${link}`;
    const target = `https://wa.me/?text=${encodeURIComponent(message)}`;
    if (win) win.location.href = target;
    else window.open(target, "_blank", "noopener");
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(text);
  };

  return (
    <PageShell title={t("simple.title")}>
      <div className="space-y-6 text-lg">
        <h1 className="text-4xl font-bold tracking-tight">{t("simple.title")}</h1>
        {!report && (
          <form onSubmit={submit} className="space-y-4">
            <label htmlFor="simple-input" className="block text-xl text-muted-foreground">
              {t("simple.body")}
            </label>
            <Textarea id="simple-input" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("simple.placeholder")} className="text-lg" lang={lang} />
            <Button type="submit" size="lg" className="h-14 w-full text-xl" disabled={loading || !text.trim()}>
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-6 w-6 animate-spin" /> {t("simple.checking")}
                </>
              ) : (
                t("simple.check")
              )}
            </Button>
            {error && <p className="text-destructive" role="alert">{error}</p>}
          </form>
        )}

        {report && (
          <div className="space-y-6">
            <div className={cn("rounded-xl border-2 p-6", BIG[report.verdict].className)} role="status">
              <p className="text-4xl font-bold">
                <span aria-hidden="true">{BIG[report.verdict].emoji}</span> {t(`verdict.${report.verdict}`)}
              </p>
              <p className="mt-3 text-xl">{t(`advice.${report.verdict}`)}</p>
              <AdvisoryLine advisory={advisory} />
            </div>
            <HelpBox show={report.verdict === "dangerous" || report.verdict === "suspicious"} />
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button size="lg" className="h-14 text-lg" onClick={() => void sendToFamily()}>
                <MessageCircle className="mr-2 h-5 w-5" /> {t("simple.family")}
              </Button>
              <Button size="lg" variant="outline" className="h-14 text-lg" onClick={() => { setReport(null); setText(""); }}>
                <RotateCcw className="mr-2 h-5 w-5" /> {t("simple.again")}
              </Button>
            </div>
            <button type="button" className="text-base text-primary underline" onClick={() => setDetails((d) => !d)}>
              {t("simple.details")}
            </button>
            {details && (
              <div className="text-base">
                <Suspense fallback={<Loader2 className="h-6 w-6 animate-spin" />}>
                  <MessageReportView report={report} />
                </Suspense>
              </div>
            )}
          </div>
        )}
      </div>
    </PageShell>
  );
}
