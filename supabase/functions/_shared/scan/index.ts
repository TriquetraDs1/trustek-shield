import { certificateHistorySignal, dnsSignals, domainAgeSignal } from "./checks/domain.ts";
import { BRANDS } from "./brands.ts";
import { destinationLookalikeSignal, findLookalike, isOfficial, lookalikeSignal } from "./checks/lookalike.ts";
import { addressSignal } from "./address-model.ts";
import { communitySignal } from "./checks/community.ts";
import { popularitySignal } from "./checks/popularity.ts";
import { knownScamSignal } from "./checks/known-scams.ts";
import { faviconSignal } from "./checks/favicon.ts";
import { BRAND_REFS } from "./brand-refs.ts";
import { renderPage, visualSignal } from "./checks/visual.ts";
import { features, predict, type TrainedModel } from "./model.ts";
import { MODEL } from "./model-weights.ts";
import { cloakingSignal, connectionSignals, contentSignals, DESKTOP_UA, fetchPage, giveawaySignal, hostWarningSignal, MOBILE_UA, pageToRead, pageView, phishingKitSignal, wordingSignal } from "./checks/page.ts";
import { readSite } from "./deep.ts";
import { hostingSignal } from "./checks/hosting.ts";
import { googleSignal } from "./checks/reputation.ts";
import { SHORTENERS, structureSignals } from "./checks/structure.ts";
import { TimeoutError } from "./net.ts";
import { parseTarget, type ParsedTarget } from "./url.ts";
import type { ScanDeps, ScanEnv, ScanReport, Signal, SignalCategory, Verdict } from "./types.ts";

export type { ScanReport, Signal, SignalStatus, Verdict, ScanEnv } from "./types.ts";
export { analyzeText, extractLinks } from "./text.ts";

export const SCANNER_VERSION = "1.7.1";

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

/**
 * Why the page couldn't be opened. Only a certificate that is really broken counts against a site. Our server
 * also fails on good ones: real Indian government sites use encryption settings it doesn't support, or a
 * newer certificate issuer it doesn't know yet, and open normally in a browser.
 */
export function connectionFailure(error: unknown): Signal[] {
  const { cause } = (error ?? {}) as { cause?: unknown };
  // The address is taken out first, so a site called "expired-deals.com" isn't read as an expired certificate.
  const reason = `${error instanceof Error ? error.message : ""} ${cause ?? ""}`.replace(/https?:\/\/[^\s)]*/g, "");
  const base = { id: "https", category: "connection" as const, label: "Secure connection" };
  if (/expired|not ?valid ?(for ?name|yet)|revoked|self.?signed|CaUsedAsEndEntity|hostname mismatch|altname/i.test(reason)) {
    return [{ ...base, status: "danger", weight: 35, summary: "The site's security certificate is invalid. Browsers would show a warning page." }];
  }
  if (/unknown ?issuer|unable to (get|verify)/i.test(reason)) {
    return [
      { ...base, status: "info", weight: 10, summary: "We couldn't confirm who issued the site's security certificate. If your browser shows a warning page, don't continue." },
      { id: "page", category: "connection", label: "Opening the page", status: "error", summary: "Couldn't check: the page wasn't opened because its certificate couldn't be confirmed." },
    ];
  }
  if (/certificate|ssl|tls|handshake/i.test(reason)) {
    return [{ id: "page", category: "connection", label: "Opening the page", status: "error", summary: "Couldn't check: our server and the site couldn't agree on a secure connection. This also happens with real sites that use older settings." }];
  }
  return [errorSignal("page", "connection", "Opening the page", error)];
}

/** Whether the page itself was never seen: it didn't open, or something else came in its place. */
export const pageUnseen = (signals: Signal[]) => signals.some((s) => (s.id === "page" || s.id === "page-unread") && s.status === "error");

/**
 * Combine signals into a verdict and a 0-100 risk score. `owner` finishes "an address that ..." when we know
 * whose address it is, which is the one case where a page nobody could read can still be called unremarkable.
 */
