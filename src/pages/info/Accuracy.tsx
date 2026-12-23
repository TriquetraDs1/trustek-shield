import { useEffect, useState } from "react";
import { PageShell, Prose } from "@/components/layout/PageShell";
import { Working } from "@/components/ui/working";
import { getAccuracy, type AccuracyPayload } from "@/lib/scan/client";

const pct = (v: number | null) => (v === null ? "—" : `${v}%`);

export default function Accuracy() {
  const [data, setData] = useState<AccuracyPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getAccuracy().then(setData, (e) => setError(e instanceof Error ? e.message : "Couldn't load the numbers."));
  }, []);
  return (
    <PageShell title="Accuracy">
      <Prose>
        <h1>How accurate is Website check?</h1>
        <p>
          Every night, Website check is tested against links that were reported as phishing in the last day (from the OpenPhish feed) and against real sites (a
          hand-picked list of Indian banks, government and news sites, plus popular sites from the Tranco list). These are the results from the last 90 days,
          published as they come out, good or bad.
        </p>
      </Prose>
      {!data && !error && <Working />}
      {error && <p className="mt-6 text-sm text-muted-foreground">{error}</p>}
      {data && data.phishing.tested + data.real.tested === 0 && <p className="mt-6 text-sm text-muted-foreground">No test results saved yet. They appear after the first nightly runs.</p>}
      {data && data.phishing.tested + data.real.tested > 0 && (
        <>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <div className="border-t-4 border-primary pt-3">
              <p className="text-sm text-muted-foreground">Phishing links caught</p>
              <p className="mt-1 font-display text-5xl font-extrabold">{pct(data.phishing.rate)}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {data.phishing.caught} of {data.phishing.tested} tested
              </p>
            </div>
            <div className="border-t-4 border-primary pt-3">
              <p className="text-sm text-muted-foreground">Real sites wrongly flagged</p>
              <p className="mt-1 font-display text-5xl font-extrabold">{pct(data.real.rate)}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {data.real.falseAlarms} of {data.real.tested} tested
              </p>
            </div>
          </div>
          <table className="mt-8 w-full max-w-2xl text-left">
            <thead className="border-b border-border text-muted-foreground">
              <tr>
                <th className="py-2 font-semibold">Week of</th>
                <th className="py-2 font-semibold">Caught</th>
                <th className="py-2 font-semibold">False alarms</th>
                <th className="py-2 font-semibold">Links tested</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.byWeek.map((w) => (
                <tr key={w.week}>
                  <td className="py-2">{w.week}</td>
                  <td className="py-2 tabular-nums">{pct(w.phishingRate)}</td>
                  <td className="py-2 tabular-nums">{pct(w.falseAlarmRate)}</td>
                  <td className="py-2 tabular-nums">{w.tested}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-4 text-sm text-muted-foreground">{data.runs} nightly runs. Links our servers couldn't reach are left out.</p>
        </>
      )}
      <Prose>
        <h2>Limits</h2>
        <p>
          Phishing links in public feeds are ones somebody already spotted, so they're easier than the newest scams. A real-world catch rate will be lower. That's why
          a "No red flags found" result never means "safe".
        </p>
      </Prose>
    </PageShell>
  );
}
