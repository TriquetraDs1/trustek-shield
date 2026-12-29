import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { AnyReportView } from "@/components/report/AnyReportView";
import { PageShell } from "@/components/layout/PageShell";
import { Working } from "@/components/ui/working";
import { useLocale, useReportText } from "@/lib/report/use-report-text";
import { getSharedReport, type ScanReport, type SharedReport as Shared } from "@/lib/scan/client";

/** A report someone shared. Public: the person who receives the link doesn't need an account. */
export default function SharedReport() {
  const { id = "" } = useParams();
  const tr = useReportText();
  const locale = useLocale();
  const [data, setData] = useState<Shared | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getSharedReport(id).then(setData, (e) => setError(e instanceof Error ? e.message : "Couldn't load this report."));
  }, [id]);

  return (
    <PageShell title={tr("Shared report")} heading={tr("Shared report")} compact>
      <p className="mb-8 text-muted-foreground print:hidden">
        {tr("Someone shared this Trustek Shield report with you.")}{" "}
        {data?.createdAt && tr(`It's an exact copy of the result from ${new Date(data.createdAt).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })}; things may have changed since.`)}{" "}
        <Link to="/simple" className="text-primary underline">
          {tr("Run your own check for free")}
        </Link>
        .
      </p>
      {error && <p className="text-destructive" role="alert">{tr(error)}</p>}
      {!data && !error && <Working />}
      {data && <AnyReportView tool={data.tool} report={data.report} shared />}
      {data?.tool === "website" && (
        <div className="mt-8 print:hidden">
          <Button asChild variant="outline">
            <Link to={`/check?url=${encodeURIComponent((data.report as ScanReport).url)}`}>{tr("Check this site again now")}</Link>
          </Button>
        </div>
      )}
    </PageShell>
  );
}
