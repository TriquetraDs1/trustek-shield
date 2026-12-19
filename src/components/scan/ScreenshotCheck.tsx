import { ChangeEvent, ClipboardEvent, DragEvent, useEffect, useRef, useState } from "react";
import { ImageUp, IndianRupee, Loader2, QrCode, ScanText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { scanUrl, type ScanReport } from "@/lib/scan/client";
import { readQrCode, type QrFinding } from "@/lib/scan/qr";
import { analyzeText, extractLinks } from "../../../supabase/functions/_shared/scan/text.ts";
import type { Verdict } from "../../../supabase/functions/_shared/scan/types.ts";
import { ScanReportView, VerdictBanner } from "./ScanReportView";
import { ReportFeedback } from "./ReportFeedback";

type LinkState = { url: string; status: "pending" | "done" | "error"; report?: ScanReport; error?: string };

/** Read the text in an image in the browser. Nothing is uploaded for this step. */
async function readImageText(file: Blob, onProgress: (p: number) => void): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress(m.progress);
    },
  });
  try {
    const { data } = await worker.recognize(file);
    return data.text;
  } finally {
    await worker.terminate();
  }
}

export function combineVerdict(textWeight: number, links: LinkState[]): { verdict: Verdict; riskScore: number; headline: string } {
  const reports = links.filter((l) => l.report).map((l) => l.report!);
  const worstLink = reports.reduce((max, r) => Math.max(max, r.riskScore), 0);
  const riskScore = Math.min(100, Math.max(worstLink, Math.round(textWeight * 1.2)));
  if (reports.some((r) => r.verdict === "dangerous") || riskScore >= 75) {
    return { verdict: "dangerous", riskScore: Math.max(riskScore, 75), headline: "This looks like a scam. Don't reply, pay, or open the links." };
  }
  if (reports.some((r) => r.verdict === "suspicious") || riskScore >= 35) {
    return { verdict: "suspicious", riskScore: Math.max(riskScore, 35), headline: "Several warning signs. Verify with the company directly before doing anything." };
  }
  return { verdict: "no_red_flags", riskScore, headline: links.length ? "No red flags in the text or links." : "No red flags in the text. No links were found to check." };
}

