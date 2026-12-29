import { useEffect, useState } from "react";
import { useLanguage } from "@/lib/i18n";

type Translate = (text: string) => string;

const asWritten: Translate = (text) => text;
let hindi: Translate | null = null;

/** Turns report text, which the checks write in English, into the chosen language. The Hindi loads only when it's needed. */
export function useReportText(): Translate {
  const { lang } = useLanguage();
  const [, setReady] = useState(hindi !== null);
  useEffect(() => {
    if (lang !== "hi" || hindi) return;
    let open = true;
    import("./hindi").then(
      (m) => {
        hindi = m.hindi;
        if (open) setReady(true);
      },
      () => undefined, // Offline: the report stays in English.
    );
    return () => {
      open = false;
    };
  }, [lang]);
  return lang === "hi" && hindi ? hindi : asWritten;
}

/** For dates and times: Hindi month names, or whatever the device uses. */
export function useLocale(): string | undefined {
  return useLanguage().lang === "hi" ? "hi-IN" : undefined;
}
