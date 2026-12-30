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
  const counts: Record<string, number> = { "{scams}": scams, "{checked}": checked, "{trusted}": trusted };
  const updated = new Date(data.updatedAt).toLocaleString(lang === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
  return (
    <section className="mt-20 bg-muted sm:mt-28">
      <div className="container px-4 py-16 sm:px-6 sm:py-24">
        <h2 className="max-w-[24ch] text-4xl font-extrabold leading-[1.12] sm:text-6xl sm:leading-[1.08]">
          {t("home.totals")
            .split(/(\{\w+\})/)
            .map((piece) => (piece in counts ? <span key={piece} className="whitespace-nowrap tabular-nums">{number(counts[piece])}</span> : piece))}
        </h2>
        <p className="mt-8 max-w-3xl text-muted-foreground">
          {t("home.totalsNote")} {t("home.totalsUpdated")}: {updated}.
        </p>
      </div>
    </section>
  );
}
