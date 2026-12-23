import type { Store } from "../../store.ts";
import type { Signal } from "../types.ts";

const base = { id: "popularity", category: "reputation" as const, label: "How widely used" };
const source = { name: "Tranco top-sites list", url: "https://tranco-list.eu/" };

/**
 * Big, long-running sites are rarely scams, so being in the Tranco top 100,000 is a reassuring note.
 * It never lowers the risk score: popular sites can be hacked, and pages on free hosting
 * (sites.google.com, vercel.app) borrow the platform's popularity, so those get no note at all.
 */
export async function popularitySignal(store: Store | undefined, domain: string | null, platform: string | null): Promise<Signal[]> {
  if (!store || !domain || platform) return [];
  const rank = await store.popularity(domain);
  if (rank === null) {
    return [{ ...base, source, status: "info", weight: 0, summary: "Not among the 100,000 most visited sites. That's normal for small businesses, but big brands are always on the list." }];
  }
  const band = rank <= 1000 ? "1,000" : rank <= 10000 ? "10,000" : "100,000";
  return [{ ...base, source, status: "ok", summary: `Widely used: among the ${band} most visited sites in the world (rank ${rank.toLocaleString("en-IN")}).`, details: { rank } }];
}