export function score(signals: Signal[], owner: string | null = null): { verdict: Verdict; riskScore: number; headline: string } {
  const counted = signals.filter((s) => s.status === "danger" || s.status === "warning" || s.status === "info");
  // Independent signals add up with diminishing returns, so many small hints never outweigh one hard fact.
  const safeProbability = counted.reduce((p, s) => p * (1 - Math.min(s.weight ?? 0, 100) / 100), 1);
  const riskScore = Math.round((1 - safeProbability) * 100);

  const blocklisted = signals.some((s) => s.category === "reputation" && s.status === "danger");
  const dangers = signals.filter((s) => s.status === "danger");
  const warnings = signals.filter((s) => s.status === "warning");
  const reputationChecked = signals.some((s) => s.category === "reputation" && (s.status === "ok" || s.status === "danger" || s.status === "warning"));
  const pageReached = signals.some((s) => s.category === "content" && s.status !== "error");

  const advisory = signals.find((s) => s.advisory)?.advisory;
  if (advisory) {
    // The headline travels alone (shared text, message reports), so it carries Google's credit itself.
    return { verdict: "dangerous", riskScore: Math.max(riskScore, 95), headline: `Suspected dangerous site. Don't open it. ${advisory.text}.` };
  }
  if (blocklisted || riskScore >= 75) {
    return { verdict: "dangerous", riskScore: Math.max(riskScore, blocklisted ? 95 : 75), headline: blocklisted ? "Known dangerous site. Don't open it." : "Very likely a scam. Don't enter any details." };
  }
  if (dangers.length || riskScore >= 35 || warnings.length >= 3) {
    return { verdict: "suspicious", riskScore: Math.max(riskScore, 35), headline: "Suspicious. Several warning signs found." };
  }
  if (pageUnseen(signals)) {
    if (owner) return { verdict: "no_red_flags", riskScore, headline: `This is an address that ${owner}, but we couldn't read the page itself.` };
    return { verdict: "incomplete", riskScore, headline: "We couldn't read this page, so we can't say if it's safe. We only checked its address and background." };
  }
  // Otherwise "Couldn't fully check" only when most checks failed, not when one outside service was slow.
  const ran = signals.filter((s) => s.status !== "skipped");
  const failed = ran.filter((s) => s.status === "error").length;
  if (!reputationChecked && !pageReached && (ran.length === 0 || failed / ran.length > 0.4)) {
    return { verdict: "incomplete", riskScore, headline: "Too many checks failed to give a verdict. Treat this link with care and try again in a few minutes." };
  }
  const note = failed ? ` ${failed} check${failed === 1 ? "" : "s"} couldn't run.` : "";
  return {
    verdict: "no_red_flags",
    riskScore,
    headline: (warnings.length ? "No major red flags, but see the notes below." : "No red flags found.") + note,
  };
}

const ESTABLISHED_DAYS = 2 * 365;

/** Scam domains rarely last. On a domain that has existed for years, an odd name or wording alone isn't a warning. */
export function softenForEstablishedDomain(signals: Signal[], hosted: boolean, now: Date) {
  const registered = signals.find((s) => s.id === "domain-age")?.details?.registered;
  if (hosted || typeof registered !== "string") return;
  const days = (now.getTime() - new Date(registered).getTime()) / 86_400_000;
  if (days < ESTABLISHED_DAYS) return;
  const summaries: Record<string, string> = {
    "address-pattern": "The name has patterns common in scam addresses, but the domain has existed for years, which scam sites rarely do.",
    "page-wording": "The page reads a little like known scam pages, but the domain has existed for years, which scam sites rarely do.",
  };
  for (const signal of signals) {
    if (!summaries[signal.id]) continue;
    signal.status = "info";
    signal.weight = 5;
    signal.summary = summaries[signal.id];
  }
  // A company's own subdomain for a service it uses (whatsapp.example.in) isn't a disguise.
  const lookalike = signals.find((s) => s.id === "lookalike" && s.subdomainOnly);
  if (lookalike) {
    lookalike.status = "warning";
    lookalike.weight = 15;
  }
}

/**
 * A brand's other address that isn't on our list yet (delhivery.in): exactly the brand's name, years old,
 * and it leads to the brand's real site. A redirect alone proves nothing, because scam sites do it too.
 * Fake logins, scam lists and people's reports still count in full.
 */
