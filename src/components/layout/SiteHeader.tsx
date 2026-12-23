import { Link, NavLink } from "react-router-dom";
import { LanguageToggle, useLanguage, type StringKey } from "@/lib/i18n";

const LINKS: Array<[string, StringKey]> = [
  ["/tools/message-check", "nav.message"],
  ["/tools/website-scanner", "nav.website"],
  ["/tools/fake-news", "nav.news"],
  ["/tools/review-analyzer", "nav.reviews"],
  ["/alerts", "nav.alerts"],
];

export function SiteHeader() {
  const { t } = useLanguage();
  return (
    <header className="border-b border-border print:hidden">
      <div className="container flex flex-wrap items-center gap-x-8 px-4 sm:px-6">
        <Link to="/" className="py-3 font-display text-2xl font-extrabold text-primary">
          Trustek Shield
        </Link>
        <div className="ml-auto md:order-last">
          <LanguageToggle />
        </div>
        <nav className="-mx-2 flex w-full flex-wrap md:w-auto" aria-label={t("nav.checks")}>
          {LINKS.map(([to, key]) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) => `border-b-4 px-2 pb-1.5 pt-2 md:pb-3 md:pt-4 ${isActive ? "border-marigold font-semibold" : "border-transparent hover:border-border"}`}
            >
              {t(key)}
            </NavLink>
          ))}
        </nav>
      </div>
    </header>
  );
}
