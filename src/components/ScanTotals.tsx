import { useEffect, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { getScanTotals } from "@/lib/scan/client";

const number = (value: number) => value.toLocaleString("en-IN");

/** What the site agents (scripts/agent/sites) have scanned so far. Shows nothing until there are numbers. */
export function ScanTotals() {
  const { t, lang } = useLanguage();
  const [data, setData] = useState<Awaited<ReturnType<typeof getScanTotals>>>(null);
  useEffect(() => {
    getScanTotals().then(setData, () => undefined); // Not worth an error message on the home page.
  }, []);
  if (!data?.totals?.checked) return null;

  const { checked, scams, trusted } = data.totals;
  const updated = new Date(data.updatedAt).toLocaleString(lang === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
  return (
    <section className="mt-20 bg-muted sm:mt-28">
      <div className="container px-4 py-16 sm:px-6 sm:py-24">
        <h2 className="text-2xl font-bold sm:text-3xl">{t("home.totals")}</h2>
        <dl className="mt-6 grid gap-x-16 gap-y-8 lg:grid-cols-[2fr_1fr] lg:items-end">
          <div className="flex flex-col-reverse">
            <dt className="mt-2 text-xl sm:text-2xl">{t("home.totalsScams")}</dt>
            <dd className="font-display text-[clamp(4rem,14vw,10.5rem)] font-extrabold leading-[0.85] tracking-[-0.03em] tabular-nums">{number(scams)}</dd>
          </div>
          <div className="flex flex-wrap gap-x-12 gap-y-6 lg:flex-col">
            {[
              { label: t("home.totalsChecked"), value: checked },
              { label: t("home.totalsTrusted"), value: trusted },
            ].map(({ label, value }) => (
              <div key={label} className="flex flex-col-reverse">
                <dt className="text-lg">{label}</dt>
                <dd className="font-display text-4xl font-extrabold leading-none tabular-nums sm:text-5xl">{number(value)}</dd>
              </div>
            ))}
          </div>
        </dl>
        <p className="mt-10 max-w-3xl text-muted-foreground">
          {t("home.totalsNote")} {t("home.totalsUpdated")}: {updated}.
        </p>
      </div>
    </section>
  );
}
