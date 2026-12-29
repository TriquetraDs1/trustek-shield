import { FormEvent, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { checkNews, saveActivity, type NewsReport } from "@/lib/scan/client";
import { EvidenceHeading, ReportBrief } from "@/components/report/ReportBrief";
import { newsBrief } from "@/lib/report/brief";
import { ShareBar } from "@/components/report/ReportExtras";
import { readImageText } from "@/lib/scan/ocr";
import { imageFingerprint } from "@/lib/scan/imagehash";
import type { NewsVerdict } from "../../../supabase/functions/_shared/news/types.ts";
import type { Rating } from "../../../supabase/functions/_shared/news/factcheck.ts";
import { ReportFeedback } from "./ReportFeedback";
import { SectionTitle } from "@/components/report/SectionTitle";
import { Working } from "@/components/ui/working";
import { TONE_TEXT, type Tone, type VerdictStyle } from "@/lib/report/verdict";
import { SignalRow } from "./ScanReportView";
import { useReportText } from "@/lib/report/use-report-text";

const NEWS_VERDICTS: Record<NewsVerdict, VerdictStyle> = {
  rated_false: { label: "Rated false by fact-checkers", tone: "danger" },
  rated_misleading: { label: "Misleading", tone: "warn" },
  rated_true: { label: "Confirmed by fact-checkers", tone: "good" },
  satire: { label: "Satire", tone: "clear" },
  widely_reported: { label: "Widely reported", caveat: "Other outlets have the story too. That doesn't prove every detail.", tone: "clear" },
  known_outlet: { label: "From a known outlet", caveat: "An established outlet published it. Even they make mistakes.", tone: "clear" },
  unverified: { label: "Unverified", tone: "warn" },
  cant_tell: { label: "Can't tell", tone: "unknown" },
};

const RATING_TONE: Record<Rating, Tone> = { false: "danger", misleading: "warn", mixed: "warn", true: "good", satire: "clear", unrated: "unknown" };

export function NewsReportView({ report, shared = false }: { report: NewsReport; shared?: boolean }) {
  const tr = useReportText();
  const style = NEWS_VERDICTS[report.verdict];
  const factSignals = report.signals.filter((s) => s.category === "reputation");
  const writing = report.signals.filter((s) => s.category !== "reputation");
  return (
    <section aria-label="News report" className="space-y-6">
      <ReportBrief brief={newsBrief(report)} style={style}>
        {report.explanation && (
          <div className="mt-3 border-l-4 border-border pl-4">
            <p className="mb-1 font-semibold">{tr("In plain words")}</p>
            <p>{report.explanation}</p>
            <p className="mt-1 text-sm text-muted-foreground">{tr("Written by AI from the evidence below. It can make mistakes.")}</p>
          </div>
        )}
      </ReportBrief>

      <EvidenceHeading />
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[8rem_1fr]">
        <dt className="text-muted-foreground">{tr("Headline")}</dt>
        <dd className="font-semibold">{report.title || "—"}</dd>
        {report.url && (
          <>
            <dt className="text-muted-foreground">{tr("Article")}</dt>
            <dd className="break-all font-mono text-sm">{report.url}</dd>
          </>
        )}
        {report.outlet.domain && (
          <>
            <dt className="text-muted-foreground">{tr("Published by")}</dt>
            <dd>
              {report.outlet.established ? tr(`${report.outlet.name ?? report.outlet.domain} (established outlet)`) : report.outlet.name ?? report.outlet.domain}
            </dd>
          </>
        )}
        <dt className="text-muted-foreground">{tr("Claims searched")}</dt>
        <dd>
          <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
            {report.claims.map((c) => (
              <li key={c}>{c.length > 200 ? `${c.slice(0, 200)}…` : c}</li>
            ))}
          </ul>
        </dd>
      </dl>

      <div>
        <SectionTitle>{tr("Fact-checks")}</SectionTitle>
        {report.factChecks.length === 0 ? (
          <p className="py-3 text-sm text-muted-foreground">{tr("No published fact-checks found for these claims.")}</p>
        ) : (
          <ul className="divide-y divide-border">
            {report.factChecks.map((f) => (
              <li key={f.url} className="py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={TONE_TEXT[RATING_TONE[f.rating]]}>{f.ratingText || tr("Rated")}</span>
                  <a href={f.url} target="_blank" rel="noreferrer noopener" className="font-semibold underline hover:no-underline">
                    {f.publisher}
                  </a>
                  {f.reviewDate && <span className="text-sm text-muted-foreground">{f.reviewDate.slice(0, 10)}</span>}
                  {f.relevance < 0.5 && <span className="text-sm text-muted-foreground">({tr(f.close ? "similar claim, compare it yourself" : "related topic, may not be the same claim")})</span>}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{f.claim}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {report.coverage && (
        <div>
          <SectionTitle>{tr(`Other coverage (${report.coverage.since ? `since ${report.coverage.since.slice(0, 10)}` : "last three months"})`)}</SectionTitle>
          {report.coverage.articles.length === 0 ? (
            <p className="py-3 text-sm text-muted-foreground">{tr("No matching stories found on other sites.")}</p>
          ) : (
            <ul className="divide-y divide-border">
              {report.coverage.articles.map((a) => (
                <li key={a.url} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
                  <a href={a.url} target="_blank" rel="noreferrer noopener" className="min-w-0 flex-1 truncate hover:underline">
                    {a.title}
                  </a>
                  <span className="shrink-0 text-sm text-muted-foreground">
                    {a.established ? <span className="text-ok">{a.established}</span> : a.domain}
                    {a.seen ? `, ${a.seen.slice(0, 10)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div>
        <SectionTitle>{tr("Source and evidence")}</SectionTitle>
        <ul className="divide-y divide-border">
          {factSignals.map((s) => (
            <SignalRow key={s.id} signal={s} />
          ))}
        </ul>
      </div>

      {writing.length > 0 && (
        <div>
          <SectionTitle>{tr("How it's written")}</SectionTitle>
          <ul className="divide-y divide-border">
            {writing.map((s) => (
              <SignalRow key={s.id} signal={s} />
            ))}
          </ul>
        </div>
      )}

      <div className="text-sm text-muted-foreground">
        {tr("News check shows evidence; it doesn't decide what's true. A story can be real even if nobody else has reported it yet, and an established outlet can still make mistakes.")}{" "}
        Fact-check archive includes the <a className="underline" href="https://datacommons.org/factcheck/" target="_blank" rel="noreferrer">Data Commons ClaimReview feed</a> (CC BY). {tr(`Checker version ${report.version}.`)}
      </div>

      {!shared && (
        <>
          <ShareBar tool="news" report={report} verdictLabel={style.label} subject={report.title || report.url || "a news story"} headline={report.headline} />
          <ReportFeedback tool="news" subject={report.url ?? report.title} verdict={report.verdict} version={report.version} signals={report.signals} />
        </>
      )}

      <div className="print:hidden">
        <Button variant="outline" onClick={() => window.print()}>
          {tr("Print or save as PDF")}
        </Button>
      </div>
    </section>
  );
}

export function NewsCheck() {
  const tr = useReportText();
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
      saveActivity({ tool: "news", subject: result.title || result.url || "pasted text", verdict: result.verdict, verdictLabel: NEWS_VERDICTS[result.verdict].label, checkedAt: new Date().toISOString() }, result);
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
          <TabsTrigger value="link">{tr("Article link")}</TabsTrigger>
          <TabsTrigger value="text">{tr("Paste text")}</TabsTrigger>
          <TabsTrigger value="image">{tr("Screenshot")}</TabsTrigger>
        </TabsList>
        <TabsContent value="link" className="mt-6">
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (url.trim()) void run({ url: url.trim() });
            }}
            className="space-y-2"
          >
            <Label htmlFor="news-url">{tr("Article link")}</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input id="news-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" inputMode="url" spellCheck={false} required />
              <Button type="submit" disabled={loading} className="sm:w-32">
                {loading ? tr("Checking…") : tr("Check")}
              </Button>
            </div>
          </form>
        </TabsContent>
        <TabsContent value="text" className="mt-6 space-y-2">
          <Label htmlFor="news-text">{tr("The story, post or forwarded message")}</Label>
          <Textarea id="news-text" rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder={tr("Paste the text here")} />
          <Button onClick={() => void run({ text })} disabled={loading || text.trim().length < 20}>
            {loading ? tr("Checking…") : tr("Check")}
          </Button>
        </TabsContent>
        <TabsContent value="image" className="mt-6 space-y-2">
          <Label htmlFor="news-image">{tr("Screenshot of a post, article or forward")}</Label>
          <Input id="news-image" type="file" accept="image/*" onChange={(e) => void onImage(e.target.files?.[0])} />
          <p className="text-sm text-muted-foreground">
            {tr("The text (English or Hindi) is read on your device and checked like pasted text. The picture itself is never uploaded: only a short fingerprint is sent, to compare against images fact-checkers have debunked.")}
          </p>
          {ocrProgress !== null && (
            <Working>{tr(`Reading the screenshot… ${Math.round(ocrProgress * 100)}%`)}</Working>
          )}
        </TabsContent>
      </Tabs>

      {loading && <Working>{tr("Reading the story, looking for fact-checks, and comparing it with other outlets' articles. This can take 20 seconds…")}</Working>}
      {error && <p className="text-sm text-destructive" role="alert">{tr(error)}</p>}
      {report && <NewsReportView report={report} />}
    </div>
  );
}
