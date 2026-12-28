import { checkWorthyClaims, isDevanagari } from "../news/text.ts";
import { semanticMatch, type Embedder } from "../news/semantic.ts";
import type { Signal } from "../scan/types.ts";
import { buildScams } from "../site/scams.ts";
import type { Store } from "../store.ts";
import type { ScamBackground } from "./types.ts";

const DAYS = 30;

/** What Trustek already knows about this kind of scam: news reports, and how often people have checked one. */
export async function scamBackground(store: Store | undefined, types: string[]): Promise<ScamBackground | undefined> {
  const type = types[0];
  if (!store || !type) return undefined;
  const [rows, stats] = await Promise.all([store.scamFindings().catch(() => []), store.scamStats(DAYS).catch(() => [])]);
  const { confirmed, watch } = buildScams(rows.filter((row) => row.trustek_type === type || row.kind === type));
  const found = [...confirmed, ...watch];
  const reports = found.flatMap((scam) => scam.reports).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const checks = stats.filter((s) => s.category === type).reduce((sum, s) => sum + s.hits, 0);
  if (!found.length && !checks) return undefined;
  return {
    how: found.find((scam) => scam.how)?.how ?? null,
    reports: reports.filter((r, i) => reports.findIndex((o) => o.url === r.url) === i).slice(0, 5),
    checks,
    days: DAYS,
  };
}

/**
 * Has a fact-checker already looked into what the message claims? Compared only with the fact-checks
 * in Trustek's own database, so nothing from the message is sent to anyone else. English only.
 */
export async function claimSignal(text: string, store: Store | undefined, embed: Embedder | undefined): Promise<Signal | null> {
  const plain = text.replace(/https?:\/\/\S+/g, " ").trim();
  if (!store || !embed || plain.length < 60 || isDevanagari(plain)) return null;
  const claims = checkWorthyClaims(plain.split("\n")[0].slice(0, 200), plain);
  if (!claims.length) return null;
  const [best] = await semanticMatch(embed, claims, [], store, "en");
  if (!best) return null;
  const bad = best.rating === "false" || best.rating === "misleading";
  const same = best.relevance >= 0.5;
  // A true or unrated fact-check says nothing about who sent this message, so it isn't shown.
  if (!bad || (!same && !best.close)) return null;
  return {
    id: "fact-check",
    category: "reputation",
    label: same ? "Fact-checkers have looked into this" : "A similar claim was fact-checked",
    status: same ? "warning" : "info",
    weight: same ? 45 : 0,
    source: { name: best.publisher, url: best.url },
    summary: `${best.publisher} rated ${same ? "this claim" : "a similar claim"} "${best.ratingText}": "${best.claim.slice(0, 200)}".${same ? "" : " It may or may not be the same story."}`,
    details: { reviewed: best.reviewDate?.slice(0, 10) ?? null },
  };
}
