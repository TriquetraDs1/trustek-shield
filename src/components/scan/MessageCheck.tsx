import { FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { ImageIcon, Loader2, Phone, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { checkMessage, saveActivity, type MessageReport } from "@/lib/scan/client";
import { readImageText } from "@/lib/scan/ocr";
import { readQrCode } from "@/lib/scan/qr";
import { EvidenceHeading, ReportBrief } from "@/components/report/ReportBrief";
import { messageBrief } from "@/lib/report/brief";
import { HelpBox, ShareBar } from "@/components/report/ReportExtras";
import { ScanReportView, SignalRow, VERDICT_STYLES } from "./ScanReportView";
import { ReportNumberForm } from "./ReportNumberForm";

const SectionTitle = ({ children }: { children: React.ReactNode }) => (
  <h3 className="border-b border-border pb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{children}</h3>
);

export function MessageReportView({ report, shared = false }: { report: MessageReport; shared?: boolean }) {
  if (report.kind === "link" && report.website) return <ScanReportView report={report.website} shared={shared} />;
  const style = VERDICT_STYLES[report.verdict];
  const flagged = report.verdict === "dangerous" || report.verdict === "suspicious";
  const order = { danger: 0, warning: 1, info: 2, ok: 3, error: 4, skipped: 5 } as const;
  const signals = [...report.signals].sort((a, b) => order[a.status] - order[b.status]);
  return (
    <section aria-label="Message report" className="space-y-6">
      <ReportBrief brief={messageBrief(report)} style={style} riskScore={report.riskScore} />
      <HelpBox show={flagged} />

      {(report.links.length > 0 || report.identifiers.length > 0 || signals.length > 0) && <EvidenceHeading />}

      {report.links.length > 0 && (
        <div>
          <SectionTitle>Links in it</SectionTitle>
          <ul className="divide-y divide-border text-sm">
            {report.links.map((link) => (
              <li key={link.url} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span className="break-all font-mono text-xs">{link.url}</span>
                <span className="flex items-center gap-3">
                  <span className={`rounded-full border px-2 py-0.5 text-xs ${VERDICT_STYLES[link.verdict].className}`}>{VERDICT_STYLES[link.verdict].label}</span>
                  {!shared && (
                    <Link className="text-xs text-primary underline" to={`/tools/website-scanner?url=${encodeURIComponent(link.url)}`}>
                      Full report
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
          <SectionTitle>Numbers and UPI IDs</SectionTitle>
          <ul className="divide-y divide-border text-sm">
            {report.identifiers.map((id) => (
              <li key={id.display} className="flex items-center justify-between gap-2 py-3">
                <span className="font-mono">{id.display}</span>
                <span className="text-xs text-muted-foreground">{id.reporters ? `Reported by ${id.reporters}` : "No reports yet"}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {signals.length > 0 && (
        <div>
          <SectionTitle>What we found</SectionTitle>
          <ul className="divide-y divide-border">
            {signals.map((signal, i) => (
              <SignalRow key={`${signal.id}-${i}`} signal={signal} />
            ))}
          </ul>
        </div>
      )}

      <p className="rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">
        Your message isn't stored. Only the scam type found (like "fake KYC") is counted for the Scam alerts page. Checker version {report.version}.
      </p>

      {!shared && (
        <ShareBar tool="message" report={report} verdictLabel={style.label} subject={report.kind === "identifier" ? report.identifiers[0]?.display ?? "" : "a message"} headline={report.headline} />
      )}
      <Button variant="outline" className="print:hidden" onClick={() => window.print()}>
        <Printer className="mr-2 h-4 w-4" /> Print or save as PDF
      </Button>
    </section>
  );
}

function useCheck() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<MessageReport | null>(null);
  const run = async (kind: "message" | "email" | "identifier" | "auto", text: string) => {
    setLoading(true);
    setError(null);
    setReport(null);
    try {
      const result = await checkMessage(kind, text);
      setReport(result);
      const subject = result.kind === "identifier" ? result.identifiers[0]?.display ?? text.slice(0, 40) : text.replace(/\s+/g, " ").slice(0, 60);
      saveActivity({ tool: "message", subject, verdict: result.verdict, verdictLabel: VERDICT_STYLES[result.verdict].label, checkedAt: result.checkedAt });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The check failed.");
    } finally {
      setLoading(false);
    }
  };
  return { loading, error, report, run, setError };
}

export function MessageCheck() {
  const message = useCheck();
  const email = useCheck();
  const number = useCheck();
  const [text, setText] = useState("");
  const [emailText, setEmailText] = useState("");
  const [value, setValue] = useState("");
  const [ocr, setOcr] = useState<number | null>(null);

  const onImage = async (file: File | undefined) => {
    if (!file?.type.startsWith("image/")) return;
    message.setError(null);
    setOcr(0);
    try {
      const [read, qr] = await Promise.all([readImageText(file, setOcr), readQrCode(file).catch(() => null)]);
      const combined = [read.trim(), qr?.url, qr?.upi ? `upi://pay?pa=${qr.upi.payee}` : null].filter(Boolean).join("\n");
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
        <TabsTrigger value="message">Message</TabsTrigger>
        <TabsTrigger value="email">Email</TabsTrigger>
        <TabsTrigger value="number">Number or UPI ID</TabsTrigger>
      </TabsList>

      <TabsContent value="message" className="mt-6 space-y-8">
        <form onSubmit={submit(() => void message.run("message", text))} className="space-y-3 print:hidden">
          <Label htmlFor="msg">SMS, WhatsApp or any message</Label>
          <Textarea id="msg" rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the message here. Links, phone numbers and UPI IDs in it are checked too." required />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={message.loading || ocr !== null}>
              {message.loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Check message
            </Button>
            <Label htmlFor="msg-image" className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-input px-3 py-2 text-sm font-medium hover:bg-muted">
              <ImageIcon className="h-4 w-4" /> {ocr !== null ? `Reading… ${Math.round(ocr * 100)}%` : "Use a screenshot"}
            </Label>
            <input id="msg-image" type="file" accept="image/*" className="sr-only" onChange={(e) => void onImage(e.target.files?.[0])} />
          </div>
          <p className="text-xs text-muted-foreground">Screenshots are read on your device. The message isn't stored.</p>
        </form>
        {message.error && <p className="text-sm text-destructive" role="alert">{message.error}</p>}
        {message.report && <MessageReportView report={message.report} />}
      </TabsContent>

      <TabsContent value="email" className="mt-6 space-y-8">
        <form onSubmit={submit(() => void email.run("email", emailText))} className="space-y-3 print:hidden">
          <Label htmlFor="email-raw">The email</Label>
          <Textarea id="email-raw" rows={9} value={emailText} onChange={(e) => setEmailText(e.target.value)} placeholder="Paste the email. For the sender checks, paste the full original: in Gmail open the email, ⋮ menu → Show original → Copy to clipboard." required />
          <Button type="submit" disabled={email.loading}>
            {email.loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Check email
          </Button>
        </form>
        {email.error && <p className="text-sm text-destructive" role="alert">{email.error}</p>}
        {email.report && <MessageReportView report={email.report} />}
      </TabsContent>

      <TabsContent value="number" className="mt-6 space-y-8">
        <form onSubmit={submit(() => void number.run("identifier", value))} className="space-y-3 print:hidden">
          <Label htmlFor="identifier">Phone number or UPI ID</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input id="identifier" value={value} onChange={(e) => setValue(e.target.value)} placeholder="+91 98765 43210 or name@okaxis" autoComplete="off" required />
            <Button type="submit" disabled={number.loading} className="sm:w-32">
              {number.loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Phone className="mr-2 h-4 w-4" /> Check</>}
            </Button>
          </div>
        </form>
        {number.error && <p className="text-sm text-destructive" role="alert">{number.error}</p>}
        {number.report && <MessageReportView report={number.report} />}
        <ReportNumberForm defaultValue={value} />
      </TabsContent>
    </Tabs>
  );
}
