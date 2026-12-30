import { Link } from "react-router-dom";
import { PageShell } from "@/components/layout/PageShell";
import { useReportText } from "@/lib/report/use-report-text";

export default function NotFound() {
  const tr = useReportText();
  return (
    <PageShell title={tr("Page not found")} heading={tr("We can't find that page")}>
      <p className="text-lg">{tr("The address may be mistyped, or the page may have moved.")}</p>
      <p className="mt-3 text-lg">
        <Link to="/" className="text-primary underline">
          {tr("Go to the home page")}
        </Link>
      </p>
    </PageShell>
  );
}
