import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp, Loader2, Minus } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { getAlerts, type AlertsPayload } from "@/lib/scan/client";
import { SCAM_TYPES } from "../../supabase/functions/_shared/message/scamtypes.ts";

function Trend({ now, before }: { now: number; before: number }) {
  if (now > before) return <ArrowUp className="h-4 w-4 text-destructive" aria-label="rising" />;
  if (now < before) return <ArrowDown className="h-4 w-4 text-emerald-600" aria-label="falling" />;
  return <Minus className="h-4 w-4 text-muted-foreground" aria-label="steady" />;
}

/** Public page: which scams people are checking this week, and new scam sites. */
export default function Alerts() {
  const [data, setData] = useState<AlertsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getAlerts().then(setData, (e) => setError(e instanceof Error ? e.message : "Couldn't load alerts."));
  }, []);

  return (
    <PageShell title="Scam alerts" wide>
      <h1 className="text-3xl font-semibold tracking-tight">Scam alerts for India</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        What people checked with Trustek this week, and new scam sites we found. Counts come from checks run on this site; we never store the messages themselves.
      </p>

      <h2 className="mt-10 text-xl font-semibold">Going around this week</h2>
      {!data && !error && <Loader2 className="mt-4 h-6 w-6 animate-spin text-muted-foreground" />}
      {error && <p className="mt-4 text-sm text-muted-foreground">{error}</p>}
      {data && data.trends.length === 0 && <p className="mt-4 text-sm text-muted-foreground">Not enough checks yet this week. The list fills up as people use Message check.</p>}
      {data && data.trends.length > 0 && (
        <ul className="mt-4 divide-y divide-border rounded-lg border border-border">
          {data.trends.map((t) => (
            <li key={t.id} className="grid gap-1 p-4 sm:grid-cols-[1fr_auto]">
              <div>
                <p className="font-medium">{t.label}</p>
                <p className="text-sm text-muted-foreground">{t.advice}</p>
              </div>
              <p className="flex items-center gap-2 text-sm">
                <Trend now={t.thisWeek} before={t.lastWeek} /> {t.thisWeek} checks this week ({t.lastWeek} last week)
              </p>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-12 text-xl font-semibold">New scam sites</h2>
      <p className="mt-1 text-sm text-muted-foreground">Addresses are written with [.] so they can't be clicked. "Unreviewed" ones were found automatically as lookalikes of real brands.</p>
      {data && data.domains.length === 0 && <p className="mt-4 text-sm text-muted-foreground">None in the last two weeks.</p>}
      {data && data.domains.length > 0 && (
        <ul className="mt-4 divide-y divide-border rounded-lg border border-border text-sm">
          {data.domains.map((d) => (
            <li key={d.domain} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <span className="font-mono">{d.domain}</span>
              <span className="text-xs text-muted-foreground">
                {d.status === "confirmed" ? "Confirmed scam" : "Unreviewed lookalike"} · {d.firstSeen}
              </span>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-12 text-xl font-semibold">How to spot the common ones</h2>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2">
        {SCAM_TYPES.map((t) => (
          <li key={t.id} className="rounded-lg border border-border p-4">
            <p className="font-medium">{t.label}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t.advice}</p>
          </li>
        ))}
      </ul>
      <p className="mt-8 text-sm">
        Got one of these? <Link to="/simple" className="text-primary underline">Check it</Link> or{" "}
        <Link to="/report-number" className="text-primary underline">report the number</Link>. Lost money? Call <strong>1930</strong>.
      </p>
    </PageShell>
  );
}