export function softenForBrandRedirect(signals: Signal[], target: ParsedTarget, finalUrl: string | null, now: Date) {
  const lookalike = signals.find((s) => s.id === "lookalike" && s.status === "danger");
  const registered = signals.find((s) => s.id === "domain-age")?.details?.registered;
  if (!lookalike || !finalUrl || target.platform || typeof registered !== "string") return;
  if ((now.getTime() - new Date(registered).getTime()) / 86_400_000 < ESTABLISHED_DAYS) return;
  const brand = findLookalike(target)?.brand;
  const landed = parseTarget(finalUrl);
  if (!brand || target.domainLabel?.toLowerCase() !== brand.keyword || !["", "www"].includes(target.subdomain)) return;
  if (landed.platform || !landed.registrableDomain || !brand.domains.includes(landed.registrableDomain)) return;
  lookalike.status = "info";
  lookalike.weight = 10;
  lookalike.summary = `Not on our list of ${brand.name}'s sites, but it has existed for years and leads to ${landed.registrableDomain}, which is ${brand.name}'s.`;
  const watch = signals.find((s) => s.id === "community" && s.status === "warning" && s.details?.foundBy === "certificate-log watch");
  if (watch) {
    watch.status = "info"; // The same guess from the name, made a second time.
    watch.weight = 0;
  }
}

/** Endings only a checked organisation can get: Indian government, military and banks. Scammers can't register one. */
const VERIFIED_OWNER = /\.(gov|nic|mil|bank)\.in$/;
/** Signs that only guess at who is behind a site. Lists, fake logins and stolen-details code still count in full. */
const GUESSES = new Set(["address-pattern", "page-wording", "scam-wording", "cloaking", "hidden-iframe", "domain-age", "email-setup", "phishing-kit", "empty-front", "missing-pages", "no-contact", "leftovers"]);

/** On an address whose owner has been checked, guesses about the owner aren't warnings. */
export function softenForVerifiedOwner(signals: Signal[], hostname: string) {
  if (!VERIFIED_OWNER.test(`.${hostname}`)) return;
  for (const signal of signals) {
    if (!GUESSES.has(signal.id) || signal.status === "danger" || !signal.weight) continue;
    signal.status = "info";
    signal.weight = Math.min(signal.weight, 3);
  }
}

