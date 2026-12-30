import { Suspense } from "react";
import { useSearchParams } from "react-router-dom";
import { Working } from "@/components/ui/working";
import { ChecksAside } from "@/components/layout/ChecksAside";
import { PageShell } from "@/components/layout/PageShell";
import { lazyPage } from "@/lib/lazy-page";

const WebsiteCheck = lazyPage(() => import("@/components/scan/WebsiteCheck").then((m) => ({ default: m.WebsiteCheck })));

/** Public Website check: where the "Verify with Trustek" badge and shared links lead. Always runs a fresh check. */
export default function PublicCheck() {
  const [params] = useSearchParams();
  const url = params.get("url") ?? "";
  return (
    <PageShell
      title="Website check"
      heading="Website check"
      intro={<p>{url ? "A fresh check, run just now. A badge on a website only means you can verify it here; it is not a promise that the site is safe." : "Check a link before you log in or pay."}</p>}
      aside={<ChecksAside current="website-scanner" />}
    >
      <Suspense fallback={<Working />}>
        <WebsiteCheck initialUrl={url} />
      </Suspense>
    </PageShell>
  );
}
