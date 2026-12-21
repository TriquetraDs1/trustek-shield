import { startTransition, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { AlertTriangle, ArrowRight, LogOut, Shield, Smartphone } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { tools } from '@/lib/tools';
import { LanguageToggle, useLanguage } from '@/lib/i18n';
import { clearActivity, loadActivity, loadWatchlist, recheckWatchlist, saveWatchlist, type ActivityEntry, type WatchEntry } from '@/lib/scan/client';

const TOOL_PATH: Record<ActivityEntry['tool'], string> = {
  website: '/tools/website-scanner',
  news: '/tools/fake-news',
  reviews: '/tools/review-analyzer',
  message: '/tools/message-check',
};
const VERDICT_TONE: Record<string, string> = {
  dangerous: 'text-destructive dark:text-red-400',
  suspicious: 'text-highlight',
  rated_false: 'text-destructive dark:text-red-400',
  job_scam: 'text-destructive dark:text-red-400',
  coordinated: 'text-highlight',
};

const Dashboard = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { t } = useLanguage();
  const [activity, setActivity] = useState<ActivityEntry[]>(loadActivity);
  const [watchlist, setWatchlist] = useState<WatchEntry[]>(loadWatchlist);
  const [rechecking, setRechecking] = useState(false);

  useEffect(() => {
    if (!loadWatchlist().some((w) => Date.now() - new Date(w.checkedAt).getTime() > 864e5)) return;
    setRechecking(true);
    recheckWatchlist()
      .then((list) => setWatchlist([...list]))
      .finally(() => setRechecking(false));
  }, []);

  const handleLogout = () => {
    // Log out and leave in the same update; otherwise the dashboard's login guard
    // sees the logged-out user first and redirects to /auth instead of home.
    startTransition(() => {
      logout();
      navigate('/');
    });
  };

  const unwatch = (url: string) => {
    const next = watchlist.filter((w) => w.url !== url);
    saveWatchlist(next);
    setWatchlist(next);
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b border-border">
        <div className="container mx-auto flex items-center justify-between px-4 py-4">
          <Link to="/" className="flex items-center gap-2 font-semibold">
            <Shield className="h-5 w-5 text-primary" />
            Trustek Shield
          </Link>
          <div className="flex items-center gap-2">
            <span className="hidden text-sm text-muted-foreground sm:inline">{user?.email}</span>
            <LanguageToggle />
            <ThemeToggle />
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              <LogOut className="mr-2 h-4 w-4" />
              Log out
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto max-w-4xl flex-1 px-4 py-12">
        <h1 className="text-3xl font-semibold tracking-tight">
          {t('dash.hi')} {user?.name}
        </h1>
        <p className="mt-2 text-muted-foreground">{t('dash.pick')}</p>

        <ul className="mt-10 divide-y divide-border rounded-lg border border-border bg-card">
          {tools.map((tool) => (
            <li key={tool.slug}>
              <Link
                to={`/tools/${tool.slug}`}
                className="group flex items-center gap-4 p-5 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
              >
                <tool.icon className={`h-5 w-5 shrink-0 ${tool.color}`} />
                <div className="flex-1">
                  <h2 className="font-medium">{tool.title}</h2>
                  <p className="text-sm text-muted-foreground">{tool.description}</p>
                </div>
                <span className="hidden rounded-full border border-primary/40 px-2 py-0.5 text-xs text-primary sm:inline">Beta</span>
                <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
              </Link>
            </li>
          ))}
          <li>
            <Link to="/simple" className="group flex items-center gap-4 p-5 transition-colors hover:bg-muted/50">
              <Smartphone className="h-5 w-5 shrink-0 text-highlight" />
              <div className="flex-1">
                <h2 className="font-medium">{t('nav.simple')}</h2>
                <p className="text-sm text-muted-foreground">One box for anything, big text, Hindi or English. Good for parents. Install it on a phone from the browser menu.</p>
              </div>
              <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </Link>
          </li>
        </ul>

        <section className="mt-12">
          <h2 className="border-b border-border pb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            {t('dash.watch')} {rechecking && <span className="font-normal normal-case">(rechecking…)</span>}
          </h2>
          {watchlist.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">{t('dash.watchEmpty')}</p>
          ) : (
            <ul className="divide-y divide-border">
              {watchlist.map((w) => (
                <li key={w.url} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                  <Link to={`/tools/website-scanner?url=${encodeURIComponent(w.url)}`} className="truncate font-mono hover:underline">
                    {w.url}
                  </Link>
                  <span className="flex items-center gap-3">
                    {w.changedFrom && (
                      <span className="inline-flex items-center gap-1 text-xs text-destructive dark:text-red-400">
                        <AlertTriangle className="h-3 w-3" /> {t('dash.changed')}
                      </span>
                    )}
                    <span className={`text-xs ${VERDICT_TONE[w.verdict] ?? 'text-muted-foreground'}`}>
                      {t(`verdict.${w.verdict}`)} · {new Date(w.checkedAt).toLocaleDateString()}
                    </span>
                    <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => unwatch(w.url)}>
                      Remove
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mt-12">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{t('dash.history')}</h2>
            {activity.length > 0 && (
              <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => { clearActivity(); setActivity([]); }}>
                {t('dash.clear')}
              </button>
            )}
          </div>
          {activity.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">{t('dash.historyEmpty')}</p>
          ) : (
            <ul className="divide-y divide-border">
              {activity.slice(0, 20).map((a) => (
                <li key={`${a.tool}-${a.subject}`} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                  <Link to={TOOL_PATH[a.tool]} className="min-w-0 flex-1 truncate hover:underline">
                    <span className="mr-2 text-xs uppercase text-muted-foreground">{a.tool}</span>
                    {a.subject}
                  </Link>
                  <span className={`text-xs ${VERDICT_TONE[a.verdict] ?? 'text-muted-foreground'}`}>
                    {a.verdictLabel} · {new Date(a.checkedAt).toLocaleDateString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
      <SiteFooter />
    </div>
  );
};

export default Dashboard;
