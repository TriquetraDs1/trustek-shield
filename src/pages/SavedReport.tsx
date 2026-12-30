import { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { PageShell } from "@/components/layout/PageShell";
import { AnyReportView } from "@/components/report/AnyReportView";
import { useLocale, useReportText } from "@/lib/report/use-report-text";
import { loadReport } from "@/lib/scan/client";

/** A report from "Your recent checks". It is read from this browser and never sent anywhere. */
export default function SavedReport() {
  const { id = "" } = useParams();
  const tr = useReportText();
  const locale = useLocale();
  const saved = useMemo(() => loadReport(id), [id]);

  return (
    <PageShell title={tr("Your earlier check")} heading={tr("Your earlier check")} compact>
      <p className="mb-8 text-muted-foreground print:hidden">
        {tr(saved ? `This is the result from ${new Date(saved.checkedAt).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })}, saved on this device. Things may have changed since.` : "This report isn't on this device any more. Only the last 20 are kept.")}{" "}
        <Link to="/dashboard" className="text-primary underline">
          {tr("Back to your recent checks")}
        </Link>
      </p>
      {saved && <AnyReportView tool={saved.tool} report={saved.report} />}
    </PageShell>
  );
}
