import { Link } from "react-router-dom";
import { COMPANY } from "@/lib/company";
import { useLanguage, type StringKey } from "@/lib/i18n";

const LINKS: Array<[string, StringKey]> = [
  ["/about", "footer.about"],
  ["/how-we-check", "footer.how"],
  ["/accuracy", "footer.accuracy"],
  ["/alerts", "nav.alerts"],
  ["/privacy", "footer.privacy"],
  ["/terms", "footer.terms"],
  ["/security", "footer.security"],
  ["/developers", "footer.developers"],
  ["/business", "footer.business"],
  ["/appeal", "footer.appeal"],
  ["/report-number", "footer.reportNumber"],
];

export function SiteFooter() {
  const { t } = useLanguage();
  return (
    <footer className="border-t border-border print:hidden">
      <div className="container mx-auto space-y-6 px-4 py-10 text-sm text-muted-foreground">
        <ul className="flex flex-wrap gap-x-5 gap-y-2">
          {LINKS.map(([to, key]) => (
            <li key={to}>
              <Link to={to} className="hover:text-foreground">
                {t(key)}
              </Link>
            </li>
          ))}
          {COMPANY.statusPage && (
            <li>
              <a href={COMPANY.statusPage} className="hover:text-foreground" target="_blank" rel="noreferrer noopener">
                Status
              </a>
            </li>
          )}
        </ul>
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
          <p>
            &copy; {new Date().getFullYear()} {COMPANY.name}
            {COMPANY.udyam && <> · Udyam {COMPANY.udyam}</>}
            {COMPANY.dpiit && <> · DPIIT {COMPANY.dpiit}</>}
            {COMPANY.email && (
              <>
                {" "}
                · <a href={`mailto:${COMPANY.email}`} className="hover:text-foreground">{COMPANY.email}</a>
              </>
            )}
          </p>
          <p className="font-medium text-foreground">{t("footer.helpline")}</p>
        </div>
      </div>
    </footer>
  );
}
