/**
 * The judge: what Trustek thinks of a site after each scan, and when to look again.
 * Fixed rules, no model. "Trusted" has to be earned and is lost at the first warning sign. It is a
 * count and a record, never a promise to a visitor: Website check still scans the site from scratch.
 */
import { isOfficial } from "../../../supabase/functions/_shared/scan/checks/lookalike.ts";
import { parseTarget } from "../../../supabase/functions/_shared/scan/url.ts";
import type { BlockStatus, SiteFacts, SiteScan, SiteStanding } from "../../../supabase/functions/_shared/store.ts";

const DAY = 86_400_000;
/** Clean scans have to be at least this far apart before a site can earn trust. */
const PROVING_DAYS = 7;
const GONE_AFTER = 3;

/** Endings given only to checked organisations: government, military, banks, universities and schools. */
const CHECKED_OWNER = /\.(gov|nic|mil|bank|ac|edu|res)\.in$/;
/** Popular for years, but not something to vouch for: betting and pirated films or apps. */
const NOT_VOUCHED = /casino|satta|matka|rummy|teen-?patti|lottery|lotto|jackpot|\bbet|bet\d|bet\b|betting|poker|gambl|torrent|movierulz|filmy|moviez|hdhub|tamilrockers|tamilmv|bolly4u|9xmovie|khatrimaza|vegamovies|\bmod-?apk|crack(ed)?-/;

export interface Scanned {
  host: string;
  /** Null when the site didn't answer. */
  scan: Pick<SiteScan, "verdict" | "http_status" | "signals"> | null;
  /** On Chrome's list of sites people in India visit, both now and a year ago. */
  longUsed: boolean;
}

export interface Judgement {
  standing: SiteStanding;
  clean_since: string | null;
  misses: number;
  next_check: string;
}

function canEarnTrust({ host, longUsed }: Scanned): "now" | "in time" | "no" {
  const target = parseTarget(host);
  // Anyone can publish on free hosting, however old or popular the platform is.
  if (target.isIp || target.platform || NOT_VOUCHED.test(host)) return "no";
  if (CHECKED_OWNER.test(`.${host}`) || isOfficial(target.registrableDomain)) return "now";
  return longUsed ? "in time" : "no";
}

export function judge(site: Scanned, facts: SiteFacts | undefined, block: BlockStatus | undefined, now: Date): Judgement {
  const at = (days: number) => new Date(now.getTime() + days * DAY).toISOString();
  const before = { standing: facts?.standing ?? null, clean_since: facts?.clean_since ?? null };
  const listedScam = block === "confirmed" || (facts?.listed != null && facts.listed !== "betting");

  if (!site.scan) {
    const misses = (facts?.misses ?? 0) + 1;
    const gone = misses >= GONE_AFTER || !before.standing;
    return { standing: gone ? "gone" : before.standing!, clean_since: before.clean_since, misses, next_check: at(misses >= GONE_AFTER ? 45 : misses * 2) };
  }
  if (listedScam) return { standing: "scam", clean_since: null, misses: 0, next_check: at(4) };

  const { verdict, http_status, signals } = site.scan;
  if (verdict === "dangerous" || verdict === "suspicious") return { standing: "flagged", clean_since: null, misses: 0, next_check: at(4) };
  // A refusal or an unfinished scan says nothing new, but trust from before isn't enough on its own for long.
  if (http_status >= 400 || verdict !== "no_red_flags") {
    const standing = before.standing === "trusted" ? "trusted" : "unproven";
    return { standing, clean_since: before.clean_since, misses: 0, next_check: at(14) };
  }
  if (Object.values(signals).some((s) => s === "warning" || s === "danger")) return { standing: "unproven", clean_since: null, misses: 0, next_check: at(14) };

  const clean_since = before.clean_since ?? now.toISOString();
  const earns = facts?.listed || block === "pending" ? "no" : canEarnTrust(site);
  const proven = now.getTime() - new Date(clean_since).getTime() >= PROVING_DAYS * DAY;
  if (earns === "now" || (earns === "in time" && proven)) return { standing: "trusted", clean_since, misses: 0, next_check: at(30) };
  return { standing: "unproven", clean_since, misses: 0, next_check: at(earns === "in time" ? PROVING_DAYS : 30) };
}
