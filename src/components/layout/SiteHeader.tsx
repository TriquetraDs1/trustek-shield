import { Link } from "react-router-dom";
import { Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ThemeToggle";
import { LanguageToggle, useLanguage } from "@/lib/i18n";

export function SiteHeader() {
  const { t } = useLanguage();
  return (
    <header className="border-b border-border print:hidden">
      <nav className="container mx-auto flex items-center justify-between gap-2 px-4 py-4">
        <Link to="/" className="flex items-center gap-2 font-semibold">
          <Shield className="h-5 w-5 text-primary" />
          Trustek Shield
        </Link>
        <div className="flex items-center gap-1 sm:gap-2">
          <Link to="/simple" className="hidden px-2 text-sm text-muted-foreground hover:text-foreground md:inline">
            {t("nav.simple")}
          </Link>
          <Link to="/alerts" className="hidden px-2 text-sm text-muted-foreground hover:text-foreground md:inline">
            {t("nav.alerts")}
          </Link>
          <LanguageToggle />
          <ThemeToggle />
          <Button size="sm" asChild>
            <Link to="/dashboard">{t("nav.dashboard")}</Link>
          </Button>
        </div>
      </nav>
    </header>
  );
}
