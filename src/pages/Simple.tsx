import { FormEvent, lazy, Suspense, useEffect, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PageShell } from "@/components/layout/PageShell";
import { AdvisoryLine, HelpBox } from "@/components/report/ReportExtras";
import { Working } from "@/components/ui/working";
import { useLanguage } from "@/lib/i18n";
import { useReportText } from "@/lib/report/use-report-text";
import { TONE_BAND, VERDICT_STYLES } from "@/lib/report/verdict";
import { checkMessage, saveActivity, shareReport, SITE_URL, type MessageReport } from "@/lib/scan/client";
import { cn } from "@/lib/utils";

const MessageReportView = lazy(() => import("@/components/scan/MessageCheck").then((m) => ({ default: m.MessageReportView })));

/** Colour marks for the WhatsApp text, which can't be styled. No green: a clean result isn't a promise. */
const CHAT_MARK: Record<MessageReport["verdict"], string> = { dangerous: "🔴", suspicious: "🟠", no_red_flags: "🔵", incomplete: "⚪" };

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
  const tr = useReportText();
  const [params] = useSearchParams();
  const handedOver = (useLocation().state as { text?: string } | null)?.text ?? "";
  const [text, setText] = useState(() => handedOver || sharedInput(params));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<MessageReport | null>(null);
  const [details, setDetails] = useState(false);

  // On its own (in the history or a WhatsApp message) the clean result always carries its caveat.
  const verdictLabel = (verdict: MessageReport["verdict"]) => t(`verdict.${verdict}`) + (verdict === "no_red_flags" ? ` (${t("verdict.notGuarantee")})` : "");

  const run = async (value: string) => {
    if (!value.trim()) return;
    setLoading(true);
    setError(null);
    setReport(null);
    setDetails(false);
    try {
      const result = await checkMessage("auto", value);
      setReport(result);
      saveActivity({ tool: result.kind === "link" ? "website" : "message", subject: value.replace(/\s+/g, " ").slice(0, 60), verdict: result.verdict, verdictLabel: verdictLabel(result.verdict), checkedAt: result.checkedAt }, result.kind === "link" && result.website ? result.website : result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The check failed.");
    } finally {
      setLoading(false);
    }
  };

  const started = useRef(false);
  useEffect(() => {
    if (text && !started.current) {
      started.current = true;
      void run(text);
    }
    // Run once for something typed on the home page or shared from another app.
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
    const message = `${CHAT_MARK[report.verdict]} Trustek Shield: ${verdictLabel(report.verdict)}\n${t(`advice.${report.verdict}`)}${credit}\n${link}`;
    const target = `https://wa.me/?text=${encodeURIComponent(message)}`;
    if (win) win.location.href = target;
    else window.open(target, "_blank", "noopener");
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(text);
  };

  return (
    <PageShell title={t("simple.title")} heading={t("simple.title")} compact={report !== null} wide>
      <div className="text-lg">
        {!report && (
          <form onSubmit={submit} className="max-w-3xl space-y-4">
            <label htmlFor="simple-input" className="block">
              {t("simple.body")}
            </label>
            <Textarea id="simple-input" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("simple.placeholder")} className="text-lg" lang={lang} />
            {loading ? (
              <Working>{t("simple.checking")}</Working>
            ) : (
              <Button type="submit" size="lg" className="w-full sm:w-auto sm:px-12" disabled={!text.trim()}>
                {t("simple.check")}
              </Button>
            )}
            {error && (
              <p className="text-destructive" role="alert">
                {tr(error)}
              </p>
            )}
          </form>
        )}

        {report && (
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
            <div className="bubble max-w-2xl bg-muted px-5 py-3.5 lg:col-span-2">
              <p className="line-clamp-3 text-base [overflow-wrap:anywhere]">{text}</p>
            </div>
            <div className={cn("rounded-bubble p-6 sm:p-9", TONE_BAND[VERDICT_STYLES[report.verdict].tone])} role="status">
              <h2 className={cn("font-extrabold leading-none", report.verdict === "no_red_flags" ? "text-4xl" : "text-5xl sm:text-7xl sm:leading-none")}>{t(`verdict.${report.verdict}`)}</h2>
              {report.verdict === "no_red_flags" && <p className="mt-4 text-2xl font-bold">{t("verdict.caveat")}</p>}
              <p className="mt-4 max-w-xl text-xl sm:text-2xl sm:leading-snug">{t(`advice.${report.verdict}`)}</p>
              <AdvisoryLine advisory={advisory} />
            </div>
            {(report.verdict === "dangerous" || report.verdict === "suspicious") && (
              <div className="lg:row-span-3">
                <HelpBox />
              </div>
            )}
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap lg:col-start-1">
              <Button size="lg" className="h-auto min-h-14 whitespace-normal py-2" onClick={() => void sendToFamily()}>
                {t("simple.family")}
              </Button>
              <Button
                size="lg"
                variant="outline"
                onClick={() => {
                  setReport(null);
                  setText("");
                }}
              >
                {t("simple.again")}
              </Button>
            </div>
            <button type="button" className="justify-self-start text-primary lg:col-start-1 underline underline-offset-4 hover:no-underline" aria-expanded={details} onClick={() => setDetails((d) => !d)}>
              {t("simple.details")}
            </button>
            {details && (
              <div className="max-w-3xl border-t border-border pt-8 text-base lg:col-start-1">
                <Suspense fallback={<Working />}>
                  <MessageReportView report={report} message={text} />
                </Suspense>
              </div>
            )}
          </div>
        )}
      </div>
    </PageShell>
  );
}
