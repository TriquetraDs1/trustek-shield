import type { Store } from "../../store.ts";
import type { Signal } from "../types.ts";
import { isOfficial } from "./lookalike.ts";

const base = { id: "community", category: "reputation" as const, label: "Trustek blocklist and reports" };

/** Look the site up in Trustek's own blocklist: reviewed entries, certificate-log finds and user reports. */
export async function communitySignal(store: Store | undefined, hostname: string, domain: string | null): Promise<Signal> {
  if (!store) return { ...base, status: "skipped", summary: "Not set up yet: connect the database on the server." };
  const entries = await store.blocklist([...new Set([hostname, domain].filter((d): d is string => Boolean(d)))]);
  const confirmed = entries.find((e) => e.status === "confirmed");
  if (confirmed) {
    return {
      ...base,
      status: "danger",
      weight: 95,
      summary: `On Trustek's blocklist after review${confirmed.reason ? `: ${confirmed.reason}` : "."}`,
      details: { since: confirmed.first_seen.slice(0, 10), foundBy: SOURCE_LABEL[confirmed.source] },
    };
  }
  const pending = entries.filter((e) => e.status === "pending");
  const reporters = Math.max(0, ...pending.map((e) => e.reporters));
  const safeVotes = Math.max(0, ...pending.map((e) => e.safe_votes ?? 0));
  // The watch only compares names, so its finds don't count for a site since confirmed as the brand's own.
  const fromCtLog = isOfficial(domain) ? undefined : pending.find((e) => e.source === "ct_log");
  if (reporters >= 3 && reporters > safeVotes * 2) {
    return { ...base, status: "warning", weight: 30, summary: `${reporters} people reported this site as a scam in the last 30 days. Not reviewed yet.` };
  }
  if (fromCtLog) {
    return {
      ...base,
      status: "warning",
      weight: 25,
      summary: `Spotted by our certificate-log watch as a new lookalike domain${fromCtLog.reason ? ` (${fromCtLog.reason})` : ""}. Not reviewed yet.`,
      details: { firstSeen: fromCtLog.first_seen.slice(0, 10), foundBy: SOURCE_LABEL.ct_log },
    };
  }
  if (reporters > 0) {
    return { ...base, status: "info", weight: 5, summary: `${reporters} ${reporters === 1 ? "person has" : "people have"} reported this site. Not reviewed yet.` };
  }
  if (entries.some((e) => e.status === "rejected")) {
    return { ...base, status: "ok", summary: "Reported before, but reviewed and found not to be a scam." };
  }
  return { ...base, status: "ok", summary: "Not on Trustek's blocklist, and nobody has reported it." };
}

const SOURCE_LABEL = { community: "user reports", ct_log: "certificate-log watch", manual: "Trustek review" } as const;
