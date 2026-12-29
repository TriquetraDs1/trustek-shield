import { FormEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { loadHistory, saveActivity, saveToHistory, scanUrl, type HistoryEntry, type ScanReport } from "@/lib/scan/client";
import { looksLikeNews } from "@/lib/scan/news-hint";
import { SectionTitle } from "@/components/report/SectionTitle";
import { Working } from "@/components/ui/working";
import { fullLabel, TONE_TEXT, VERDICT_STYLES } from "@/lib/report/verdict";
import { ScanReportView } from "./ScanReportView";
import { ScreenshotCheck } from "./ScreenshotCheck";
import { useReportText } from "@/lib/report/use-report-text";

export function WebsiteCheck({ initialUrl = "" }: { initialUrl?: string } = {}) {
  const tr = useReportText();
  const [url, setUrl] = useState(initialUrl);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ScanReport | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>(loadHistory);

  const run = async (target: string) => {
    setUrl(target);
    setLoading(true);
    setError(null);
    setReport(null);
    try {
      const result = await scanUrl(target);
      setReport(result);
      saveToHistory(result);
      saveActivity({ tool: "website", subject: result.url, verdict: result.verdict, verdictLabel: fullLabel(VERDICT_STYLES[result.verdict]), checkedAt: result.checkedAt }, result);
      setHistory(loadHistory());
    } catch (e) {
      setError(e instanceof Error ? e.message : "The check failed.");
    } finally {
      setLoading(false);
    }
  };

  const started = useRef(false);
  useEffect(() => {
    if (initialUrl && !started.current) {
      started.current = true;
      void run(initialUrl);
    }
    // Run once for a link that came with the page address.
  }, [initialUrl]);

  const newsHint = report ? looksLikeNews(report.finalUrl ?? report.url) : url ? looksLikeNews(url) : false;

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (url.trim()) void run(url.trim());
  };

  return (
    <Tabs defaultValue="link">
      <TabsList className="print:hidden">
        <TabsTrigger value="link">{tr("Check a link")}</TabsTrigger>
        <TabsTrigger value="screenshot">{tr("Check a screenshot")}</TabsTrigger>
      </TabsList>

      <TabsContent value="link" className="mt-6 space-y-8">
        <form onSubmit={onSubmit} className="space-y-2 print:hidden">
          <Label htmlFor="scan-url">{tr("Website address")}</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id="scan-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={tr("example.com or a full link")}
              autoComplete="off"
              spellCheck={false}
              inputMode="url"
              required
            />
            <Button type="submit" disabled={loading} className="sm:w-32">
              {loading ? tr("Checking…") : tr("Check")}
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">{tr("Checking doesn't open the site on your device.")}</p>
        </form>

        {loading && <Working>{tr("Looking at the address, its registration and the scam lists, and reading the pages of the site. This can take 20 seconds…")}</Working>}
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {tr(error)}
          </p>
        )}
        {newsHint && !loading && (
          <div className="border-l-4 border-marigold pl-4 print:hidden">
            <p>
              {tr("This looks like a news article. Website check tells you if the site is safe to open; to see whether the story itself holds up,")}{" "}
              <Link className="font-semibold text-primary underline" to={`/tools/fake-news?url=${encodeURIComponent(report?.url ?? url)}`}>
                {tr("check it with News check")}
              </Link>
              .
            </p>
          </div>
        )}
        {report && <ScanReportView report={report} />}

        {!loading && history.length > 0 && (
          <div className="print:hidden">
            <SectionTitle>{tr("Recent checks on this device")}</SectionTitle>
            <ul className="divide-y divide-border">
              {history.map((entry) => (
                <li key={entry.url} className="flex items-center justify-between gap-4 py-2 text-sm">
                  <button type="button" className="truncate text-left font-mono hover:underline" onClick={() => void run(entry.url)}>
                    {entry.url}
                  </button>
                  <span className={`shrink-0 ${TONE_TEXT[VERDICT_STYLES[entry.verdict].tone]}`}>{tr(VERDICT_STYLES[entry.verdict].label)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </TabsContent>

      <TabsContent value="screenshot" className="mt-6">
        <ScreenshotCheck />
      </TabsContent>
    </Tabs>
  );
}
