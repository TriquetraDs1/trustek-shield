import type { NightlyResult } from "../store.ts";

export interface AccuracyPayload {
  days: number;
  runs: number;
  phishing: { tested: number; caught: number; rate: number | null };
  real: { tested: number; falseAlarms: number; rate: number | null };
  byWeek: Array<{ week: string; phishingRate: number | null; falseAlarmRate: number | null; tested: number }>;
}

const flagged = (verdict: string) => verdict === "dangerous" || verdict === "suspicious";
const rate = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : null);

/** Public accuracy numbers from the nightly test against fresh phishing links and real sites. */
export function computeAccuracy(samples: NightlyResult[], days: number): AccuracyPayload {
  // A scam page we couldn't read still counts as one we didn't catch.
  const usable = samples.filter((s) => s.verdict !== "error");
  const phish = usable.filter((s) => s.label === "phishing");
  const real = usable.filter((s) => s.label === "benign");
  const weeks = new Map<string, NightlyResult[]>();
  for (const s of usable) {
    const date = new Date(`${s.run_date ?? "1970-01-01"}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    const key = date.toISOString().slice(0, 10);
    weeks.set(key, [...(weeks.get(key) ?? []), s]);
  }
  return {
    days,
    runs: new Set(samples.map((s) => s.run_date)).size,
    phishing: { tested: phish.length, caught: phish.filter((s) => flagged(s.verdict)).length, rate: rate(phish.filter((s) => flagged(s.verdict)).length, phish.length) },
    real: { tested: real.length, falseAlarms: real.filter((s) => flagged(s.verdict)).length, rate: rate(real.filter((s) => flagged(s.verdict)).length, real.length) },
    byWeek: [...weeks]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([week, rows]) => {
        const p = rows.filter((r) => r.label === "phishing");
        const b = rows.filter((r) => r.label === "benign");
        return { week, phishingRate: rate(p.filter((r) => flagged(r.verdict)).length, p.length), falseAlarmRate: rate(b.filter((r) => flagged(r.verdict)).length, b.length), tested: rows.length };
      }),
  };
}
