import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageShell } from "@/components/layout/PageShell";
import { getSharedReport, type MessageReport, type NewsReport, type ReviewReport, type ScanReport, type SharedReport as Shared } from "@/lib/scan/client";

const ScanReportView = lazy(() => import("@/components/scan/ScanReportView").then((m) => ({ default: m.ScanReportView })));
const NewsReportView = lazy(() => import("@/components/scan/NewsCheck").then((m) => ({ default: m.NewsReportView })));
const ReviewReportView = lazy(() => import("@/components/scan/ReviewCheck").then((m) => ({ default: m.ReviewReportView })));
const MessageReportView = lazy(() => import("@/components/scan/MessageCheck").then((m) => ({ default: m.MessageReportView })));

/** A report someone shared. Public: the person who receives the link doesn't need an account. */
export default function SharedReport() {
  const { id = "" } = useParams();
  const [data, setData] = useState<Shared | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getSharedReport(id).then(setData, (e) => setError(e instanceof Error ? e.message : "Couldn't load this report."));
  }, [id]);

  return (
    <PageShell title="Shared report">
      <p className="mb-6 flex items-start gap-2 rounded-md border border-border bg-muted/40 p-3 text-sm text-muted-foreground print:hidden">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <span>
          Someone shared this Trustek Shield report with you. It's an exact copy of the result
          {data?.createdAt ? ` from ${new Date(data.createdAt).toLocaleString()}` : ""}; things may have changed since. You can{" "}
          <Link to="/simple" className="text-primary underline">
            run your own check
          </Link>{" "}
          for free.
        </span>
      </p>
      {error && <p className="text-destructive" role="alert">{error}</p>}
      {!data && !error && <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />}
      <Suspense fallback={<Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />}>
        {data?.tool === "website" && <ScanReportView report={data.report as ScanReport} shared />}
        {data?.tool === "news" && <NewsReportView report={data.report as NewsReport} shared />}
        {data?.tool === "reviews" && <ReviewReportView report={data.report as ReviewReport} shared />}
        {data?.tool === "message" && <MessageReportView report={data.report as MessageReport} shared />}
      </Suspense>
      {data?.tool === "website" && (
        <div className="mt-8 print:hidden">
          <Button asChild variant="outline">
            <Link to={`/check?url=${encodeURIComponent((data.report as ScanReport).url)}`}>Check this site again now</Link>
          </Button>
        </div>
      )}
    </PageShell>
  );
}
