import { Suspense } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { ChecksAside } from "@/components/layout/ChecksAside";
import { PageShell } from "@/components/layout/PageShell";
import { Working } from "@/components/ui/working";
import { useLanguage } from "@/lib/i18n";
import { getTool } from "@/lib/tools";
import NotFound from "@/pages/NotFound";
import { lazyPage } from "@/lib/lazy-page";

// Loaded only when someone opens a check, so the home page stays small.
const CHECKS: Record<string, React.LazyExoticComponent<(props: { initialUrl?: string }) => JSX.Element>> = {
  "website-scanner": lazyPage(() => import("@/components/scan/WebsiteCheck").then((m) => ({ default: m.WebsiteCheck }))),
  "fake-news": lazyPage(() => import("@/components/scan/NewsCheck").then((m) => ({ default: m.NewsCheck }))),
  "review-analyzer": lazyPage(() => import("@/components/scan/ReviewCheck").then((m) => ({ default: m.ReviewCheck }))),
  "message-check": lazyPage(() => import("@/components/scan/MessageCheck").then((m) => ({ default: m.MessageCheck }))),
};

export default function ToolPage() {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const { lang } = useLanguage();
  const tool = getTool(slug);
  if (!tool || !CHECKS[tool.slug]) return <NotFound />;

  return (
    <PageShell title={tool.title} heading={lang === "hi" ? tool.titleHi : tool.title} intro={<p>{lang === "hi" ? tool.descriptionHi : tool.description}</p>} aside={<ChecksAside current={tool.slug} />}>
      <Suspense fallback={<Working />}>
        <CheckFor key={tool.slug} slug={tool.slug} initialUrl={tool.slug === "website-scanner" ? (params.get("url") ?? undefined) : undefined} />
      </Suspense>
    </PageShell>
  );
}

/** Shows the check for one tool. The checks are made once, above, not on each render. */
function CheckFor({ slug, initialUrl }: { slug: string; initialUrl?: string }) {
  const Check = CHECKS[slug];
  return <Check initialUrl={initialUrl} />;
}
