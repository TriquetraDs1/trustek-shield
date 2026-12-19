import { FormEvent, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { loadHistory, saveToHistory, scanUrl, type HistoryEntry, type ScanReport } from "@/lib/scan/client";
import { ScanReportView, VERDICT_STYLES } from "./ScanReportView";
import { ScreenshotCheck } from "./ScreenshotCheck";

const STEPS = ["Checking threat lists", "Looking up the domain's registration", "Following redirects", "Reading the page"];

export function WebsiteCheck() {
  const [url, setUrl] = useState("");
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
      setHistory(loadHistory());
    } catch (e) {
      setError(e instanceof Error ? e.message : "The check failed.");
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (url.trim()) void run(url.trim());
  };

  return (
    <Tabs defaultValue="link">
      <TabsList className="print:hidden">
        <TabsTrigger value="link">Check a link</TabsTrigger>
        <TabsTrigger value="screenshot">Check a screenshot</TabsTrigger>
      </TabsList>

      <TabsContent value="link" className="mt-6 space-y-8">
        <form onSubmit={onSubmit} className="space-y-2 print:hidden">
          <Label htmlFor="scan-url">Website address</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id="scan-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="example.com or a full link"
              autoComplete="off"
              spellCheck={false}
              inputMode="url"
              required
            />
            <Button type="submit" disabled={loading} className="sm:w-32">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Check"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Checking doesn't open the site on your device.</p>
        </form>

        {loading && (
          <ul className="space-y-2 text-sm text-muted-foreground" role="status">
            {STEPS.map((step) => (
              <li key={step} className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" /> {step}…
              </li>
            ))}
          </ul>
        )}
        {error && (
          <p className="text-sm text-destructive dark:text-red-400" role="alert">
            {error}
          </p>
        )}
        {report && <ScanReportView report={report} />}

        {!loading && history.length > 0 && (
          <div className="print:hidden">
            <h3 className="border-b border-border pb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Recent checks on this device</h3>
            <ul className="divide-y divide-border">
              {history.map((entry) => (
                <li key={entry.url} className="flex items-center justify-between gap-4 py-2 text-sm">
                  <button type="button" className="truncate text-left font-mono hover:underline" onClick={() => void run(entry.url)}>
                    {entry.url}
                  </button>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {VERDICT_STYLES[entry.verdict].label} · {entry.riskScore}
                  </span>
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
