import { useState } from "react";
import { Button } from "@/components/ui/button";
import { HELPLINES } from "@/lib/company";
import { useLanguage } from "@/lib/i18n";
import type { Advisory } from "../../../supabase/functions/_shared/scan/types.ts";
import { shareReport, SITE_URL, type ShareTool } from "@/lib/scan/client";
import { useReportText } from "@/lib/report/use-report-text";

const SERVICE_STATUS = {
  answered: "answered",
  failed: "didn't answer",
  not_set_up: "not set up",
} as const;

/** One line showing which outside sources answered during this check. */
export function ServicesLine({ services }: { services?: Array<{ name: string; status: keyof typeof SERVICE_STATUS }> }) {
  const tr = useReportText();
  if (!services?.length) return null;
  const groups = (Object.keys(SERVICE_STATUS) as Array<keyof typeof SERVICE_STATUS>)
    .map((status) => ({ status, names: services.filter((s) => s.status === status).map((s) => s.name) }))
    .filter((g) => g.names.length);
  return <p className="text-sm text-muted-foreground">{tr("Outside sources:")} {groups.map((g) => `${g.names.join(", ")} (${tr(SERVICE_STATUS[g.status])})`).join("; ")}.</p>;
}

/** Google's credit and explanations, shown with every warning based on its threat lists. */
export function AdvisoryLine({ advisory }: { advisory?: Advisory }) {
  if (!advisory) return null;
  const links = [{ label: advisory.text, url: advisory.url }, ...advisory.learnMore];
  return (
    <p className="mt-1 text-sm">
      {links.map((link, i) => (
        <span key={link.label}>
          {i > 0 && ", "}
          <a href={link.url} target="_blank" rel="noreferrer noopener" className="underline hover:no-underline">
            {link.label}
          </a>
        </span>
      ))}
    </p>
  );
}

/** Where to go after a scam. Shown with dangerous and suspicious results. */
export function HelpBox({ show = true }: { show?: boolean }) {
  const { t } = useLanguage();
  const tr = useReportText();
  if (!show) return null;
  return (
    <div className="rounded-bubble bg-destructive/10 p-5 sm:p-6">
      <p className="font-display text-xl font-bold">{t("help.title")}</p>
      <p className="mt-1">{t("help.body")}</p>
      <div className="mt-4 flex flex-wrap gap-2 print:hidden">
        <Button asChild size="sm" variant="destructive">
          <a href={`tel:${HELPLINES.phone}`}>{tr(`Call ${HELPLINES.phone}`)}</a>
        </Button>
        <Button asChild size="sm" variant="outline">
          <a href={HELPLINES.cybercrime} target="_blank" rel="noreferrer noopener">
            {t("help.report")}
          </a>
        </Button>
        <Button asChild size="sm" variant="outline" className="h-auto min-h-10 whitespace-normal py-1.5">
          <a href={HELPLINES.chakshu} target="_blank" rel="noreferrer noopener">
            {t("help.chakshu")}
          </a>
        </Button>
      </div>
    </div>
  );
}

/** Text for WhatsApp: verdict, what it was about, and the link. Exported for tests. */
export function shareText(verdictLabel: string, subject: string, headline: string, link: string | null) {
  const safeSubject = subject.replace(/\./g, "[.]").slice(0, 120);
  return [`Trustek Shield check: *${verdictLabel}*`, safeSubject && `For: ${safeSubject}`, headline, link && `Full report: ${link}`, "Check anything suspicious yourself: " + SITE_URL]
    .filter(Boolean)
    .join("\n");
}

/** Share a report: makes a link (once), then copy, WhatsApp or the phone's share menu. */
export function ShareBar({ tool, report, verdictLabel, subject, headline }: { tool: ShareTool; report: { signature?: string }; verdictLabel: string; subject: string; headline: string }) {
  const { t } = useLanguage();
  const tr = useReportText();
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ensureLink = async () => {
    if (link) return link;
    setBusy(true);
    setError(null);
    try {
      const { id } = await shareReport(tool, report);
      const url = `${SITE_URL}/r/${id}`;
      setLink(url);
      return url;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't make a link.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    const url = await ensureLink();
    if (!url) return;
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };
  const whatsapp = async () => {
    // Open the window first so pop-up blockers allow it, then fill in the address once the link exists.
    const win = window.open("", "_blank");
    if (win) win.opener = null;
    const url = await ensureLink();
    const text = encodeURIComponent(shareText(verdictLabel, subject, headline, url));
    const target = `https://wa.me/?text=${text}`;
    if (win) win.location.href = target;
    else window.open(target, "_blank", "noopener");
  };
  const native = async () => {
    const url = await ensureLink();
    if (url && navigator.share) await navigator.share({ title: "Trustek Shield report", text: shareText(verdictLabel, subject, headline, null), url }).catch(() => undefined);
  };

  if (!report.signature) return null;
  return (
    <div className="space-y-2 print:hidden">
      <p className="text-sm font-semibold">{t("share.title")}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => void whatsapp()} disabled={busy}>
          {t("share.whatsapp")}
        </Button>
        <Button variant="outline" size="sm" onClick={() => void copy()} disabled={busy}>
          {busy ? t("share.making") : copied ? t("share.copied") : t("share.link")}
        </Button>
        {typeof navigator !== "undefined" && "share" in navigator && (
          <Button variant="outline" size="sm" onClick={() => void native()} disabled={busy}>
            {tr("Share…")}
          </Button>
        )}
      </div>
      {link && <p className="break-all text-sm text-muted-foreground">{link}</p>}
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    </div>
  );
}