/** Whose address this is, when that is certain. A link that no longer leads anywhere, or a short link, proves nothing. */
function knownOwner(signals: Signal[], target: ParsedTarget, finalUrl: string | null): string | null {
  if (signals.some((s) => s.id === "http-status" && /HTTP (404|410)/.test(s.summary))) return null;
  const owners = [target, ...(finalUrl ? [parseTarget(finalUrl)] : [])].map((t) => {
    if (t.platform || !t.registrableDomain || SHORTENERS.has(t.registrableDomain)) return null;
    if (VERIFIED_OWNER.test(`.${t.hostname}`)) return "only a checked Indian government office or bank can get";
    const brand = BRANDS.find((b) => b.domains.includes(t.registrableDomain!));
    return brand ? `belongs to ${brand.name}` : null;
  });
  return owners.every(Boolean) ? owners[0] : null;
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
  // The same link opened as a phone, because many scam pages show themselves only there.
  const phonePromise = pagePromise.then(({ page }) => (page ? fetchPage(fetchFn, target.url.toString(), MOBILE_UA).catch(() => null) : null));

  // The rest of the site, opened the same way as the page that could be read.
  const sitePromise = Promise.all([pagePromise, phonePromise]).then(([{ page: desktop }, phone]) => {
    if (!deps.deep || !desktop) return null;
    const { page, seenAs } = pageToRead(desktop, phone);
    return readSite(page, seenAs === "phone" ? MOBILE_UA : DESKTOP_UA, deps, now).catch(() => null);
  });

  const groups = await Promise.all([
    Promise.resolve(structureSignals(target)),
    Promise.resolve([lookalikeSignal(target)]),
    Promise.resolve([isOfficial(domain) && !target.platform ? null : addressSignal(target)].filter((s): s is Signal => s !== null)),
    domain ? safely("domain-age", "domain", "Domain age", () => domainAgeSignal(fetchFn, domain, now)) : Promise.resolve([]),
    domain ? safely("dns-resolves", "domain", "DNS records", () => dnsSignals(fetchFn, target.hostname, domain)) : Promise.resolve([]),
    domain ? safely("certificate-history", "connection", "Certificate history", () => certificateHistorySignal(fetchFn, domain, now)) : Promise.resolve([]),
    safely("community", "reputation", "Trustek blocklist and reports", () => communitySignal(deps.store, target.hostname, domain)),
    safely("popularity", "reputation", "How widely used", () => popularitySignal(deps.store, domain, target.platform)),
    isOfficial(domain) ? Promise.resolve([]) : safely("known-scams", "reputation", "Public scam lists", () => knownScamSignal(deps.store, target)),
    // Without brand pages to compare against, this would only use up the free browser time that pictures need.
    env.SCREENSHOT_WORKER_URL && BRAND_REFS.visual.length
      ? safely("visual", "content", "Looks like a known login page", async () => visualSignal(await renderPage(fetchFn, env, target.url.toString()), domain))
      : Promise.resolve([]),
    // Google is asked about the final URL too, once redirects are known.
    pagePromise.then(async ({ page }) => {
      const urls = [target.url.toString()];
      if (page && page.finalUrl !== urls[0]) urls.push(page.finalUrl);
      return safely("google-threats", "reputation", "Google threat lists", () => googleSignal(fetchFn, env, urls));
    }),
    Promise.all([pagePromise, phonePromise]).then(([{ page: desktop, error }, phone]) => {
      if (!desktop) {
        return connectionFailure(error);
      }
      const { page } = pageToRead(desktop, phone);
      const kit = phishingKitSignal(page);
      const giveaway = isOfficial(parseTarget(page.finalUrl).registrableDomain) ? null : giveawaySignal(page);
      // A brand's real sign-in page reads just like the copies of it, so its own domain is left out.
      const landed = parseTarget(page.finalUrl);
      const wording = isOfficial(landed.registrableDomain) && !landed.platform ? null : wordingSignal(page);
      // Drop the "nothing suspicious on the page" note if one of these checks found something.
      const content = contentSignals(page).filter((s) => !((kit || wording || giveaway) && s.id === "page-content" && s.status === "ok"));
      const blocked = hostWarningSignal(desktop);
      const destination = destinationLookalikeSignal(target, page.finalUrl);
      return [...connectionSignals(target.url.toString(), desktop), ...content, ...[kit, wording, giveaway, blocked, destination].filter((s): s is Signal => s !== null)];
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
    deps.background && !target.platform ? hostingSignal(fetchFn, target.hostname).then((s) => (s ? [s] : []), () => []) : Promise.resolve([]),
    Promise.all([pagePromise, phonePromise]).then(async ([{ page }, phone]) => {
      if (!page || !phone) return [];
      try {
        const signal = await cloakingSignal(fetchFn, target.url.toString(), page, phone);
        return signal ? [signal] : [];
      } catch {
        return [];
      }
    }),
  ]);

  const site = await sitePromise;
  const onPage = groups.flat();
  // The page itself comes first: what the full read adds is only what the page didn't already show.
  const added = site?.signals.filter((s) => !onPage.some((p) => p.id === s.id)) ?? [];
  const signals = [...onPage.filter((s) => !(s.id === "page-content" && s.status === "ok" && added.some((a) => a.status === "danger"))), ...added];
  softenForEstablishedDomain(signals, target.platform !== null, now);
  softenForVerifiedOwner(signals, target.hostname);
  const finalUrl = (await pagePromise).page?.finalUrl ?? null;
  softenForBrandRedirect(signals, target, finalUrl, now);
  if (target.platform) {
    // Age, DNS and mail records describe the platform, not the person who made this page.
    for (const signal of signals) {
      if (signal.category === "domain" && signal.status === "ok") {
        signal.status = "info";
        signal.summary = `${signal.summary} (This describes ${target.platform}, not the page on it.)`;
      }
    }
  }
  let { verdict, riskScore, headline } = score(signals, knownOwner(signals, target, finalUrl));

  const model = deps.model === undefined ? MODEL : deps.model;
  let modelResult: ScanReport["model"] = null;
  if (model) {
    const probability = predict(model, features(signals, riskScore));
    const usedForVerdict = env.USE_MODEL === "1" && (verdict === "no_red_flags" || (verdict === "incomplete" && pageUnseen(signals))) && probability >= model.threshold;
    if (usedForVerdict) {
      verdict = "suspicious";
      riskScore = Math.max(riskScore, Math.round(probability * 100));
      headline = "Suspicious. The combination of findings matches past scam sites.";
    }
    modelResult = { phishingProbability: Number(probability.toFixed(3)), version: model.version, usedForVerdict };
  }
  const [{ page: desktop }, phone] = await Promise.all([pagePromise, phonePromise]);
  const read = desktop && pageToRead(desktop, phone);
  const view = read && pageView(read.page, read.seenAs);
  return {
    summary: summarize(verdict, signals),
    services: serviceStatus(signals),
    input,
    url: target.url.toString(),
    hostname: target.hostname,
    registrableDomain: domain,
    finalUrl,
    verdict,
    riskScore,
    headline,
    signals,
    ...(view ? { page: view } : {}),
    ...(site ? { site: site.site } : {}),
    ...(env.SCREENSHOT_WORKER_URL && deps.background ? { canPicture: true } : {}),
    model: modelResult,
    checkedAt: now.toISOString(),
    durationMs: Date.now() - started,
    version: SCANNER_VERSION,
  };
}

/** Which outside services each check depends on, for the "sources that answered" line. */
const SERVICES: Array<[string, string[]]> = [
  ["Google threat lists", ["google-threats"]],
  ["Trustek database", ["community", "popularity"]],
  ["Domain registry (RDAP)", ["domain-age"]],
  ["DNS", ["dns-resolves", "email-setup"]],
  ["Certificate logs", ["certificate-history"]],
  ["Network owner (Team Cymru)", ["hosting"]],
  ["The website itself", ["page", "https", "http-status", "redirects", "page-content", "page-unread"]],
  ["Screenshot service", ["visual"]],
];

export function serviceStatus(signals: Signal[]): NonNullable<ScanReport["services"]> {
  const result: NonNullable<ScanReport["services"]> = [];
  for (const [name, ids] of SERVICES) {
    const mine = signals.filter((s) => ids.includes(s.id));
    if (!mine.length) continue;
    const status = mine.some((s) => s.status !== "error" && s.status !== "skipped") ? "answered" : mine.some((s) => s.status === "error") ? "failed" : "not_set_up";
    result.push({ name, status });
  }
  return result;
}

/** Three plain lines for the top of the report: what we think, why, and what to do. */
export function summarize(verdict: Verdict, signals: Signal[]): string[] {
  const reasons = signals
    .filter((s) => s.status === "danger" || s.status === "warning")
    .sort((a, b) => (b.status === "danger" ? 1 : 0) - (a.status === "danger" ? 1 : 0) || (b.weight ?? 0) - (a.weight ?? 0))
    .slice(0, 3)
    .map((s) => s.label.toLowerCase());
  const good = signals.filter((s) => s.status === "ok").length;
  switch (verdict) {
    case "dangerous":
      return [
        "This site is very likely a scam or is spreading malware.",
        `Main reasons: ${reasons.join(", ") || "it is on a list of known dangerous sites"}.`,
        "Don't open it, log in or pay. If you already entered details, change your password and call your bank. Lost money? Call 1930.",
      ];
    case "suspicious":
      return [
        "This site shows several warning signs.",
        `Main reasons: ${reasons.join(", ")}.`,
        "Don't enter passwords, OTPs or card details here. Open the company's official site yourself instead of using this link.",
      ];
    case "no_red_flags":
      return [
        "We didn't find signs of a scam.",
        pageUnseen(signals) ? "The page itself couldn't be read, so we only checked whose address it is." : reasons.length ? `Worth a look: ${reasons.join(", ")}.` : `${good} checks came back clean.`,
        "No check can prove a site is safe. If a message rushed you here, open the company's site yourself.",
      ];
    default:
      if (pageUnseen(signals)) {
        return [
          "We couldn't read this page, so we can't say if it's safe.",
          signals.find((s) => s.id === "page-unread")?.summary ?? "The site didn't open for our server.",
          "If a message sent you this link, don't use it. Open the company's own site or app yourself.",
        ];
      }
      return [
        "We couldn't finish enough checks to give a verdict.",
        "Outside services didn't answer in time.",
        "Treat the link with care and try again in a few minutes.",
      ];
  }
}
