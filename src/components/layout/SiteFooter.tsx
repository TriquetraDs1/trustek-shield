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
    <footer className="bg-band text-band-foreground print:hidden">
      <div className="container grid grid-cols-2 gap-x-8 gap-y-10 px-4 pb-14 pt-14 sm:px-6 sm:pt-20 lg:grid-cols-[2fr_1fr_1fr_1fr]">
        <div className="col-span-2 lg:col-span-1">
          <p className="text-xl font-semibold">{t("footer.lost")}</p>
          <a href={`tel:${HELPLINES.phone}`} className="my-1 inline-block font-display text-7xl font-extrabold leading-none text-marigold hover:underline sm:text-8xl">
            {HELPLINES.phone}
          </a>
          <p className="max-w-xs text-band-foreground/80">{t("footer.helpline")}</p>
        </div>
        {GROUPS.map((group) => (
          <div key={group.title}>
            <p className="font-semibold">{t(group.title)}</p>
            <ul className="mt-1">
              {group.links.map(([to, key]) => (
                <li key={to}>
                  <Link to={to} className="inline-block py-1.5 text-band-foreground/80 hover:text-band-foreground hover:underline">
                    {t(key)}
                  </Link>
                </li>
              ))}
              {group.title === "footer.groupAbout" && COMPANY.statusPage && (
                <li>
                  <a href={COMPANY.statusPage} className="inline-block py-1.5 text-band-foreground/80 hover:text-band-foreground hover:underline" target="_blank" rel="noreferrer noopener">
                    Status
                  </a>
                </li>
              )}
            </ul>
          </div>
        ))}
      </div>
      <div className="container flex flex-wrap justify-between gap-x-8 gap-y-2 px-4 pb-8 text-band-foreground/80 sm:px-6">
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
