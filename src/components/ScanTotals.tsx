import { useEffect, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { getScanTotals } from "@/lib/scan/client";

/** What the site agents (scripts/agent/sites) have scanned so far. Shows nothing until there are numbers. */
export function ScanTotals() {
  const { t, lang } = useLanguage();
  const [data, setData] = useState<Awaited<ReturnType<typeof getScanTotals>>>(null);
  useEffect(() => {
    getScanTotals().then(setData, () => undefined); // Not worth an error message on the home page.
  }, []);
  if (!data?.totals?.checked) return null;

  const { checked, scams, trusted } = data.totals;
  const numbers = [
    { label: t("home.totalsChecked"), value: checked },
    { label: t("home.totalsScams"), value: scams },
    { label: t("home.totalsTrusted"), value: trusted },
  ];
  const updated = new Date(data.updatedAt).toLocaleString(lang === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
  return (
    <section className="container px-4 pt-14 sm:px-6">
      <h2 className="text-3xl font-bold">{t("home.totals")}</h2>
      <dl className="mt-5 grid gap-x-12 gap-y-6 sm:grid-cols-3">
        {numbers.map(({ label, value }) => (
          <div key={label} className="flex flex-col-reverse border-t-4 border-primary pt-3">
            <dt className="mt-1">{label}</dt>
            <dd className="font-display text-4xl font-extrabold tabular-nums sm:text-5xl">{value.toLocaleString("en-IN")}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 max-w-prose text-muted-foreground">
        {t("home.totalsNote")} {t("home.totalsUpdated")}: {updated}.
      </p>
    </section>
  );
}
