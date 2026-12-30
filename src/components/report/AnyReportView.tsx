import { Suspense } from "react";
import { Working } from "@/components/ui/working";
import type { AnyReport, MessageReport, NewsReport, ReviewReport, ScanReport, ShareTool } from "@/lib/scan/client";
import { lazyPage } from "@/lib/lazy-page";

const ScanReportView = lazyPage(() => import("@/components/scan/ScanReportView").then((m) => ({ default: m.ScanReportView })));
const NewsReportView = lazyPage(() => import("@/components/scan/NewsCheck").then((m) => ({ default: m.NewsReportView })));
const ReviewReportView = lazyPage(() => import("@/components/scan/ReviewCheck").then((m) => ({ default: m.ReviewReportView })));
const MessageReportView = lazyPage(() => import("@/components/scan/MessageCheck").then((m) => ({ default: m.MessageReportView })));

/** A finished report from any of the checks: one someone shared, or one saved on this device. */
export function AnyReportView({ tool, report, shared }: { tool: ShareTool; report: AnyReport; shared?: boolean }) {
  return (
    <Suspense fallback={<Working />}>
      {tool === "website" && <ScanReportView report={report as ScanReport} shared={shared} />}
      {tool === "news" && <NewsReportView report={report as NewsReport} shared={shared} />}
      {tool === "reviews" && <ReviewReportView report={report as ReviewReport} shared={shared} />}
      {tool === "message" && <MessageReportView report={report as MessageReport} shared={shared} />}
    </Suspense>
  );
}
