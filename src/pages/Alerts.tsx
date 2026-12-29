import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PageShell } from "@/components/layout/PageShell";
import { Working } from "@/components/ui/working";
import { getAlerts, type AlertsPayload } from "@/lib/scan/client";
import { SCAM_TYPES } from "../../supabase/functions/_shared/message/scamtypes.ts";
import { useReportText } from "@/lib/report/use-report-text";

const trend = (now: number, before: number) => (now > before ? "up from" : now < before ? "down from" : "same as");

/** Public page: which scams people are checking this week, and new scam sites. */
export default function Alerts() {
  const tr = useReportText();
  const [data, setData] = useState<AlertsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getAlerts().then(setData, (e) => setError(e instanceof Error ? e.message : "Couldn't load alerts."));
  }, []);

  return (
    <PageShell
      title={tr("Scam alerts")}
      heading={tr("Scam alerts for India")}
      wide
      intro={
        <>
          <p>{tr("What people checked with Trustek this week, and new scam sites we found. Counts come from checks run on this site; we never store the messages themselves.")}</p>
          <p>
            {tr("For how each scam works, with news reports, see")} <Link to="/scams" className="text-primary underline underline-offset-4">{tr("scams going around in India")}</Link>.
          </p>
        </>
      }
    >
      <h2 className="text-3xl font-bold">{tr("Going around this week")}</h2>
      {!data && !error && <Working />}
      {error && <p className="mt-4 text-sm text-muted-foreground">{tr(error)}</p>}
      {data && data.trends.length === 0 && <p className="mt-4 text-sm text-muted-foreground">{tr("Not enough checks yet this week. The list fills up as people use Message check.")}</p>}
      {data && data.trends.length > 0 && (
        <ul className="mt-4 divide-y divide-border border-y border-border">
          {data.trends.map((t) => (
            <li key={t.id} className="grid grid-cols-[4.5rem_1fr] items-start gap-x-4 py-5 sm:grid-cols-[7rem_1fr]">
              <p className="font-display text-4xl font-extrabold leading-none tabular-nums sm:text-6xl">{t.thisWeek}</p>
              <div className="max-w-2xl">
                <p className="text-xl font-bold">{tr(t.label)}</p>
                <p className="text-muted-foreground">
                  {tr(`${t.thisWeek === 1 ? "check" : "checks"} this week, ${trend(t.thisWeek, t.lastWeek)} ${t.lastWeek} last week`)}
                </p>
                <p className="mt-1.5">{tr(t.advice)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-16 text-3xl font-bold">{tr("New scam sites")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{tr("Addresses are written with [.] so they can't be clicked. Only sites we've confirmed are listed.")}</p>
      {data && data.domains.length === 0 && <p className="mt-4 text-sm text-muted-foreground">{tr("None in the last two weeks.")}</p>}
      {data && data.domains.length > 0 && (
        <ul className="mt-4 divide-y divide-border border-y border-border">
          {data.domains.map((d) => (
            <li key={d.domain} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="font-mono">{d.domain}</span>
              <span className="text-sm text-muted-foreground">
                {tr(`Confirmed scam, ${d.firstSeen}`)}
              </span>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-16 text-3xl font-bold">{tr("How to spot the common ones")}</h2>
      <dl className="mt-4 divide-y divide-border border-y border-border">
        {SCAM_TYPES.map((t) => (
          <div key={t.id} className="gap-6 py-3 sm:grid sm:grid-cols-[16rem_1fr]">
            <dt className="font-semibold">{tr(t.label)}</dt>
            <dd>{tr(t.advice)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-8">
        {tr("Got one of these?")} <Link to="/simple" className="text-primary underline">{tr("Check it")}</Link> {tr("or")}{" "}
        <Link to="/report-number" className="text-primary underline">{tr("report the number")}</Link>. {tr("Lost money? Call")} <strong>1930</strong>.
      </p>
    </PageShell>
  );
}
