import { Link } from "react-router-dom";
import { PageShell } from "@/components/layout/PageShell";
import { useReportText } from "@/lib/report/use-report-text";

export default function NotFound() {
  const tr = useReportText();
  return (
    <PageShell title={tr("Page not found")}>
      <h1>{tr("We can't find that page")}</h1>
      <p className="mt-3">{tr("The address may be mistyped, or the page may have moved.")}</p>
      <p className="mt-3">
        <Link to="/" className="text-primary underline">
          {tr("Go to the home page")}
        </Link>
      </p>
    </PageShell>
  );
}
