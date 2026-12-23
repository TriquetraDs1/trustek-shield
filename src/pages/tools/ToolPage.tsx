import { lazy, Suspense } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { PageShell } from "@/components/layout/PageShell";
import { Working } from "@/components/ui/working";
import { useLanguage } from "@/lib/i18n";
import { getTool } from "@/lib/tools";
import NotFound from "@/pages/NotFound";

// Loaded only when someone opens a check, so the home page stays small.
const CHECKS: Record<string, React.LazyExoticComponent<(props: { initialUrl?: string }) => JSX.Element>> = {
  "website-scanner": lazy(() => import("@/components/scan/WebsiteCheck").then((m) => ({ default: m.WebsiteCheck }))),
  "fake-news": lazy(() => import("@/components/scan/NewsCheck").then((m) => ({ default: m.NewsCheck }))),
  "review-analyzer": lazy(() => import("@/components/scan/ReviewCheck").then((m) => ({ default: m.ReviewCheck }))),
  "message-check": lazy(() => import("@/components/scan/MessageCheck").then((m) => ({ default: m.MessageCheck }))),
};

export default function ToolPage() {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const { lang } = useLanguage();
  const tool = getTool(slug);
  const Check = tool && CHECKS[tool.slug];
  if (!tool || !Check) return <NotFound />;

  return (
    <PageShell title={tool.title}>
      <h1>{lang === "hi" ? tool.titleHi : tool.title}</h1>
      <p className="mb-8 mt-2 print:hidden">{lang === "hi" ? tool.descriptionHi : tool.description}</p>
      <Suspense fallback={<Working />}>
        <Check key={tool.slug} initialUrl={tool.slug === "website-scanner" ? (params.get("url") ?? undefined) : undefined} />
      </Suspense>
    </PageShell>
  );
}
