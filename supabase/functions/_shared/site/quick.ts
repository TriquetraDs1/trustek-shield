import { communitySignal } from "../scan/checks/community.ts";
import { lookalikeSignal } from "../scan/checks/lookalike.ts";
import { googleSignal } from "../scan/checks/reputation.ts";
import { parseTarget } from "../scan/url.ts";
import type { Advisory, ScanDeps, ScanEnv, Signal } from "../scan/types.ts";

export interface QuickResult {
  domain: string;
  status: "danger" | "warning" | "ok";
  reason: string;
  /** Must be shown with the reason when set. */
  advisory?: Advisory;
}

/**
 * Fast check of a domain for the browser extension's live warnings: Trustek's blocklist,
 * lookalike spelling and Google's threat lists. Only the domain is sent, never the full address.
 */
export async function quickCheck(input: string, env: ScanEnv, deps: ScanDeps): Promise<QuickResult> {
  const target = parseTarget(input);
  const domain = target.registrableDomain ?? target.hostname;
  const signals: Signal[] = [lookalikeSignal(target)];
  const settled = await Promise.allSettled([
    communitySignal(deps.store, target.hostname, target.registrableDomain),
    env.WEB_RISK_API_KEY || env.SAFE_BROWSING_API_KEY ? googleSignal(deps.fetch, env, [`https://${target.hostname}/`]) : Promise.reject(new Error("off")),
  ]);
  for (const result of settled) if (result.status === "fulfilled") signals.push(result.value);
  const danger = signals.find((s) => s.status === "danger");
  if (danger) return { domain, status: "danger", reason: danger.summary, ...(danger.advisory ? { advisory: danger.advisory } : {}) };
  const warning = signals.find((s) => s.status === "warning" && (s.weight ?? 0) >= 25);
  if (warning) return { domain, status: "warning", reason: warning.summary };
  return { domain, status: "ok", reason: "Not on any list we check." };
}
