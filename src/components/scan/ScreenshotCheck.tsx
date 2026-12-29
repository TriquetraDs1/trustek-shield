import { ChangeEvent, ClipboardEvent, DragEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { checkMessage, saveActivity, type MessageReport } from "@/lib/scan/client";
import { readQrCode, type QrFinding } from "@/lib/scan/qr";
import { readImageText, type ImageLanguage } from "@/lib/scan/ocr";
import { fullLabel, VERDICT_STYLES } from "@/lib/report/verdict";
import { SectionTitle } from "@/components/report/SectionTitle";
import { Working } from "@/components/ui/working";
import { ImageLanguagePicker } from "./ImageLanguagePicker";
import { MessageReportView } from "./MessageCheck";
import { ReportFeedback } from "./ReportFeedback";
import { useReportText } from "@/lib/report/use-report-text";

/** Reads a screenshot on the device, then gives its text the same check as a pasted message. */
export function ScreenshotCheck() {
  const tr = useReportText();
  const [image, setImage] = useState<string | null>(null);
  const [language, setLanguage] = useState<ImageLanguage>("eng+hin");
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [text, setText] = useState("");
  const [qr, setQr] = useState<QrFinding | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ report: MessageReport; text: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const file = useRef<File | null>(null);

  useEffect(() => () => void (image && URL.revokeObjectURL(image)), [image]);

  const check = async (content: string) => {
    setChecking(true);
    setError(null);
    setResult(null);
    try {
      const report = await checkMessage("message", content);
      setResult({ report, text: content });
      saveActivity({ tool: "message", subject: content.replace(/\s+/g, " ").slice(0, 60), verdict: report.verdict, verdictLabel: fullLabel(VERDICT_STYLES[report.verdict]), checkedAt: report.checkedAt }, report);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The check failed.");
    } finally {
      setChecking(false);
    }
  };

  const read = async (picture: File, inLanguage: ImageLanguage) => {
    setError(null);
    setText("");
    setResult(null);
    setQr(null);
    setReading(true);
    setProgress(0);
    try {
      const code = await readQrCode(picture).catch(() => null);
      setQr(code);
      const words = (await readImageText(picture, setProgress, inLanguage)).trim();
      // What the QR code holds comes first, so it is never one link too many to be checked.
      const content = [code?.raw, words].filter(Boolean).join("\n");
      setText(content);
      if (content.length >= 3) await check(content);
      else setError("Couldn't find any text in that image. Try a sharper screenshot, or type the text below.");
    } catch {
      setError("Couldn't read the image. You can paste the message text below instead.");
    } finally {
      setReading(false);
    }
  };

  const handleFile = (picked: File | undefined | null) => {
    if (!picked) return;
    if (!picked.type.startsWith("image/")) {
      setError("That file isn't an image. Use a PNG or JPG screenshot.");
      return;
    }
    if (picked.size > 15 * 1024 * 1024) {
      setError("That image is over 15 MB. Crop it or take a smaller screenshot.");
      return;
    }
    file.current = picked;
    setImage(URL.createObjectURL(picked));
    void read(picked, language);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    handleFile(e.dataTransfer.files[0]);
  };
  const onPaste = (e: ClipboardEvent) => {
    const pasted = [...e.clipboardData.items].find((item) => item.type.startsWith("image/"))?.getAsFile();
    if (pasted) {
      e.preventDefault();
      handleFile(pasted);
    }
  };
  const onLanguage = (next: ImageLanguage) => {
    setLanguage(next);
    if (file.current) void read(file.current, next);
  };

  return (
    <div className="space-y-6" onPaste={onPaste}>
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
        className="flex flex-col items-start gap-3 rounded border border-dashed border-input p-5 sm:p-6 print:hidden"
      >
        {image && <img src={image} alt="Your screenshot" className="max-h-72 border border-border object-contain" />}
        <p>{tr("Drop a screenshot of a message, email or web page here, or paste it with Ctrl+V.")}</p>
        <ImageLanguagePicker id="screenshot-language" value={language} onChange={onLanguage} disabled={reading || checking} />
        <Button type="button" variant="outline" onClick={() => inputRef.current?.click()} disabled={reading || checking}>
          {tr("Choose an image")}
        </Button>
        <input ref={inputRef} type="file" accept="image/*" className="sr-only" aria-label={tr("Screenshot")} onChange={(e: ChangeEvent<HTMLInputElement>) => handleFile(e.target.files?.[0])} />
        <p className="text-sm text-muted-foreground">{tr("The picture is read on your device and never uploaded. The text in it is sent for checking and isn't stored.")}</p>
      </div>

      {reading && !checking && <Working>{tr(`Reading the text in your screenshot… ${Math.round(progress * 100)}%`)}</Working>}

      <div className="space-y-2 print:hidden">
        <Label htmlFor="screenshot-text">{image ? tr("Text found (fix any mistakes, then check again)") : tr("No screenshot? Paste the message text instead")}</Label>
        <Textarea id="screenshot-text" rows={6} value={text} onChange={(e) => setText(e.target.value)} className="font-mono text-sm" />
        <Button type="button" variant="outline" size="sm" onClick={() => void check(text)} disabled={text.trim().length < 3 || reading || checking}>
          {tr("Check this text")}
        </Button>
      </div>

      {checking && <Working>{tr("Reading it and checking every link and number inside…")}</Working>}
      {error && <p className="text-sm text-destructive" role="alert">{tr(error)}</p>}

      {result && (
        <div className="space-y-6">
          {qr && (
            <div>
              <SectionTitle>{tr("QR code")}</SectionTitle>
              <div className="py-3">
                {qr.upi ? (
                  <>
                    <p className="font-semibold">{tr("This QR code is a UPI payment request")}</p>
                    <p className="text-sm text-muted-foreground">
                      {tr(`Scanning it pays ${qr.upi.name ? `${qr.upi.name} (${qr.upi.payee})` : qr.upi.payee}${qr.upi.amount ? ` ₹${qr.upi.amount}` : ""}.`)}{" "}
                      {tr("UPI QR codes and PINs are only ever used to send money, never to receive it.")}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold">{qr.url ? tr("QR code opens a link") : tr("QR code found")}</p>
                    <p className="break-all font-mono text-sm text-muted-foreground">{qr.raw.slice(0, 300)}</p>
                  </>
                )}
              </div>
            </div>
          )}
          <MessageReportView report={result.report} message={result.text} />
          <ReportFeedback tool="screenshot" subject={result.text.slice(0, 500)} verdict={result.report.verdict} />
        </div>
      )}
    </div>
  );
}
