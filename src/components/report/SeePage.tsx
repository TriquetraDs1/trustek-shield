import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useReportText } from "@/lib/report/use-report-text";
import { getPicture, type ScanReport } from "@/lib/scan/client";

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
};

/**
 * A picture of the page as a phone shows it, so nobody has to open a suspicious link to see what it is.
 * Taken only when someone asks: the free browser time is small, and the picture isn't kept anywhere.
 */
export function SeePage({ report }: { report?: ScanReport }) {
  const tr = useReportText();
  const [state, setState] = useState<"idle" | "loading" | { error: string } | { picture: string; host: string }>("idle");
  // A name that isn't in DNS has no page to show.
  if (!report?.canPicture || report.signals.some((s) => s.id === "dns-resolves" && s.status === "warning")) return null;

  const take = async () => {
    setState("loading");
    try {
      const { picture, finalUrl } = await getPicture(report.url);
      setState({ picture: `data:image/jpeg;base64,${picture}`, host: hostOf(finalUrl) || report.hostname });
    } catch (error) {
      setState({ error: error instanceof Error ? error.message : "We couldn't take a picture of this site." });
    }
  };

  if (typeof state === "object" && "picture" in state) {
    return (
      <figure className="mt-4 break-inside-avoid">
        <img src={state.picture} alt={tr(`Picture of ${state.host}`)} width={390} height={780} className="h-auto w-60 max-w-full border-2 border-foreground" />
        <figcaption className="mt-2 max-w-prose text-sm text-muted-foreground">
          {tr(`This is only a picture of ${state.host}, taken just now the way a phone shows it.`)} {tr("A scam page can look exactly like the real one, so go by the address and not by the looks.")}
        </figcaption>
      </figure>
    );
  }
  return (
    <div className="mt-4 print:hidden">
      <Button variant="outline" disabled={state === "loading"} onClick={() => void take()}>
        {tr(state === "loading" ? "Taking the picture…" : "See the page without opening it")}
      </Button>
      <p className="mt-1.5 text-sm text-muted-foreground" role="status">
        {state === "loading"
          ? tr("This can take 20 seconds.")
          : typeof state === "object"
            ? tr(state.error)
            : tr("We open it in a browser in the cloud and show you a picture. Nothing opens on your device.")}
      </p>
    </div>
  );
}
