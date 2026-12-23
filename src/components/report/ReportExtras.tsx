import { useState } from "react";
import { Check, Copy, Loader2, MessageCircle, PhoneCall, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HELPLINES } from "@/lib/company";
import { useLanguage } from "@/lib/i18n";
import type { Advisory } from "../../../supabase/functions/_shared/scan/types.ts";
import { shareReport, SITE_URL, type ShareTool } from "@/lib/scan/client";

const SERVICE_STATUS = {
  answered: { mark: "✓", className: "text-emerald-700 dark:text-emerald-400", label: "answered" },
  failed: { mark: "✗", className: "text-destructive dark:text-red-400", label: "didn't answer" },
  not_set_up: { mark: "–", className: "text-muted-foreground", label: "not set up" },
} as const;

/** One line showing which outside sources answered during this check. */
export function ServicesLine({ services }: { services?: Array<{ name: string; status: keyof typeof SERVICE_STATUS }> }) {
  if (!services?.length) return null;
  return (
    <p className="text-xs text-muted-foreground">
      Sources:{" "}
      {services.map((s, i) => {
        const style = SERVICE_STATUS[s.status];
        return (
          <span key={s.name} title={style.label}>
            {i > 0 && " · "}
            {s.name} <span className={style.className} aria-label={style.label}>{style.mark}</span>
          </span>
        );
      })}
    </p>
  );
}

/** Google's credit and explanations, shown with every warning based on its threat lists. */
export function AdvisoryLine({ advisory }: { advisory?: Advisory }) {
  if (!advisory) return null;
  const links = [{ label: advisory.text, url: advisory.url }, ...advisory.learnMore];
  return (
    <p className="mt-1 text-xs text-muted-foreground">
      {links.map((link, i) => (
        <span key={link.label}>
          {i > 0 && " · "}
          <a href={link.url} target="_blank" rel="noreferrer noopener" className="underline hover:text-foreground">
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
  if (!show) return null;
  return (
    <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
      <p className="flex items-center gap-2 font-semibold">
        <PhoneCall className="h-4 w-4 text-destructive" /> {t("help.title")}
      </p>
      <p className="mt-1 text-muted-foreground">{t("help.body")}</p>
      <div className="mt-3 flex flex-wrap gap-2 print:hidden">
        <Button asChild size="sm" variant="destructive">
          <a href={`tel:${HELPLINES.phone}`}>Call {HELPLINES.phone}</a>
        </Button>
        <Button asChild size="sm" variant="outline">
          <a href={HELPLINES.cybercrime} target="_blank" rel="noreferrer noopener">
            {t("help.report")}
          </a>
        </Button>
        <Button asChild size="sm" variant="outline" className="h-auto min-h-9 whitespace-normal py-1.5">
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
      <p className="text-sm font-medium">{t("share.title")}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => void whatsapp()} disabled={busy}>
          <MessageCircle className="mr-2 h-4 w-4" /> {t("share.whatsapp")}
        </Button>
        <Button variant="outline" size="sm" onClick={() => void copy()} disabled={busy}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
          {busy ? t("share.making") : copied ? t("share.copied") : t("share.link")}
        </Button>
        {typeof navigator !== "undefined" && "share" in navigator && (
          <Button variant="outline" size="sm" onClick={() => void native()} disabled={busy}>
            <Share2 className="mr-2 h-4 w-4" /> Share…
          </Button>
        )}
      </div>
      {link && <p className="break-all font-mono text-xs text-muted-foreground">{link}</p>}
      {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
    </div>
  );
}