export function ScreenshotCheck() {
  const [image, setImage] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [text, setText] = useState("");
  const [links, setLinks] = useState<LinkState[]>([]);
  const [analyzed, setAnalyzed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openReport, setOpenReport] = useState<string | null>(null);
  const [qr, setQr] = useState<QrFinding | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => void (image && URL.revokeObjectURL(image)), [image]);

  const analyze = async (content: string, qrUrl: string | null = qr?.url ?? null) => {
    setAnalyzed(true);
    const found = [...new Set([...(qrUrl ? [qrUrl] : []), ...extractLinks(content)])];
    const initial = found.map((url) => ({ url, status: "pending" as const }));
    setLinks(initial);
    await Promise.all(
      found.map(async (url) => {
        try {
          const report = await scanUrl(url);
          setLinks((current) => current.map((l) => (l.url === url ? { url, status: "done", report } : l)));
        } catch (e) {
          setLinks((current) => current.map((l) => (l.url === url ? { url, status: "error", error: e instanceof Error ? e.message : "Failed" } : l)));
        }
      }),
    );
  };

  const handleFile = async (file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("That file isn't an image. Use a PNG or JPG screenshot.");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError("That image is over 15 MB. Crop it or take a smaller screenshot.");
      return;
    }
    setError(null);
    setImage(URL.createObjectURL(file));
    setText("");
    setLinks([]);
    setAnalyzed(false);
    setQr(null);
    setReading(true);
    setProgress(0);
    try {
      const code = await readQrCode(file).catch(() => null);
      setQr(code);
      const extracted = (await readImageText(file, setProgress)).trim();
      setText(extracted);
      if (extracted || code) await analyze(extracted, code?.url ?? null);
      else setError("Couldn't find any text in that image. Try a sharper screenshot, or paste the text below.");
    } catch {
      setError("Couldn't read the image. You can paste the message text below instead.");
    } finally {
      setReading(false);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    void handleFile(e.dataTransfer.files[0]);
  };
  const onPaste = (e: ClipboardEvent) => {
    const file = [...e.clipboardData.items].find((item) => item.type.startsWith("image/"))?.getAsFile();
    if (file) {
      e.preventDefault();
      void handleFile(file);
    }
  };

  const findings = analyzed ? analyzeText(text) : [];
  // A UPI payment QR sent alongside "you will receive money" is a classic refund/prize scam.
  const upiScam = Boolean(qr?.upi && /(receive|refund|cashback|prize|won|reward|credit)/i.test(text));
  const textWeight = findings.reduce((sum, f) => sum + f.weight, 0) + (upiScam ? 60 : qr?.upi ? 10 : 0);
  const done = analyzed && links.every((l) => l.status !== "pending");
  const summary = done ? combineVerdict(textWeight, links) : null;

  return (
    <div className="space-y-6" onPaste={onPaste}>
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
        className="flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed border-border p-8 text-center"
      >
        {image ? (
          <img src={image} alt="Your screenshot" className="max-h-72 rounded-md border border-border object-contain" />
        ) : (
          <ImageUp className="h-8 w-8 text-muted-foreground" />
        )}
        <p className="text-sm text-muted-foreground">
          Drop a screenshot of a message, email or web page here, paste it with Ctrl+V, or
        </p>
        <Button type="button" variant="outline" onClick={() => inputRef.current?.click()} disabled={reading}>
          Choose an image
        </Button>
        <input ref={inputRef} type="file" accept="image/*" className="sr-only" onChange={(e: ChangeEvent<HTMLInputElement>) => void handleFile(e.target.files?.[0])} />
        <p className="text-xs text-muted-foreground">The text is read on your device. Only the links found are sent for checking.</p>
      </div>

      {reading && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="h-4 w-4 animate-spin" /> Reading the text in your screenshot… {Math.round(progress * 100)}%
        </p>
      )}
      {error && <p className="text-sm text-destructive dark:text-red-400" role="alert">{error}</p>}

      {(image || text) && !reading && (
        <div className="space-y-2">
          <Label htmlFor="screenshot-text">Text found (fix any mistakes, then check again)</Label>
          <Textarea id="screenshot-text" rows={6} value={text} onChange={(e) => setText(e.target.value)} className="font-mono text-xs" />
          <Button type="button" variant="outline" size="sm" onClick={() => void analyze(text)} disabled={!text.trim()}>
            <ScanText className="mr-2 h-4 w-4" /> Check this text
          </Button>
        </div>
      )}
      {!image && !text && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">No screenshot? Paste the message text instead</summary>
          <Textarea className="mt-2" rows={5} placeholder="Paste the message here" onBlur={(e) => setText(e.target.value)} />
          <Button className="mt-2" type="button" variant="outline" size="sm" onClick={() => void analyze(text)}>
            Check this text
          </Button>
        </details>
      )}

      {analyzed && (
        <section aria-label="Screenshot report" className="space-y-6">
          {summary ? (
            <>
              <VerdictBanner {...summary} />
              <ReportFeedback tool="screenshot" subject={text.slice(0, 500)} verdict={summary.verdict} />
            </>
          ) : (
            <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <Loader2 className="h-4 w-4 animate-spin" /> Checking {links.length} link{links.length === 1 ? "" : "s"}…
            </p>
          )}

          {qr && (
            <div>
              <h3 className="border-b border-border pb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">QR code</h3>
              {qr.upi ? (
                <div className="flex gap-3 py-3">
                  <IndianRupee className={cn("mt-0.5 h-5 w-5 shrink-0", upiScam ? "text-destructive dark:text-red-400" : "text-highlight")} />
                  <div>
                    <p className="font-medium">
                      {upiScam ? "Payment QR code sent as a way to receive money: this is a scam" : "This QR code is a UPI payment request"}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Scanning it pays {qr.upi.name ? `${qr.upi.name} (${qr.upi.payee})` : qr.upi.payee}
                      {qr.upi.amount ? ` ₹${qr.upi.amount}` : ""}. UPI QR codes and PINs are only ever used to send money, never to receive it.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex gap-3 py-3">
                  <QrCode className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <div>
                    <p className="font-medium">{qr.url ? "QR code opens a link" : "QR code found"}</p>
                    <p className="break-all font-mono text-sm text-muted-foreground">{qr.raw.slice(0, 300)}</p>
                    {qr.url && <p className="text-sm text-muted-foreground">The link is checked below.</p>}
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <h3 className="border-b border-border pb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Wording</h3>
            {findings.length ? (
              <ul className="divide-y divide-border">
                {findings.map((f) => (
                  <li key={f.id} className="py-3">
                    <p className="font-medium">{f.label}</p>
                    <p className="text-sm text-muted-foreground">Found: {f.matches.map((m) => `"${m}"`).join(", ")}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-3 text-sm text-muted-foreground">No common scam phrases found.</p>
            )}
          </div>

          <div>
            <h3 className="border-b border-border pb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Links</h3>
            {links.length === 0 && <p className="py-3 text-sm text-muted-foreground">No web addresses found in the text.</p>}
            <ul className="divide-y divide-border">
              {links.map((link) => (
                <li key={link.url} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="break-all font-mono text-sm">{link.url}</span>
                    {link.status === "pending" && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
                    {link.status === "error" && <span className="text-sm text-muted-foreground">{link.error}</span>}
                    {link.report && (
                      <Button variant="ghost" size="sm" onClick={() => setOpenReport(openReport === link.url ? null : link.url)}>
                        {openReport === link.url ? "Hide report" : "Full report"}
                      </Button>
                    )}
                  </div>
                  {link.report && (
                    <div className={cn("mt-2", openReport === link.url && "space-y-4")}>
                      {openReport === link.url ? (
                        <ScanReportView report={link.report} />
                      ) : (
                        <VerdictBanner compact verdict={link.report.verdict} riskScore={link.report.riskScore} headline={link.report.headline} />
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </div>
  );
}
