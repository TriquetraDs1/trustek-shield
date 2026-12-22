import { certificateHistorySignal, dnsSignals, domainAgeSignal } from "./checks/domain.ts";
import { destinationLookalikeSignal, isOfficial, lookalikeSignal } from "./checks/lookalike.ts";
import { addressSignal } from "./address-model.ts";
import { communitySignal } from "./checks/community.ts";
import { knownScamSignal } from "./checks/known-scams.ts";
import { faviconSignal } from "./checks/favicon.ts";
import { renderPage, visualSignal } from "./checks/visual.ts";
import { features, predict, type TrainedModel } from "./model.ts";
import { MODEL } from "./model-weights.ts";
import { cloakingSignal, connectionSignals, contentSignals, fetchPage, hostWarningSignal, phishingKitSignal } from "./checks/page.ts";
import { googleSignal, urlhausSignal } from "./checks/reputation.ts";
import { structureSignals } from "./checks/structure.ts";
import { TimeoutError } from "./net.ts";
import { parseTarget } from "./url.ts";
import type { ScanDeps, ScanEnv, ScanReport, Signal, SignalCategory, Verdict } from "./types.ts";

export type { ScanReport, Signal, SignalStatus, Verdict, ScanEnv } from "./types.ts";
export { analyzeText, extractLinks } from "./text.ts";

export const SCANNER_VERSION = "1.1.0";

const errorSignal = (id: string, category: SignalCategory, label: string, error: unknown): Signal => ({
  id,
  category,
  label,
  status: "error",
  summary:
    error instanceof TimeoutError
      ? "Couldn't check: the source took too long to answer."
      : `Couldn't check: ${error instanceof Error ? error.message : "unknown error"}`,
});

/** Run a check, turning any failure into a visible "couldn't check" signal. */
async function safely(id: string, category: SignalCategory, label: string, run: () => Promise<Signal | Signal[]>): Promise<Signal[]> {
  try {
    const result = await run();
    return Array.isArray(result) ? result : [result];
  } catch (error) {
    return [errorSignal(id, category, label, error)];
  }
}

/** Combine signals into a verdict and a 0-100 risk score. */
export function score(signals: Signal[]): { verdict: Verdict; riskScore: number; headline: string } {
  const counted = signals.filter((s) => s.status === "danger" || s.status === "warning" || s.status === "info");
  // Independent signals add up with diminishing returns, so many small hints never outweigh one hard fact.
  const safeProbability = counted.reduce((p, s) => p * (1 - Math.min(s.weight ?? 0, 100) / 100), 1);
  const riskScore = Math.round((1 - safeProbability) * 100);

  const blocklisted = signals.some((s) => s.category === "reputation" && s.status === "danger");
  const dangers = signals.filter((s) => s.status === "danger");
  const warnings = signals.filter((s) => s.status === "warning");
  const reputationChecked = signals.some((s) => s.category === "reputation" && (s.status === "ok" || s.status === "danger" || s.status === "warning"));
  const pageReached = signals.some((s) => s.category === "content" && s.status !== "error");

  if (blocklisted || riskScore >= 75) {
    return { verdict: "dangerous", riskScore: Math.max(riskScore, blocklisted ? 95 : 75), headline: blocklisted ? "Known dangerous site. Don't open it." : "Very likely a scam. Don't enter any details." };
  }
  if (dangers.length || riskScore >= 35 || warnings.length >= 3) {
    return { verdict: "suspicious", riskScore: Math.max(riskScore, 35), headline: "Suspicious. Several warning signs found." };
  }
  if (!reputationChecked && !pageReached) {
    return { verdict: "incomplete", riskScore, headline: "Couldn't complete the main checks. Treat this link with care." };
  }
  return {
    verdict: "no_red_flags",
    riskScore,
    headline: warnings.length ? "No major red flags, but see the notes below." : "No red flags found.",
  };
}

const ESTABLISHED_DAYS = 2 * 365;

/** Scam domains rarely last. On a domain that has existed for years, an odd name alone isn't a warning. */
function softenForEstablishedDomain(signals: Signal[], hosted: boolean, now: Date) {
  const pattern = signals.find((s) => s.id === "address-pattern");
  const registered = signals.find((s) => s.id === "domain-age")?.details?.registered;
  if (!pattern || hosted || typeof registered !== "string") return;
  const days = (now.getTime() - new Date(registered).getTime()) / 86_400_000;
  if (days < ESTABLISHED_DAYS) return;
  pattern.status = "info";
  pattern.weight = 5;
  pattern.summary = "The name has patterns common in scam addresses, but the domain has existed for years, which scam sites rarely do.";
}

