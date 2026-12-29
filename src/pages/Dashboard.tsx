import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PageShell } from "@/components/layout/PageShell";
import { SectionTitle } from "@/components/report/SectionTitle";
import { useLanguage } from "@/lib/i18n";
import { TONE_TEXT, VERDICT_STYLES } from "@/lib/report/verdict";
import { useLocale, useReportText } from "@/lib/report/use-report-text";
import { clearActivity, loadActivity, loadWatchlist, openableReports, recheckWatchlist, saveWatchlist, type ActivityEntry, type WatchEntry } from "@/lib/scan/client";
import { tools } from "@/lib/tools";

const TOOL_PATH: Record<ActivityEntry['tool'], string> = {
  website: '/tools/website-scanner',
  news: '/tools/fake-news',
  reviews: '/tools/review-analyzer',
  message: '/tools/message-check',
};
const TOOL_NAME: Record<ActivityEntry["tool"], string> = { website: "Website", news: "News", reviews: "Reviews", message: "Message" };
const VERDICT_TONE: Record<string, string> = {
  dangerous: TONE_TEXT.danger,
  suspicious: TONE_TEXT.warn,
  rated_false: TONE_TEXT.danger,
  job_scam: TONE_TEXT.danger,
  coordinated: TONE_TEXT.warn,
};

const Dashboard = () => {
  const { t, lang } = useLanguage();
  const tr = useReportText();
  const locale = useLocale();
  const [activity, setActivity] = useState<ActivityEntry[]>(loadActivity);
  const [openable] = useState(openableReports);
  const [watchlist, setWatchlist] = useState<WatchEntry[]>(loadWatchlist);
  // Saved sites last checked more than a day ago are checked again when the page opens.
  const [needsRecheck] = useState(() => loadWatchlist().some((w) => Date.now() - new Date(w.checkedAt).getTime() > 864e5));
  const [rechecking, setRechecking] = useState(needsRecheck);

  useEffect(() => {
    if (!needsRecheck) return;
    recheckWatchlist()
      .then((list) => setWatchlist([...list]))
      .finally(() => setRechecking(false));
  }, [needsRecheck]);

  const unwatch = (url: string) => {
    const next = watchlist.filter((w) => w.url !== url);
    saveWatchlist(next);
    setWatchlist(next);
  };

  return (
    <PageShell title={t("dash.title")} heading={t("dash.title")} wide>
      <ul className="-mt-6 divide-y divide-border border-b border-border">
        {tools.map((tool) => (
          <li key={tool.slug}>
            <Link to={`/tools/${tool.slug}`} className="group grid gap-x-12 gap-y-1 py-6 sm:grid-cols-[18rem_1fr] sm:items-baseline">
              <span className="font-display text-2xl font-bold text-primary group-hover:underline group-hover:underline-offset-4 sm:text-3xl">{lang === "hi" ? tool.titleHi : tool.title}</span>
              <span className="max-w-2xl text-lg">{lang === "hi" ? tool.descriptionHi : tool.description}</span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="mt-14 grid gap-x-16 gap-y-12 lg:grid-cols-2">
      <section className="min-w-0">
        <SectionTitle>{t("dash.watch")}</SectionTitle>
        {rechecking && <p className="py-3 text-muted-foreground">{tr("Checking them again…")}</p>}
        {watchlist.length === 0 ? (
          <p className="py-3 text-muted-foreground">{t("dash.watchEmpty")}</p>
        ) : (
          <ul className="divide-y divide-border">
            {watchlist.map((w) => (
              <li key={w.url} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
                <Link to={`/tools/website-scanner?url=${encodeURIComponent(w.url)}`} className="min-w-0 break-all underline hover:no-underline">
                  {w.url}
                </Link>
                <span className="flex flex-wrap items-baseline gap-x-4 text-sm">
                  {w.changedFrom && <span className="font-semibold text-destructive">{t("dash.changed")}</span>}
                  <span className={TONE_TEXT[VERDICT_STYLES[w.verdict]?.tone ?? "unknown"]}>{t(`verdict.${w.verdict}`)}</span>
                  <span className="text-muted-foreground">{new Date(w.checkedAt).toLocaleDateString(locale)}</span>
                  <button type="button" className="underline hover:no-underline" onClick={() => unwatch(w.url)} aria-label={`Stop watching ${w.url}`}>
                    {tr("Remove")}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="min-w-0">
        <SectionTitle>{t("dash.history")}</SectionTitle>
        {activity.length === 0 ? (
          <p className="py-3 text-muted-foreground">{t("dash.historyEmpty")}</p>
        ) : (
          <>
            <ul className="divide-y divide-border">
              {activity.slice(0, 20).map((a) => (
                <li key={`${a.tool}-${a.subject}`} className="py-3">
                  <Link to={a.id && openable.has(a.id) ? `/saved/${a.id}` : a.tool === "website" && a.subject.length < 60 ? `${TOOL_PATH.website}?url=${encodeURIComponent(a.subject)}` : TOOL_PATH[a.tool]} className="block truncate underline hover:no-underline">
                    {a.subject}
                  </Link>
                  <p className="text-sm text-muted-foreground">
                    {tr(TOOL_NAME[a.tool])}, {new Date(a.checkedAt).toLocaleDateString(locale)}: <span className={VERDICT_TONE[a.verdict] ?? ""}>{tr(a.verdictLabel)}</span>
                  </p>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="mt-2 underline hover:no-underline"
              onClick={() => {
                clearActivity();
                setActivity([]);
              }}
            >
              {t("dash.clear")}
            </button>
          </>
        )}
      </section>
      </div>
    </PageShell>
  );
};

export default Dashboard;
