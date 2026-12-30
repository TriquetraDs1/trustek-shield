import { Link, NavLink } from "react-router-dom";
import { cn } from "@/lib/utils";
import { LanguageToggle, useLanguage, type StringKey } from "@/lib/i18n";

const LINKS: Array<[string, StringKey]> = [
  ["/tools/message-check", "nav.message"],
  ["/tools/website-scanner", "nav.website"],
  ["/alerts", "nav.alerts"],
  ["/tools/fake-news", "nav.news"],
  ["/tools/review-analyzer", "nav.reviews"],
];

/** On the home page the header sits on the opening colour, so the two read as one. */
export function SiteHeader({ home = false }: { home?: boolean }) {
  const { t } = useLanguage();
  return (
    <header className={cn("site-header print:hidden", home ? "bg-hero text-hero-foreground" : "border-b border-border")}>
      <div className="container flex flex-wrap items-center gap-x-8 px-4 pt-1 sm:px-6 md:py-2">
        <Link to="/" className={cn("py-3 font-display text-[1.65rem] font-extrabold leading-none tracking-[-0.01em]", home ? "text-hero-title" : "text-foreground")}>
          Trustek Shield
        </Link>
        <div className="ml-auto md:order-last">
          <LanguageToggle />
        </div>
        <nav className="-mx-2 flex w-full flex-wrap md:w-auto md:gap-x-2" aria-label={t("nav.checks")}>
          {LINKS.map(([to, key]) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) => cn("px-2 py-2.5 underline-offset-8 hover:underline", isActive && "font-semibold underline decoration-marigold decoration-4")}
            >
              {t(key)}
            </NavLink>
          ))}
        </nav>
      </div>
    </header>
  );
}
