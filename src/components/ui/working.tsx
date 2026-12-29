import { useReportText } from "@/lib/report/use-report-text";

/** Shown while a check runs: one honest line about what is happening, and a moving bar. */
export function Working({ children }: { children?: React.ReactNode }) {
  const tr = useReportText();
  return (
    <div role="status" className="max-w-md space-y-2 text-muted-foreground">
      <p>{children ?? tr("Loading…")}</p>
      <div className="working" aria-hidden="true" />
    </div>
  );
}
