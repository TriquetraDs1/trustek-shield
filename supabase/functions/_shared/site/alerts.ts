import { SCAM_TYPES } from "../message/scamtypes.ts";
import { isOfficial } from "../scan/checks/lookalike.ts";
import type { BlockEntry, ScamStat } from "../store.ts";

export interface AlertsPayload {
  updatedAt: string;
  trends: Array<{ id: string; label: string; advice: string; thisWeek: number; lastWeek: number }>;
  domains: Array<{ domain: string; reason: string | null; firstSeen: string }>;
}

/**
 * Whether this check is a try, not a message someone received: our own tests send { test: true }, and the
 * examples on the site use addresses under .example, which can't exist.
 */
export const isTrial = (body: Record<string, unknown>): boolean => body.test === true || (typeof body.text === "string" && /[a-z0-9]\.example\b/i.test(body.text));

/** "sbi-kyc.top" -> "sbi-kyc[.]top", so the alerts page never shows a clickable scam address. */
export const defang = (domain: string) => domain.replace(/\./g, "[.]");

/**
 * Weekly scam trends from message-check counts, plus new scam domains. Only reviewed ones are published:
 * the certificate watch matches names, and most of its first finds were FedEx's and LinkedIn's own sites.
 */
export function buildAlerts(stats: ScamStat[], blocklist: BlockEntry[], now = new Date()): AlertsPayload {
  const day = (offset: number) => new Date(now.getTime() - offset * 864e5).toISOString().slice(0, 10);
  const weekStart = day(7);
  const lastWeekStart = day(14);
  const trends = SCAM_TYPES.map((type) => {
    const rows = stats.filter((s) => s.category === type.id);
    return {
      id: type.id,
      label: type.label,
      advice: type.advice,
      thisWeek: rows.filter((r) => r.day > weekStart).reduce((n, r) => n + r.hits, 0),
      lastWeek: rows.filter((r) => r.day > lastWeekStart && r.day <= weekStart).reduce((n, r) => n + r.hits, 0),
    };
  })
    .filter((t) => t.thisWeek + t.lastWeek > 0)
    .sort((a, b) => b.thisWeek - a.thisWeek);
  const domains = blocklist
    .filter((e) => e.status === "confirmed" && !isOfficial(e.domain))
    .slice(0, 50)
    .map((e) => ({ domain: defang(e.domain), reason: e.reason, firstSeen: e.first_seen.slice(0, 10) }));
  return { updatedAt: now.toISOString(), trends, domains };
}
