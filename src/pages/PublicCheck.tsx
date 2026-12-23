import { lazy, Suspense } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";

const WebsiteCheck = lazy(() => import("@/components/scan/WebsiteCheck").then((m) => ({ default: m.WebsiteCheck })));

/** Public Website check: where the "Verify with Trustek" badge and shared links lead. Always runs a fresh check. */
export default function PublicCheck() {
  const [params] = useSearchParams();
  const url = params.get("url") ?? "";
  return (
    <PageShell title="Website check">
      <h1 className="text-2xl font-semibold tracking-tight">Website check</h1>
      <p className="mb-8 mt-1 text-muted-foreground">
        {url ? "A fresh check, run just now. A badge on a website only means you can verify it here; it is not a promise that the site is safe." : "Check a link before you log in or pay."}
      </p>
      <Suspense fallback={<Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />}>
        <WebsiteCheck initialUrl={url} />
      </Suspense>
    </PageShell>
  );
}
