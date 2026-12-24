import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PageShell } from "@/components/layout/PageShell";
import { Working } from "@/components/ui/working";
import { getAlerts, type AlertsPayload } from "@/lib/scan/client";
import { SCAM_TYPES } from "../../supabase/functions/_shared/message/scamtypes.ts";

const trend = (now: number, before: number) => (now > before ? "up from" : now < before ? "down from" : "same as");

/** Public page: which scams people are checking this week, and new scam sites. */
export default function Alerts() {
  const [data, setData] = useState<AlertsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getAlerts().then(setData, (e) => setError(e instanceof Error ? e.message : "Couldn't load alerts."));
  }, []);

  return (
    <PageShell title="Scam alerts" wide>
      <h1>Scam alerts for India</h1>
      <p className="mt-3 max-w-2xl">
        What people checked with Trustek this week, and new scam sites we found. Counts come from checks run on this site; we never store the messages themselves.
      </p>
      <p className="mt-3">
        For how each scam works, with news reports, see <Link to="/scams" className="text-primary underline">scams going around in India</Link>.
      </p>

      <h2 className="mt-12 text-2xl font-bold">Going around this week</h2>
      {!data && !error && <Working />}
      {error && <p className="mt-4 text-sm text-muted-foreground">{error}</p>}
      {data && data.trends.length === 0 && <p className="mt-4 text-sm text-muted-foreground">Not enough checks yet this week. The list fills up as people use Message check.</p>}
      {data && data.trends.length > 0 && (
        <ul className="mt-4 divide-y divide-border border-y border-border">
          {data.trends.map((t) => (
            <li key={t.id} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[1fr_auto]">
              <div>
                <p className="font-semibold">{t.label}</p>
                <p >{t.advice}</p>
              </div>
              <p>
                {t.thisWeek} checks, {trend(t.thisWeek, t.lastWeek)} {t.lastWeek} last week
              </p>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-12 text-2xl font-bold">New scam sites and possible fakes</h2>
      <p className="mt-1 text-sm text-muted-foreground">Addresses are written with [.] so they can't be clicked. "Not reviewed" means the name resembles a real brand. We haven't confirmed it's a scam, and it could belong to the brand.</p>
      {data && data.domains.length === 0 && <p className="mt-4 text-sm text-muted-foreground">None in the last two weeks.</p>}
      {data && data.domains.length > 0 && (
        <ul className="mt-4 divide-y divide-border border-y border-border">
          {data.domains.map((d) => (
            <li key={d.domain} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="font-mono">{d.domain}</span>
              <span className="text-sm text-muted-foreground">
                {d.status === "confirmed" ? "Confirmed scam" : "Similar name, not reviewed"}, {d.firstSeen}
              </span>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-12 text-2xl font-bold">How to spot the common ones</h2>
      <dl className="mt-4 divide-y divide-border border-y border-border">
        {SCAM_TYPES.map((t) => (
          <div key={t.id} className="gap-6 py-3 sm:grid sm:grid-cols-[16rem_1fr]">
            <dt className="font-semibold">{t.label}</dt>
            <dd>{t.advice}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-8">
        Got one of these? <Link to="/simple" className="text-primary underline">Check it</Link> or{" "}
        <Link to="/report-number" className="text-primary underline">report the number</Link>. Lost money? Call <strong>1930</strong>.
      </p>
    </PageShell>
  );
}
