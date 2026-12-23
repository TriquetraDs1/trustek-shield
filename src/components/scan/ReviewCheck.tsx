import { useState } from "react";
import { AlertTriangle, CheckCircle2, FileQuestion, Loader2, MessageSquareWarning, Printer, Puzzle, ShieldAlert, Star, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { checkReviews, saveActivity, type ReviewReport } from "@/lib/scan/client";
import { EvidenceHeading, ReportBrief } from "@/components/report/ReportBrief";
import { reviewBrief } from "@/lib/report/brief";
import { HelpBox, ShareBar } from "@/components/report/ReportExtras";
import { readImageText } from "@/lib/scan/ocr";
import type { ReviewVerdict } from "../../../supabase/functions/_shared/reviews/types.ts";
import { ReportFeedback } from "./ReportFeedback";
import { SignalRow } from "./ScanReportView";

const REVIEW_VERDICTS: Record<ReviewVerdict, { label: string; className: string; bar: string; icon: typeof ShieldAlert }> = {
  coordinated: { label: "Signs of coordinated reviews", className: "border-destructive/50 bg-destructive/10 text-destructive dark:text-red-400", bar: "bg-destructive", icon: Users },
  some_warning_signs: { label: "Some warning signs", className: "border-highlight/50 bg-highlight/10 text-highlight", bar: "bg-highlight", icon: AlertTriangle },
  no_unusual_patterns: { label: "No unusual patterns", className: "border-emerald-600/40 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400", bar: "bg-emerald-600", icon: CheckCircle2 },
  too_little: { label: "Too little to judge", className: "border-border bg-muted text-muted-foreground", bar: "bg-muted-foreground", icon: FileQuestion },
  job_scam: { label: "Job scam", className: "border-destructive/50 bg-destructive/10 text-destructive dark:text-red-400", bar: "bg-destructive", icon: MessageSquareWarning },
};

const SectionTitle = ({ children }: { children: React.ReactNode }) => (
  <h3 className="border-b border-border pb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{children}</h3>
);

function Stars({ value }: { value: number | null }) {
  if (value === null) return <span className="text-muted-foreground">no stars</span>;
  return (
    <span className="inline-flex items-center gap-0.5 text-highlight" aria-label={`${value} out of 5 stars`}>
      {value}
      <Star className="h-3.5 w-3.5 fill-current" />
    </span>
  );
}

export function ReviewReportView({ report, shared = false }: { report: ReviewReport; shared?: boolean }) {
  const style = REVIEW_VERDICTS[report.verdict];
  const totalStars = Object.values(report.stars).reduce((a, b) => a + b, 0);
  const maxDay = Math.max(1, ...report.timeline.map((d) => d.count));
  const burstDays = new Set(report.signals.find((s) => s.id === "burst" && s.status === "danger") ? report.timeline.filter((d) => d.count === maxDay).map((d) => d.date) : []);

  return (
    <section aria-label="Review report" className="space-y-6">
      <ReportBrief brief={reviewBrief(report)} style={style} />
      <HelpBox show={report.verdict === "job_scam"} />

      <EvidenceHeading />

      {report.verdict !== "job_scam" && (
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[9rem_1fr]">
          {report.productTitle && (
            <>
              <dt className="text-muted-foreground">Product</dt>
              <dd className="font-medium">{report.productTitle}</dd>
            </>
          )}
          <dt className="text-muted-foreground">Reviews checked</dt>
          <dd>
            {report.counts.reviews}
            {report.platform ? ` from ${report.platform === "amazon" ? "Amazon" : report.platform === "flipkart" ? "Flipkart" : report.platform}` : ""} · {report.counts.withStars} with stars ·{" "}
            {report.counts.withDates} with dates
          </dd>
          <dt className="text-muted-foreground">Rating</dt>
          <dd>
            {report.rating.average ?? "—"} average
            {report.rating.adjusted !== null && report.rating.adjusted !== report.rating.average && (
              <>
                {" "}
                → <strong>{report.rating.adjusted}</strong> without the {report.counts.flagged} suspicious review{report.counts.flagged === 1 ? "" : "s"}
              </>
            )}
          </dd>
          {report.model && (
            <>
              <dt className="text-muted-foreground">Model estimate</dt>
              <dd>{Math.round(report.model.score * 100)}% {report.model.kind === "batch" ? "chance these reviews are coordinated" : "average suspicion"} (for comparison only)</dd>
            </>
          )}
        </dl>
      )}

      {report.summary && (
        <div className="rounded-md border border-border p-4 text-sm">
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">What genuine-looking reviews say (AI summary)</p>
          <p>{report.summary}</p>
        </div>
      )}

      {totalStars > 0 && (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <SectionTitle>Star breakdown</SectionTitle>
            {(["5", "4", "3", "2", "1"] as const).map((s) => (
              <div key={s} className="flex items-center gap-2 text-sm">
                <span className="w-6 text-right">{s}★</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-highlight" style={{ width: `${(report.stars[s] / totalStars) * 100}%` }} />
                </div>
                <span className="w-8 text-right tabular-nums text-muted-foreground">{report.stars[s]}</span>
              </div>
            ))}
          </div>
          {report.timeline.length > 1 && (
            <div className="space-y-2">
              <SectionTitle>Reviews per day</SectionTitle>
              <div className="flex h-24 items-end gap-px" role="img" aria-label="Number of reviews on each day">
                {report.timeline.map((d) => (
                  <div
                    key={d.date}
                    title={`${d.date}: ${d.count} reviews, ${d.fiveStar} five-star`}
                    className={cn("min-w-[3px] flex-1 rounded-t", burstDays.has(d.date) ? "bg-destructive" : "bg-primary/60")}
                    style={{ height: `${(d.count / maxDay) * 100}%` }}
                  />
                ))}
              </div>
              <p className="flex justify-between text-xs text-muted-foreground">
                <span>{report.timeline[0].date}</span>
                <span>{report.timeline[report.timeline.length - 1].date}</span>
              </p>
            </div>
          )}
        </div>
      )}

      <div>
        <SectionTitle>Findings</SectionTitle>
        <ul className="divide-y divide-border">
          {report.signals.map((s) => (
            <SignalRow key={s.id} signal={s} />
          ))}
        </ul>
      </div>

      {report.duplicateGroups.length > 0 && (
        <div className="space-y-2">
          <SectionTitle>Copied wording</SectionTitle>
          {report.duplicateGroups.map((g) => (
            <p key={g.indexes.join("-")} className="rounded-md bg-muted/50 p-3 text-sm">
              <span className="font-medium">{g.indexes.length} reviews</span> (#{g.indexes.map((i) => i + 1).join(", #")}) say almost the same: “{g.sample}”
            </p>
          ))}
        </div>
      )}

      {report.flagged.length > 0 && (
        <div className="space-y-2">
          <SectionTitle>Reviews left out of the adjusted rating</SectionTitle>
          <ul className="divide-y divide-border">
            {report.flagged.slice(0, 20).map((f) => (
              <li key={f.index} className="space-y-1 py-3 text-sm">
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  #{f.index + 1} · <Stars value={f.stars} />
                </p>
                <p>“{f.excerpt}”</p>
                <p className="text-xs text-muted-foreground">{f.reasons.join(" · ")}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(report.themes.praise.length > 0 || report.themes.complaints.length > 0) && (
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <SectionTitle>Real reviewers praise</SectionTitle>
            <p className="pt-2 text-sm">{report.themes.praise.join(", ") || "—"}</p>
          </div>
          <div>
            <SectionTitle>Real reviewers complain about</SectionTitle>
            <p className="pt-2 text-sm">{report.themes.complaints.join(", ") || "—"}</p>
          </div>
        </div>
      )}

      <p className="rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">
        These are patterns, not proof: a small brand's genuine launch can look like a burst, and a careful fake can pass every check. Trustek doesn't accuse
        any seller. Checker version {report.version}.
      </p>

      {!shared && (
        <>
          <ShareBar tool="reviews" report={report} verdictLabel={style.label} subject={report.productTitle ?? report.platform ?? "reviews"} headline={report.headline} />
          <ReportFeedback tool="reviews" subject={report.productTitle ?? report.platform ?? "pasted reviews"} verdict={report.verdict} version={report.version} signals={report.signals} />
        </>
      )}
      <Button variant="outline" className="print:hidden" onClick={() => window.print()}>
        <Printer className="mr-2 h-4 w-4" /> Print or save as PDF
      </Button>
    </section>
  );
}

export function ReviewCheck() {
  const [text, setText] = useState("");
  const [productTitle, setProductTitle] = useState("");
  const [pageUrl, setPageUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [ocr, setOcr] = useState<{ done: number; total: number; progress: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ReviewReport | null>(null);

  const run = async (input: { text: string; source: "paste" | "screenshot" }) => {
    setLoading(true);
    setError(null);
    setReport(null);
    try {
      const result = await checkReviews({ ...input, productTitle: productTitle.trim() || undefined, pageUrl: pageUrl.trim() || undefined });
      setReport(result);
      saveActivity({ tool: "reviews", subject: result.productTitle ?? result.platform ?? "pasted reviews", verdict: result.verdict, verdictLabel: REVIEW_VERDICTS[result.verdict].label, checkedAt: new Date().toISOString() });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The check failed.");
    } finally {
      setLoading(false);
    }
  };

  const onImages = async (files: FileList | null) => {
    const images = [...(files ?? [])].filter((f) => f.type.startsWith("image/")).slice(0, 10);
    if (!images.length) return;
    setError(null);
    const parts: string[] = [];
    try {
      for (let i = 0; i < images.length; i++) {
        setOcr({ done: i, total: images.length, progress: 0 });
        parts.push(await readImageText(images[i], (progress) => setOcr({ done: i, total: images.length, progress })));
      }
      const all = parts.join("\n\n").trim();
      setText(all);
      if (all.length < 20) setError("Couldn't find review text in those images. Paste the reviews instead.");
      else await run({ text: all, source: "screenshot" });
    } catch {
      setError("Couldn't read the images. Paste the reviews instead.");
    } finally {
      setOcr(null);
    }
  };

  const details = (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1">
        <Label htmlFor="product-title">Product name (optional)</Label>
        <Input id="product-title" value={productTitle} onChange={(e) => setProductTitle(e.target.value)} placeholder="e.g. boAt Airdopes 141 earbuds" />
      </div>
      <div className="space-y-1">
        <Label htmlFor="page-url">Page link (optional)</Label>
        <Input id="page-url" value={pageUrl} onChange={(e) => setPageUrl(e.target.value)} placeholder="https://…" inputMode="url" spellCheck={false} />
      </div>
    </div>
  );

  return (
    <div className="space-y-8">
      <Tabs defaultValue="paste" className="print:hidden">
        <TabsList>
          <TabsTrigger value="paste">Paste reviews</TabsTrigger>
          <TabsTrigger value="images">Screenshots</TabsTrigger>
          <TabsTrigger value="extension">Browser extension</TabsTrigger>
        </TabsList>
        <TabsContent value="paste" className="mt-6 space-y-4">
          <div className="space-y-1">
            <Label htmlFor="reviews-text">Reviews</Label>
            <Textarea
              id="reviews-text"
              rows={9}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Select the reviews on Amazon, Flipkart or any site, copy, and paste them here. Include the stars and dates if you can. You can also paste a message offering money for reviews."
            />
            <p className="text-xs text-muted-foreground">Works best with 10 or more reviews, including the most recent ones, not just the top-rated.</p>
          </div>
          {details}
          <Button onClick={() => void run({ text, source: "paste" })} disabled={loading || text.trim().length < 20}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Users className="mr-2 h-4 w-4" />} Check reviews
          </Button>
        </TabsContent>
        <TabsContent value="images" className="mt-6 space-y-4">
          <div className="space-y-1">
            <Label htmlFor="reviews-images">Screenshots of reviews (up to 10)</Label>
            <Input id="reviews-images" type="file" accept="image/*" multiple onChange={(e) => void onImages(e.target.files)} />
            <p className="text-xs text-muted-foreground">The text is read on your device (English and Hindi). Only the text is sent for checking.</p>
          </div>
          {details}
          {ocr && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <Loader2 className="h-4 w-4 animate-spin" /> Reading screenshot {ocr.done + 1} of {ocr.total}… {Math.round(ocr.progress * 100)}%
            </p>
          )}
        </TabsContent>
        <TabsContent value="extension" className="mt-6 space-y-3 text-sm">
          <p className="flex items-center gap-2 font-medium">
            <Puzzle className="h-4 w-4 text-primary" /> Check the reviews on the page you're viewing
          </p>
          <p className="text-muted-foreground">
            The Trustek extension reads the reviews already loaded on an Amazon or Flipkart product page (including verified-purchase badges) and checks them
            in one click. It sends only the review text, stars and dates, never your account or cookies.
          </p>
          <p className="text-muted-foreground">
            It isn't in the Chrome Web Store yet. Developers can load it from the <code>extension/</code> folder of the project (chrome://extensions → Developer
            mode → Load unpacked).
          </p>
        </TabsContent>
      </Tabs>

      {loading && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="h-4 w-4 animate-spin" /> Comparing the reviews…
        </p>
      )}
      {error && <p className="text-sm text-destructive dark:text-red-400" role="alert">{error}</p>}
      {report && <ReviewReportView report={report} />}
    </div>
  );
}

export default ReviewCheck;
