import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PageShell } from "@/components/layout/PageShell";
import { Working } from "@/components/ui/working";
import { getScams, type ScamItem, type ScamsPayload } from "@/lib/scan/client";
import { useReportText, useLocale } from "@/lib/report/use-report-text";

const day = (iso: string, locale: string) => new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
const month = (iso: string, locale: string) => new Date(iso).toLocaleDateString(locale, { month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

function Scam({ scam }: { scam: ScamItem }) {
  const tr = useReportText();
  const locale = useLocale() ?? "en-IN";
  return (
    <li id={scam.id} className="grid scroll-mt-4 gap-x-12 gap-y-3 py-9 lg:grid-cols-[21rem_1fr]">
      <h3 className="text-2xl font-bold leading-tight sm:text-3xl sm:leading-tight">{tr(scam.title)}</h3>
      <div className="max-w-2xl space-y-3">
        {scam.how && <p>{tr(scam.how)}</p>}
        {scam.example && <blockquote className="bubble max-w-lg bg-muted px-5 py-3.5">{scam.example}</blockquote>}
        {scam.advice && (
          <p>
            <strong>{tr("What to do:")}</strong> {tr(scam.advice)}
          </p>
        )}
        {scam.lookalike && (
          <p>
            <strong>{tr("Keep in mind:")}</strong> {tr(scam.lookalike)}
          </p>
        )}
        {!scam.recognised && <p>{tr('Message check has no rule for this scam yet, so "no red flags" on one of these tells you little.')}</p>}
        {scam.reports.length > 0 && (
          <p className="text-sm text-muted-foreground">
            {tr("Reported by")}{" "}
            {scam.reports.map((r, i) => (
              <span key={r.url}>
                {i > 0 && ", "}
                <a href={r.url} target="_blank" rel="noreferrer noopener" className="underline hover:no-underline">
                  {r.publisher}
                </a>
                {r.date && ` (${month(r.date, locale)})`}
              </span>
            ))}
          </p>
        )}
      </div>
    </li>
  );
}

function List({ title, note, scams }: { title: string; note: string; scams: ScamItem[] }) {
  const tr = useReportText();
  if (!scams.length) return null;
  return (
    <section className="mb-16">
      <h2 className="text-3xl font-extrabold">{title}</h2>
      <p className="mt-1 max-w-2xl text-muted-foreground">{note}</p>
      <ul className="mt-5 gap-x-10 sm:columns-2 lg:columns-3" aria-label={title}>
        {scams.map((scam) => (
          <li key={scam.id} className="break-inside-avoid">
            <a href={`#${scam.id}`} className="block py-1.5 text-primary underline underline-offset-4 hover:no-underline">
              {tr(scam.title)}
            </a>
          </li>
        ))}
      </ul>
      <ul className="mt-8 divide-y divide-border border-y border-border">
        {scams.map((scam) => (
          <Scam key={scam.id} scam={scam} />
        ))}
      </ul>
    </section>
  );
}

/** Public page: the kinds of scam news outlets and regulators are reporting, with what to do about each. */
export default function Scams() {
  const tr = useReportText();
  const locale = useLocale() ?? "en-IN";
  const [data, setData] = useState<ScamsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getScams().then(setData, (e) => setError(e instanceof Error ? e.message : "Couldn't load the list."));
  }, []);

  return (
    <PageShell
      title={tr("Scams going around in India")}
      heading={tr("Scams going around in India")}
      wide
      intro={
        <>
          <p>{tr("How each one works and what to do, with the news reports and official warnings behind it. A scam that isn't here can still be a scam.")}</p>
          <p>
            {tr("Got a message like one of these?")} <Link to="/simple" className="text-primary underline underline-offset-4">{tr("Check it")}</Link>. {tr("Lost money? Call")} <strong>1930</strong>.
          </p>
        </>
      }
    >
      {!data && !error && <Working />}
      {error && <p className="mt-8 text-muted-foreground">{tr(error)}</p>}
      {data && data.confirmed.length + data.watch.length === 0 && <p className="mt-8 text-muted-foreground">{tr("Nothing saved yet.")}</p>}
      {data && (
        <>
          <List title={tr("Widely reported")} note={tr("Two or more separate publishers, or a regulator, with a report from the last 18 months.")} scams={data.confirmed} />
          <List title={tr("Fewer or older reports")} note={tr("Only one publisher so far, or nothing recent. Still worth knowing.")} scams={data.watch} />
          {data.updatedAt && (
            <p className="mt-6 max-w-2xl text-sm text-muted-foreground">
              {tr(`Last updated ${day(data.updatedAt, locale)}.`)}{" "}
              {tr("A program looks for new reports every night and sorts them by rules, so it can file one under the wrong scam. We wrote the descriptions and advice.")}
            </p>
          )}
        </>
      )}
      <p className="mt-6">
        {tr("See also")} <Link to="/alerts" className="text-primary underline">{tr("what people are checking this week, and new scam sites")}</Link>.
      </p>
    </PageShell>
  );
}
