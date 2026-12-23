import { FormEvent, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { BadgeCheck, CheckCircle2, ExternalLink, FileQuestion, Laugh, Loader2, Newspaper, Printer, ShieldAlert, AlertTriangle, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { checkNews, saveActivity, type NewsReport } from "@/lib/scan/client";
import { EvidenceHeading, ReportBrief } from "@/components/report/ReportBrief";
import { newsBrief } from "@/lib/report/brief";
import { ShareBar } from "@/components/report/ReportExtras";
import { readImageText } from "@/lib/scan/ocr";
import { imageFingerprint } from "@/lib/scan/imagehash";
import type { NewsVerdict } from "../../../supabase/functions/_shared/news/types.ts";
import type { Rating } from "../../../supabase/functions/_shared/news/factcheck.ts";
import { ReportFeedback } from "./ReportFeedback";
import { SignalRow } from "./ScanReportView";

const NEWS_VERDICTS: Record<NewsVerdict, { label: string; className: string; bar: string; icon: typeof ShieldAlert }> = {
  rated_false: { label: "Rated false by fact-checkers", className: "border-destructive/50 bg-destructive/10 text-destructive dark:text-red-400", bar: "bg-destructive", icon: XCircle },
  rated_misleading: { label: "Misleading", className: "border-highlight/50 bg-highlight/10 text-highlight", bar: "bg-highlight", icon: AlertTriangle },
  rated_true: { label: "Confirmed by fact-checkers", className: "border-emerald-600/40 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400", bar: "bg-emerald-600", icon: BadgeCheck },
  satire: { label: "Satire", className: "border-primary/40 bg-primary/10 text-primary", bar: "bg-primary", icon: Laugh },
  widely_reported: { label: "Widely reported", className: "border-emerald-600/40 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400", bar: "bg-emerald-600", icon: CheckCircle2 },
  unverified: { label: "Unverified", className: "border-highlight/50 bg-highlight/10 text-highlight", bar: "bg-highlight", icon: AlertTriangle },
  cant_tell: { label: "Can't tell", className: "border-border bg-muted text-muted-foreground", bar: "bg-muted-foreground", icon: FileQuestion },
};

const RATING_STYLE: Record<Rating, string> = {
  false: "bg-destructive/15 text-destructive dark:text-red-400",
  misleading: "bg-highlight/15 text-highlight",
  mixed: "bg-highlight/15 text-highlight",
  true: "bg-emerald-600/15 text-emerald-700 dark:text-emerald-400",
  satire: "bg-primary/15 text-primary",
  unrated: "bg-muted text-muted-foreground",
};

const SectionTitle = ({ children }: { children: React.ReactNode }) => (
  <h3 className="border-b border-border pb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{children}</h3>
);

export function NewsReportView({ report, shared = false }: { report: NewsReport; shared?: boolean }) {
  const style = NEWS_VERDICTS[report.verdict];
  const factSignals = report.signals.filter((s) => s.category === "reputation");
  const writing = report.signals.filter((s) => s.category !== "reputation");
  return (
    <section aria-label="News report" className="space-y-6">
      <ReportBrief brief={newsBrief(report)} style={style}>
        {report.explanation && (
          <div className="mt-3 rounded-md bg-muted/50 p-3 text-sm">
            <p className="mb-1 font-medium">In plain words</p>
            <p>{report.explanation}</p>
            <p className="mt-1 text-xs text-muted-foreground">Written by AI from the evidence below. It can make mistakes.</p>
          </div>
        )}
      </ReportBrief>

      <EvidenceHeading />
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[8rem_1fr]">
        <dt className="text-muted-foreground">Headline</dt>
        <dd className="font-medium">{report.title || "—"}</dd>
        {report.url && (
          <>
            <dt className="text-muted-foreground">Article</dt>
            <dd className="break-all font-mono text-xs">{report.url}</dd>
          </>
        )}
        {report.outlet.domain && (
          <>
            <dt className="text-muted-foreground">Published by</dt>
            <dd>
              {report.outlet.name ?? report.outlet.domain}
              {report.outlet.established && <span className="ml-2 rounded bg-emerald-600/15 px-1.5 py-0.5 text-xs text-emerald-700 dark:text-emerald-400">Established outlet</span>}
            </dd>
          </>
        )}
        <dt className="text-muted-foreground">Claims searched</dt>
        <dd>
          <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
            {report.claims.map((c) => (
              <li key={c}>{c.length > 200 ? `${c.slice(0, 200)}…` : c}</li>
            ))}
          </ul>
        </dd>
      </dl>

      <div>
        <SectionTitle>Fact-checks</SectionTitle>
        {report.factChecks.length === 0 ? (
          <p className="py-3 text-sm text-muted-foreground">No published fact-checks found for these claims.</p>
        ) : (
          <ul className="divide-y divide-border">
            {report.factChecks.map((f) => (
              <li key={f.url} className="py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn("rounded px-1.5 py-0.5 text-xs font-medium", RATING_STYLE[f.rating])}>{f.ratingText || "Rated"}</span>
                  <a href={f.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 font-medium hover:underline">
                    {f.publisher} <ExternalLink className="h-3 w-3" />
                  </a>
                  {f.reviewDate && <span className="text-xs text-muted-foreground">{f.reviewDate.slice(0, 10)}</span>}
                  {f.relevance < 0.5 && <span className="text-xs text-muted-foreground">(related topic, may not be the same claim)</span>}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{f.claim}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {report.coverage && (
        <div>
          <SectionTitle>Other coverage ({report.coverage.since ? `since ${report.coverage.since.slice(0, 10)}` : "last three months"})</SectionTitle>
          {report.coverage.articles.length === 0 ? (
            <p className="py-3 text-sm text-muted-foreground">No matching stories found on other sites.</p>
          ) : (
            <ul className="divide-y divide-border">
              {report.coverage.articles.map((a) => (
                <li key={a.url} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
                  <a href={a.url} target="_blank" rel="noreferrer noopener" className="min-w-0 flex-1 truncate hover:underline">
                    {a.title}
                  </a>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {a.established ? <span className="text-emerald-700 dark:text-emerald-400">{a.established}</span> : a.domain}
                    {a.seen ? ` · ${a.seen.slice(0, 10)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div>
        <SectionTitle>Source and evidence</SectionTitle>
        <ul className="divide-y divide-border">
          {factSignals.map((s) => (
            <SignalRow key={s.id} signal={s} />
          ))}
        </ul>
      </div>

      {writing.length > 0 && (
        <div>
          <SectionTitle>How it's written</SectionTitle>
          <ul className="divide-y divide-border">
            {writing.map((s) => (
              <SignalRow key={s.id} signal={s} />
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">
        News check shows evidence; it doesn't decide what's true. A story can be real even if nobody else has reported it yet, and an established outlet can still make mistakes.
        Fact-check archive includes the <a className="underline" href="https://datacommons.org/factcheck/" target="_blank" rel="noreferrer">Data Commons ClaimReview feed</a> (CC BY). Checker version {report.version}.
      </div>

      {!shared && (
        <>
          <ShareBar tool="news" report={report} verdictLabel={style.label} subject={report.title || report.url || "a news story"} headline={report.headline} />
          <ReportFeedback tool="news" subject={report.url ?? report.title} verdict={report.verdict} version={report.version} signals={report.signals} />
        </>
      )}

      <div className="print:hidden">
        <Button variant="outline" onClick={() => window.print()}>
          <Printer className="mr-2 h-4 w-4" /> Print or save as PDF
        </Button>
      </div>
    </section>
  );
}

export function NewsCheck() {
  const [params] = useSearchParams();
  const [url, setUrl] = useState(params.get("url") ?? "");
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<NewsReport | null>(null);

  const run = async (input: { url?: string; text?: string; imageHash?: string }) => {
    setLoading(true);
    setError(null);
    setReport(null);
    try {
      const result = await checkNews(input);
      setReport(result);
      saveActivity({ tool: "news", subject: result.title || result.url || "pasted text", verdict: result.verdict, verdictLabel: NEWS_VERDICTS[result.verdict].label, checkedAt: new Date().toISOString() });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The check failed.");
    } finally {
      setLoading(false);
    }
  };

  const started = useRef(false);
  useEffect(() => {
    const fromLink = params.get("url");
    if (fromLink && !started.current) {
      started.current = true;
      void run({ url: fromLink });
    }
    // Run once for a link handed over from Website check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onImage = async (file: File | undefined) => {
    if (!file?.type.startsWith("image/")) return;
    setError(null);
    setOcrProgress(0);
    try {
      // The picture's fingerprint is checked against debunked images; the text is checked like pasted text.
      const [extracted, imageHash] = await Promise.all([
        readImageText(file, setOcrProgress).then((t) => t.trim()),
        imageFingerprint(file).catch(() => undefined),
      ]);
      setText(extracted);
      if (extracted.length >= 20 || imageHash) await run({ text: extracted.length >= 20 ? extracted : undefined, imageHash });
      else setError("Couldn't find text in that image. Paste the text instead.");
    } catch {
      setError("Couldn't read the image. Paste the text instead.");
    } finally {
      setOcrProgress(null);
    }
  };

  return (
    <div className="space-y-8">
      <Tabs defaultValue="link" className="print:hidden">
        <TabsList>
          <TabsTrigger value="link">Article link</TabsTrigger>
          <TabsTrigger value="text">Paste text</TabsTrigger>
          <TabsTrigger value="image">Screenshot</TabsTrigger>
        </TabsList>
        <TabsContent value="link" className="mt-6">
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (url.trim()) void run({ url: url.trim() });
            }}
            className="space-y-2"
          >
            <Label htmlFor="news-url">Article link</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input id="news-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" inputMode="url" spellCheck={false} required />
              <Button type="submit" disabled={loading} className="sm:w-32">
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Check"}
              </Button>
            </div>
          </form>
        </TabsContent>
        <TabsContent value="text" className="mt-6 space-y-2">
          <Label htmlFor="news-text">The story, post or forwarded message</Label>
          <Textarea id="news-text" rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the text here" />
          <Button onClick={() => void run({ text })} disabled={loading || text.trim().length < 20}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Newspaper className="mr-2 h-4 w-4" />} Check
          </Button>
        </TabsContent>
        <TabsContent value="image" className="mt-6 space-y-2">
          <Label htmlFor="news-image">Screenshot of a post, article or forward</Label>
          <Input id="news-image" type="file" accept="image/*" onChange={(e) => void onImage(e.target.files?.[0])} />
          <p className="text-xs text-muted-foreground">
            The text (English or Hindi) is read on your device and checked like pasted text. The picture itself is never uploaded: only a
            short fingerprint is sent, to compare against images fact-checkers have debunked.
          </p>
          {ocrProgress !== null && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <Loader2 className="h-4 w-4 animate-spin" /> Reading the screenshot… {Math.round(ocrProgress * 100)}%
            </p>
          )}
        </TabsContent>
      </Tabs>

      {loading && (
        <ul className="space-y-2 text-sm text-muted-foreground" role="status">
          {["Reading the article", "Searching published fact-checks", "Looking for the story on other news sites", "Checking the publisher"].map((step) => (
            <li key={step} className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" /> {step}…
            </li>
          ))}
        </ul>
      )}
      {error && <p className="text-sm text-destructive dark:text-red-400" role="alert">{error}</p>}
      {report && <NewsReportView report={report} />}
    </div>
  );
}
