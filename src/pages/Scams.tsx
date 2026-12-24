import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PageShell } from "@/components/layout/PageShell";
import { Working } from "@/components/ui/working";
import { getScams, type ScamItem, type ScamsPayload } from "@/lib/scan/client";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
const month = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

function Scam({ scam }: { scam: ScamItem }) {
  return (
    <li id={scam.id} className="grid gap-x-10 gap-y-3 py-6 lg:grid-cols-[17rem_1fr]">
      <h3 className="text-xl font-bold leading-snug">{scam.title}</h3>
      <div className="max-w-2xl space-y-3">
        {scam.how && <p>{scam.how}</p>}
        {scam.example && <blockquote className="rounded rounded-bl-none bg-muted px-4 py-3">{scam.example}</blockquote>}
        {scam.advice && (
          <p>
            <strong>What to do:</strong> {scam.advice}
          </p>
        )}
        {scam.lookalike && (
          <p>
            <strong>Keep in mind:</strong> {scam.lookalike}
          </p>
        )}
        {!scam.recognised && <p>Message check has no rule for this scam yet, so "no red flags" on one of these tells you little.</p>}
        {scam.reports.length > 0 && (
          <p className="text-sm text-muted-foreground">
            Reported by{" "}
            {scam.reports.map((r, i) => (
              <span key={r.url}>
                {i > 0 && ", "}
                <a href={r.url} target="_blank" rel="noreferrer noopener" className="underline hover:no-underline">
                  {r.publisher}
                </a>
                {r.date && ` (${month(r.date)})`}
              </span>
            ))}
          </p>
        )}
      </div>
    </li>
  );
}

function List({ title, note, scams }: { title: string; note: string; scams: ScamItem[] }) {
  if (!scams.length) return null;
  return (
    <section>
      <h2 className="mt-12 text-2xl font-bold">{title}</h2>
      <p className="mt-1 max-w-2xl text-muted-foreground">{note}</p>
      <ul className="mt-4 divide-y divide-border border-y border-border">
        {scams.map((scam) => (
          <Scam key={scam.id} scam={scam} />
        ))}
      </ul>
    </section>
  );
}

/** Public page: the kinds of scam news outlets and regulators are reporting, with what to do about each. */
export default function Scams() {
  const [data, setData] = useState<ScamsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getScams().then(setData, (e) => setError(e instanceof Error ? e.message : "Couldn't load the list."));
  }, []);

  return (
    <PageShell title="Scams going around in India" wide>
      <h1>Scams going around in India</h1>
      <p className="mt-3 max-w-2xl">
        How each one works and what to do, with the news reports and official warnings behind it. A scam that isn't here can still be a scam.
      </p>
      <p className="mt-3">
        Got a message like one of these? <Link to="/simple" className="text-primary underline">Check it</Link>. Lost money? Call <strong>1930</strong>.
      </p>

      {!data && !error && <Working />}
      {error && <p className="mt-8 text-muted-foreground">{error}</p>}
      {data && data.confirmed.length + data.watch.length === 0 && <p className="mt-8 text-muted-foreground">Nothing saved yet.</p>}
      {data && (
        <>
          <List title="Widely reported" note="Two or more separate publishers, or a regulator, with a report from the last 18 months." scams={data.confirmed} />
          <List title="Fewer or older reports" note="Only one publisher so far, or nothing recent. Still worth knowing." scams={data.watch} />
          {data.updatedAt && (
            <p className="mt-6 max-w-2xl text-sm text-muted-foreground">
              Last updated {day(data.updatedAt)}. A program looks for new reports every night and sorts them by rules, so it can file one under the wrong scam. We wrote the descriptions and advice.
            </p>
          )}
        </>
      )}
      <p className="mt-6">
        See also <Link to="/alerts" className="text-primary underline">what people are checking this week, and new scam sites</Link>.
      </p>
    </PageShell>
  );
}
