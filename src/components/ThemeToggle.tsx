import { useTheme } from "@/components/ThemeProvider";
import { useLanguage } from "@/lib/i18n";

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const { t } = useLanguage();
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);

  return (
    <button type="button" onClick={() => setTheme(dark ? "light" : "dark")} className="underline underline-offset-4 hover:no-underline">
      {t(dark ? "theme.light" : "theme.dark")}
    </button>
  );
}
