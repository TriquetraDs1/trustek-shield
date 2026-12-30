import { Link } from "react-router-dom";
import { HELPLINES } from "@/lib/company";
import { useLanguage } from "@/lib/i18n";
import { tools } from "@/lib/tools";

/** Beside a check: the other checks, and the helpline for people who already paid. */
export function ChecksAside({ current }: { current: string }) {
  const { t, lang } = useLanguage();
  return (
    <div className="grid gap-10 sm:grid-cols-2 lg:sticky lg:top-8 lg:grid-cols-1">
      <nav aria-label={t("aside.others")}>
        <h2 className="text-xl font-bold">{t("aside.others")}</h2>
        <ul className="mt-2 divide-y divide-border border-y border-border">
          {tools
            .filter((tool) => tool.slug !== current)
            .map((tool) => (
              <li key={tool.slug}>
                <Link to={`/tools/${tool.slug}`} className="block py-3 font-semibold text-primary hover:underline hover:underline-offset-4">
                  {lang === "hi" ? tool.titleHi : tool.title}
                </Link>
              </li>
            ))}
        </ul>
      </nav>
      <div>
        <p className="text-xl font-bold font-display">{t("footer.lost")}</p>
        <a href={`tel:${HELPLINES.phone}`} className="mt-1 inline-block font-display text-5xl font-extrabold text-primary hover:underline">
          {HELPLINES.phone}
        </a>
        <p className="mt-1 text-muted-foreground">{t("footer.helpline")}</p>
      </div>
    </div>
  );
}
