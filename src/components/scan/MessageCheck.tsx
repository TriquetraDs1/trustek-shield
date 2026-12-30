import { FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { checkMessage, saveActivity, type MessageReport } from "@/lib/scan/client";
import { readImageText, type ImageLanguage } from "@/lib/scan/ocr";
import { readQrCode } from "@/lib/scan/qr";
import { EvidenceHeading, ReportBrief } from "@/components/report/ReportBrief";
import { messageBrief } from "@/lib/report/brief";
import { day, mainLink } from "@/lib/report/details";
import { HelpBox, ShareBar } from "@/components/report/ReportExtras";
import { SeePage } from "@/components/report/SeePage";
import { SectionTitle } from "@/components/report/SectionTitle";
import { Working } from "@/components/ui/working";
import { fullLabel, TONE_TEXT, VERDICT_STYLES } from "@/lib/report/verdict";
import { ImageLanguagePicker } from "./ImageLanguagePicker";
import { ScanReportView, SignalRow } from "./ScanReportView";
import { ReportNumberForm } from "./ReportNumberForm";
import { useReportText } from "@/lib/report/use-report-text";

export function MessageReportView({ report, message, shared = false, answered = false }: { report: MessageReport; message?: string; shared?: boolean; answered?: boolean }) {
  const tr = useReportText();
  if (report.kind === "link" && report.website) return <ScanReportView report={report.website} shared={shared} answered={answered} />;
  const style = VERDICT_STYLES[report.verdict];
  const flagged = report.verdict === "dangerous" || report.verdict === "suspicious";
  const order = { danger: 0, warning: 1, info: 2, ok: 3, error: 4, skipped: 5 } as const;
  const signals = [...report.signals].sort((a, b) => order[a.status] - order[b.status]);
  return (
    <section aria-label="Message report" className="space-y-6">
      <ReportBrief brief={messageBrief(report, message)} style={style} riskScore={report.riskScore} help={flagged && <HelpBox />} answered={answered}>
        <SeePage report={mainLink(report)?.report} />
      </ReportBrief>

      {(report.links.length > 0 || report.identifiers.length > 0 || signals.length > 0) && <EvidenceHeading />}

      {report.links.length > 0 && (
        <div>
          <SectionTitle>{tr("Links in it")}</SectionTitle>
          <ul className="divide-y divide-border text-sm">
            {report.links.map((link) => (
              <li key={link.url} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span className="break-all font-mono text-sm">{link.url}</span>
                <span className="flex items-center gap-3">
                  <span className={TONE_TEXT[VERDICT_STYLES[link.verdict].tone]}>{tr(fullLabel(VERDICT_STYLES[link.verdict]))}</span>
                  {!shared && (
                    <Link className="text-sm text-primary underline" to={`/tools/website-scanner?url=${encodeURIComponent(link.url)}`}>
                      {tr("Full report")}
                    </Link>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {report.identifiers.length > 0 && (
        <div>
          <SectionTitle>{tr("Numbers and UPI IDs")}</SectionTitle>
          <ul className="divide-y divide-border text-sm">
            {report.identifiers.map((id) => (
              <li key={id.display} className="flex items-center justify-between gap-2 py-3">
                <span className="font-mono">{id.display}</span>
                <span className="text-sm text-muted-foreground">{tr(id.reporters ? `Reports: ${id.reporters}` : "Not reported to us yet")}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {signals.length > 0 && (
        <div>
          <SectionTitle>{tr("What we found")}</SectionTitle>
          <ul className="divide-y divide-border">
            {signals.map((signal, i) => (
              <SignalRow key={`${signal.id}-${i}`} signal={signal} />
            ))}
          </ul>
        </div>
      )}

      {report.background && report.background.reports.length > 0 && (
        <div>
          <SectionTitle>{tr("News reports about this kind of scam")}</SectionTitle>
          <ul className="divide-y divide-border text-sm">
            {report.background.reports.map((r) => (
              <li key={r.url} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <a href={r.url} target="_blank" rel="noreferrer noopener" className="text-primary underline hover:no-underline">
                  {r.publisher}
                </a>
                <span className="text-muted-foreground">{r.date && tr(day(r.date) ?? r.date)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-sm text-muted-foreground">
        {tr(`Your message isn't stored. Only the scam type found (like "fake KYC") is counted for the Scam alerts page. Checker version ${report.version}.`)}
      </p>

      {!shared && (
        <ShareBar tool="message" report={report} verdictLabel={fullLabel(style)} subject={report.kind === "identifier" ? report.identifiers[0]?.display ?? "" : "a message"} headline={report.headline} />
      )}
      <Button variant="outline" className="print:hidden" onClick={() => window.print()}>
        {tr("Print or save as PDF")}
      </Button>
    </section>
  );
}

function useCheck() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<MessageReport | null>(null);
  // Kept only on this page, for the "search for the wording" links.
  const [checked, setChecked] = useState("");
  const run = async (kind: "message" | "email" | "identifier" | "auto", text: string) => {
    setLoading(true);
    setError(null);
    setReport(null);
    try {
      const result = await checkMessage(kind, text);
      setReport(result);
      setChecked(text);
      const subject = result.kind === "identifier" ? result.identifiers[0]?.display ?? text.slice(0, 40) : text.replace(/\s+/g, " ").slice(0, 60);
      saveActivity({ tool: "message", subject, verdict: result.verdict, verdictLabel: fullLabel(VERDICT_STYLES[result.verdict]), checkedAt: result.checkedAt }, result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The check failed.");
    } finally {
      setLoading(false);
    }
  };
  return { loading, error, report, checked, run, setError };
}

export function MessageCheck() {
  const tr = useReportText();
  const message = useCheck();
  const email = useCheck();
  const number = useCheck();
  const [text, setText] = useState("");
  const [emailText, setEmailText] = useState("");
  const [value, setValue] = useState("");
  const [ocr, setOcr] = useState<number | null>(null);
  const [language, setLanguage] = useState<ImageLanguage>("eng+hin");

  const onImage = async (file: File | undefined) => {
    if (!file?.type.startsWith("image/")) return;
    message.setError(null);
    setOcr(0);
    try {
      const [read, qr] = await Promise.all([readImageText(file, setOcr, language), readQrCode(file).catch(() => null)]);
      const combined = [qr?.raw, read.trim()].filter(Boolean).join("\n");
      setText(combined);
      if (combined.length >= 3) await message.run("message", combined);
      else message.setError("Couldn't find any text in that picture. Type or paste the message instead.");
    } catch {
      message.setError("Couldn't read that picture. Type or paste the message instead.");
    } finally {
      setOcr(null);
    }
  };

  const submit = (fn: () => void) => (e: FormEvent) => {
    e.preventDefault();
    fn();
  };

  return (
    <Tabs defaultValue="message">
      <TabsList className="print:hidden">
        <TabsTrigger value="message">{tr("Message")}</TabsTrigger>
        <TabsTrigger value="email">{tr("Email")}</TabsTrigger>
        <TabsTrigger value="number">{tr("Number or UPI ID")}</TabsTrigger>
      </TabsList>

      <TabsContent value="message" className="mt-6 space-y-8">
        <form onSubmit={submit(() => void message.run("message", text))} className="space-y-3 print:hidden">
          <Label htmlFor="msg">{tr("SMS, WhatsApp or any message")}</Label>
          <Textarea id="msg" rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder={tr("Paste the message here. Links, phone numbers and UPI IDs in it are checked too.")} required />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={message.loading || ocr !== null}>
              {message.loading ? tr("Checking…") : tr("Check message")}
            </Button>
            <Label htmlFor="msg-image" className="flex h-12 cursor-pointer items-center rounded border-2 border-foreground/20 px-6 hover:border-foreground/50">
              {ocr !== null ? tr(`Reading… ${Math.round(ocr * 100)}%`) : tr("Use a screenshot")}
            </Label>
            <input id="msg-image" type="file" accept="image/*" className="sr-only" onChange={(e) => void onImage(e.target.files?.[0])} />
          </div>
          <ImageLanguagePicker id="msg-language" value={language} onChange={setLanguage} disabled={ocr !== null} />
          <p className="text-sm text-muted-foreground">{tr("Screenshots are read on your device. The message isn't stored.")}</p>
        </form>
        {message.loading && <Working>{tr("Reading it and checking every link and number inside…")}</Working>}
        {message.error && <p className="text-sm text-destructive" role="alert">{tr(message.error)}</p>}
        {message.report && <MessageReportView report={message.report} message={message.checked} />}
      </TabsContent>

      <TabsContent value="email" className="mt-6 space-y-8">
        <form onSubmit={submit(() => void email.run("email", emailText))} className="space-y-3 print:hidden">
          <Label htmlFor="email-raw">{tr("The email")}</Label>
          <Textarea id="email-raw" rows={9} value={emailText} onChange={(e) => setEmailText(e.target.value)} placeholder={tr("Paste the email. For the sender checks, paste the full original: in Gmail open the email, ⋮ menu → Show original → Copy to clipboard.")} required />
          <Button type="submit" disabled={email.loading}>
            {email.loading ? tr("Checking…") : tr("Check email")}
          </Button>
        </form>
        {email.loading && <Working>{tr("Reading it and checking every link and number inside…")}</Working>}
        {email.error && <p className="text-sm text-destructive" role="alert">{tr(email.error)}</p>}
        {email.report && <MessageReportView report={email.report} message={email.checked} />}
      </TabsContent>

      <TabsContent value="number" className="mt-6 space-y-8">
        <form onSubmit={submit(() => void number.run("identifier", value))} className="space-y-3 print:hidden">
          <Label htmlFor="identifier">{tr("Phone number or UPI ID")}</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input id="identifier" value={value} onChange={(e) => setValue(e.target.value)} placeholder={tr("+91 98765 43210 or name@okaxis")} autoComplete="off" required />
            <Button type="submit" disabled={number.loading} className="sm:w-32">
              {number.loading ? tr("Checking…") : tr("Check")}
            </Button>
          </div>
        </form>
        {number.loading && <Working>{tr("Reading it and checking every link and number inside…")}</Working>}
        {number.error && <p className="text-sm text-destructive" role="alert">{tr(number.error)}</p>}
        {number.report && <MessageReportView report={number.report} />}
        <ReportNumberForm defaultValue={value} />
      </TabsContent>
    </Tabs>
  );
}
