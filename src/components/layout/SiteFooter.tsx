import { Link } from "react-router-dom";
import { ThemeToggle } from "@/components/ThemeToggle";
import { COMPANY, HELPLINES } from "@/lib/company";
import { useLanguage, type StringKey } from "@/lib/i18n";

const GROUPS: Array<{ title: StringKey; links: Array<[string, StringKey]> }> = [
  {
    title: "footer.groupAbout",
    links: [
      ["/about", "footer.about"],
      ["/how-we-check", "footer.how"],
      ["/accuracy", "footer.accuracy"],
      ["/dashboard", "footer.saved"],
    ],
  },
  {
    title: "footer.groupReport",
    links: [
      ["/report-number", "footer.reportNumber"],
      ["/appeal", "footer.appeal"],
      ["/business", "footer.business"],
      ["/developers", "footer.developers"],
    ],
  },
  {
    title: "footer.groupLegal",
    links: [
      ["/privacy", "footer.privacy"],
      ["/terms", "footer.terms"],
      ["/security", "footer.security"],
    ],
  },
];

export function SiteFooter() {
  const { t } = useLanguage();
  const details = [COMPANY.udyam && `Udyam ${COMPANY.udyam}`, COMPANY.dpiit && `DPIIT ${COMPANY.dpiit}`].filter(Boolean);
  return (
    <footer className="mt-16 border-t border-border bg-muted print:hidden">
      <div className="container grid gap-x-8 gap-y-8 px-4 py-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <p className="font-semibold">{t("footer.lost")}</p>
          <a href={`tel:${HELPLINES.phone}`} className="font-display text-4xl font-extrabold text-primary">
            {HELPLINES.phone}
          </a>
          <p className="max-w-[17rem] text-muted-foreground">{t("footer.helpline")}</p>
        </div>
        {GROUPS.map((group) => (
          <div key={group.title}>
            <p className="font-semibold">{t(group.title)}</p>
            <ul className="mt-1">
              {group.links.map(([to, key]) => (
                <li key={to}>
                  <Link to={to} className="inline-block py-1 text-muted-foreground hover:text-foreground hover:underline">
                    {t(key)}
                  </Link>
                </li>
              ))}
              {group.title === "footer.groupAbout" && COMPANY.statusPage && (
                <li>
                  <a href={COMPANY.statusPage} className="inline-block py-1 text-muted-foreground hover:text-foreground hover:underline" target="_blank" rel="noreferrer noopener">
                    Status
                  </a>
                </li>
              )}
            </ul>
          </div>
        ))}
      </div>
      <div className="container flex flex-wrap justify-between gap-x-8 gap-y-2 px-4 pb-8 text-sm text-muted-foreground sm:px-6">
        <p>
          &copy; {new Date().getFullYear()} {[COMPANY.name, ...details].join(", ")}
          {COMPANY.email && (
            <>
              {". "}
              <a href={`mailto:${COMPANY.email}`} className="underline hover:no-underline">
                {COMPANY.email}
              </a>
            </>
          )}
        </p>
        <ThemeToggle />
      </div>
    </footer>
  );
}