/** Scan one website address and return a full evidence report. */
export async function runScan(input: string, env: ScanEnv, deps: ScanDeps & { model?: TrainedModel | null }): Promise<ScanReport> {
  const started = Date.now();
  const now = deps.now?.() ?? new Date();
  const target = parseTarget(input);
  const fetchFn = deps.fetch;
  const domain = target.registrableDomain;

  const pagePromise = fetchPage(fetchFn, target.url.toString()).then(
    (page) => ({ page, error: null as unknown }),
    (error) => ({ page: null, error }),
  );

  const groups = await Promise.all([
    Promise.resolve(structureSignals(target)),
    Promise.resolve([lookalikeSignal(target)]),
    Promise.resolve([isOfficial(domain) && !target.platform ? null : addressSignal(target)].filter((s): s is Signal => s !== null)),
    domain ? safely("domain-age", "domain", "Domain age", () => domainAgeSignal(fetchFn, domain, now)) : Promise.resolve([]),
    domain ? safely("dns-resolves", "domain", "DNS records", () => dnsSignals(fetchFn, target.hostname, domain)) : Promise.resolve([]),
    domain ? safely("certificate-history", "connection", "Certificate history", () => certificateHistorySignal(fetchFn, domain, now)) : Promise.resolve([]),
    safely("urlhaus", "reputation", "URLhaus malware list", () => urlhausSignal(fetchFn, env, target.hostname)),
    safely("community", "reputation", "Trustek blocklist and reports", () => communitySignal(deps.store, target.hostname, domain)),
    isOfficial(domain) ? Promise.resolve([]) : safely("known-scams", "reputation", "Public scam lists", () => knownScamSignal(deps.store, target)),
    env.SCREENSHOT_WORKER_URL
      ? safely("visual", "content", "Looks like a known login page", async () => visualSignal(await renderPage(fetchFn, env, target.url.toString()), domain))
      : Promise.resolve([]),
    // Google is asked about the final URL too, once redirects are known.
    pagePromise.then(async ({ page }) => {
      const urls = [target.url.toString()];
      if (page && page.finalUrl !== urls[0]) urls.push(page.finalUrl);
      return safely("google-threats", "reputation", "Google threat lists", () => googleSignal(fetchFn, env, urls));
    }),
    pagePromise.then(({ page, error }) => {
      if (!page) {
        const message = error instanceof Error ? error.message : "";
        const certProblem = /cert|ssl|tls|self.signed|handshake/i.test(message);
        return [
          certProblem
            ? { id: "https", category: "connection" as const, label: "Secure connection", status: "danger" as const, weight: 35, summary: "The site's security certificate is invalid. Browsers would show a warning page." }
            : errorSignal("page", "connection", "Opening the page", error),
        ];
      }
      const kit = phishingKitSignal(page);
      // Drop the "nothing suspicious on the page" note if the kit check found something.
      const content = contentSignals(page).filter((s) => !(kit && s.id === "page-content" && s.status === "ok"));
      const blocked = hostWarningSignal(page);
      const destination = destinationLookalikeSignal(target, page.finalUrl);
      return [...connectionSignals(target.url.toString(), page), ...content, ...[kit, blocked, destination].filter((s): s is Signal => s !== null)];
    }),
    pagePromise.then(async ({ page }) => {
      if (!page?.html) return [];
      try {
        const signal = await faviconSignal(fetchFn, page.html, page.finalUrl, parseTarget(page.finalUrl).registrableDomain);
        return signal ? [signal] : [];
      } catch {
        return [];
      }
    }),
    pagePromise.then(async ({ page }) => {
      if (!page) return [];
      try {
        const signal = await cloakingSignal(fetchFn, target.url.toString(), page);
        return signal ? [signal] : [];
      } catch {
        return [];
      }
    }),
  ]);

  const signals = groups.flat();
  softenForEstablishedDomain(signals, target.platform !== null, now);
  if (target.platform) {
    // Age, DNS and mail records describe the platform, not the person who made this page.
    for (const signal of signals) {
      if (signal.category === "domain" && signal.status === "ok") {
        signal.status = "info";
        signal.summary = `${signal.summary} (This describes ${target.platform}, not the page on it.)`;
      }
    }
  }
  let { verdict, riskScore, headline } = score(signals);

  const model = deps.model === undefined ? MODEL : deps.model;
  let modelResult: ScanReport["model"] = null;
  if (model) {
    const probability = predict(model, features(signals, riskScore));
    const usedForVerdict = env.USE_MODEL === "1" && verdict === "no_red_flags" && probability >= model.threshold;
    if (usedForVerdict) {
      verdict = "suspicious";
      riskScore = Math.max(riskScore, Math.round(probability * 100));
      headline = "Suspicious. The combination of findings matches past scam sites.";
    }
    modelResult = { phishingProbability: Number(probability.toFixed(3)), version: model.version, usedForVerdict };
  }
  const finalUrl = (await pagePromise).page?.finalUrl ?? null;

  return {
    input,
    url: target.url.toString(),
    hostname: target.hostname,
    registrableDomain: domain,
    finalUrl,
    verdict,
    riskScore,
    headline,
    signals,
    model: modelResult,
    checkedAt: now.toISOString(),
    durationMs: Date.now() - started,
    version: SCANNER_VERSION,
  };
}
