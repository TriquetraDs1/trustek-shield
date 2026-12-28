import { UserError } from "../errors.ts";
import { jobScamSignal } from "../reviews/jobscam.ts";
import { runScan } from "../scan/index.ts";
import { analyzeText, extractLinks } from "../scan/text.ts";
import type { Embedder } from "../news/semantic.ts";
import type { ScanDeps, ScanEnv, Signal, Verdict, ScanReport } from "../scan/types.ts";
import { emailHeaderSignals, parseEmail } from "./email.ts";
import { detectIdentifier, extractPhones, extractUpiIds, maskIdentifier, phoneSignals, UPI_HANDLES, upiSignals, type PhoneInfo } from "./identifiers.ts";
import { claimSignal, scamBackground } from "./background.ts";
import { namedOrganisation, ownsHost } from "./claimed.ts";
import { exampleSignal } from "./examples.ts";
import { readFacts } from "./facts.ts";
import { inEnglish, partlyRead } from "./regional.ts";
import { matchScams, scamTypeSignal } from "./scamtypes.ts";
import type { LinkResult, MessageKind, MessageReport } from "./types.ts";

export type { MessageReport, MessageKind } from "./types.ts";

export const MESSAGE_CHECKER_VERSION = "2.5.0";
const MAX_LINKS = 3;

export interface MessageDeps extends ScanDeps {
  /** Turns text into numbers for comparing meanings, on our own server. Without it, claims aren't compared with fact-checks. */
  embed?: Embedder;
}

const PHONE_KINDS: Record<PhoneInfo["kind"], string> = {
  "indian-mobile": "A personal Indian mobile number",
  "indian-landline": "An Indian landline number",
  "toll-free": "A toll-free number",
  "service-1600": "A 1600 number, the series banks and government offices call from",
  "telemarketing-140": "A 140 number, the series for telemarketing calls",
  international: "A number from outside India",
};
const aboutPhone = (phone: PhoneInfo) => `${PHONE_KINDS[phone.kind]}${phone.kind === "international" && phone.country ? ` (${phone.country})` : ""}`;
const aboutUpi = (upi: string) => {
  const handle = upi.split("@")[1] ?? "";
  return UPI_HANDLES.has(handle) ? `Ends in @${handle}, a known UPI handle. Anyone can choose the name before it.` : `Ends in @${handle}, which isn't a UPI handle we know.`;
};

/** Combine signals and link results into a verdict. */
export function scoreMessage(signals: Signal[], links: LinkResult[]): { verdict: Verdict; riskScore: number } {
  const counted = signals.filter((s) => s.status === "danger" || s.status === "warning");
  let riskScore = Math.round((1 - counted.reduce((p, s) => p * (1 - Math.min(s.weight ?? 0, 100) / 100), 1)) * 100);
  const worstLink = links.some((l) => l.verdict === "dangerous") ? "dangerous" : links.some((l) => l.verdict === "suspicious") ? "suspicious" : null;
  riskScore = Math.max(riskScore, ...links.map((l) => (l.verdict === "dangerous" || l.verdict === "suspicious" ? l.riskScore : 0)));
  const strongDanger = signals.some((s) => s.status === "danger" && (s.weight ?? 0) >= 60);
  if (worstLink === "dangerous" || riskScore >= 75 || (strongDanger && riskScore >= 60)) return { verdict: "dangerous", riskScore: Math.max(riskScore, 75) };
  if (worstLink === "suspicious" || riskScore >= 30 || signals.some((s) => s.status === "danger")) return { verdict: "suspicious", riskScore: Math.max(riskScore, 35) };
  // Nothing was found, but its language can't be read in full, or the page behind its link was never seen.
  if (links.some((l) => l.verdict === "incomplete") || signals.some((s) => s.id === "language")) return { verdict: "incomplete", riskScore };
  return { verdict: "no_red_flags", riskScore };
}

const HEADLINES: Record<Verdict, string> = {
  dangerous: "Very likely a scam. Don't reply, click, call back or pay.",
  suspicious: "Suspicious. This has warning signs of a scam.",
  no_red_flags: "No red flags found. This is not a guarantee.",
  incomplete: "We couldn't check everything in this, so we can't say if it's safe.",
};

function summaryLines(verdict: Verdict, signals: Signal[]): string[] {
  const reasons = signals
    .filter((s) => s.status === "danger" || s.status === "warning")
    .sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0))
    .slice(0, 3)
    .map((s) => s.label.toLowerCase());
  const advice = signals.find((s) => s.id.startsWith("type-"))?.summary.replace(/^This matches a common scam in India\. /, "");
  if (verdict === "dangerous" || verdict === "suspicious") {
    return [
      verdict === "dangerous" ? "This is very likely a scam." : "This has warning signs of a scam.",
      `Main reasons: ${reasons.join(", ") || "a link in it is unsafe"}.`,
      advice ?? "Don't share OTPs, PINs or card details, and don't pay. Lost money? Call 1930 at once.",
    ];
  }
  if (verdict === "incomplete") {
    return [
      "We couldn't check everything in this, so we can't say if it's safe.",
      signals.find((s) => s.id === "link-unread" || s.id === "language")?.summary ?? "A link in it couldn't be checked.",
      "If someone is rushing you, stop and call the company on a number you already know. Never share an OTP or PIN.",
    ];
  }
  return [
    "We didn't find signs of a scam.",
    reasons.length ? `Worth a look: ${reasons.join(", ")}.` : "No scam wording, risky links or reported numbers.",
    "New scams can slip past any check. If someone is rushing you, stop and call the company on a number you already know.",
  ];
}

async function identifierSignals(phones: PhoneInfo[], upis: string[], deps: MessageDeps) {
  const signals: Signal[] = [];
  const identifiers: MessageReport["identifiers"] = [];
  const lookup = async (kind: "phone" | "upi", value: string) => {
    if (!deps.store || !deps.hash) return 0;
    try {
      return (await deps.store.identifierStats(await deps.hash(`${kind}:${value}`))).reporters;
    } catch {
      return 0;
    }
  };
  const reportSignal = (kind: "phone" | "upi", value: string, reporters: number): Signal | null =>
    reporters > 0
      ? {
          id: `${kind}-reports`,
          category: "reputation",
          label: kind === "phone" ? "Number reported by others" : "UPI ID reported by others",
          status: reporters >= 3 ? "danger" : "warning",
          weight: reporters >= 3 ? 70 : 30,
          summary: `${reporters} ${reporters === 1 ? "person has" : "people have"} reported ${maskIdentifier(value)} to Trustek as a scam in the last 6 months.`,
        }
      : null;
  for (const phone of phones) {
    const reporters = await lookup("phone", phone.e164);
    signals.push(...phoneSignals(phone));
    const r = reportSignal("phone", phone.e164, reporters);
    if (r) signals.push(r);
    identifiers.push({ kind: "phone", display: maskIdentifier(phone.e164), reporters, about: aboutPhone(phone) });
  }
  for (const upi of upis) {
    const reporters = await lookup("upi", upi);
    signals.push(...upiSignals(upi));
    const r = reportSignal("upi", upi, reporters);
    if (r) signals.push(r);
    identifiers.push({ kind: "upi", display: maskIdentifier(upi), reporters, about: aboutUpi(upi) });
  }
  return { signals, identifiers };
}

function linkResult(report: ScanReport): LinkResult {
  const advisory = report.signals.find((s) => s.advisory)?.advisory;
  return { url: report.url, verdict: report.verdict, riskScore: report.riskScore, headline: report.headline, ...(advisory ? { advisory } : {}), report };
}

async function checkLinks(urls: string[], env: ScanEnv, deps: MessageDeps): Promise<LinkResult[]> {
  const results = await Promise.all(
    urls.slice(0, MAX_LINKS).map(async (url): Promise<LinkResult | null> => {
      try {
        const report = await runScan(url, env, deps);
        return linkResult(report);
      } catch {
        return null;
      }
    }),
  );
  return results.filter((r): r is LinkResult => r !== null);
}

/** A payment code sent as a way to be paid. The code itself often says so, in the note its maker wrote. */
function paymentCodeSignal(text: string, words: string): Signal | null {
  const code = text.match(/upi:\/\/pay\S*/i)?.[0];
  if (!code) return null;
  const note = code.replace(/%20|\+/g, " ").toLowerCase();
  if (!/\b(receive|refund|prize|won|winner|lottery|you will get|money will come)\b/.test(`${words} ${note}`)) return null;
  return { id: "payment-code", category: "content", label: "Payment code sent as a way to receive money", status: "danger", weight: 75, summary: "Scanning this UPI code and entering your PIN sends money out of your account. A UPI code is never needed to receive money." };
}

function languageSignal(text: string): Signal | null {
  const language = partlyRead(text);
  if (!language) return null;
  const { name, known } = language;
  return {
    id: "language",
    category: "content",
    label: "Reading the message",
    status: "error",
    summary: known ? `We only know the common scam words in ${name}, so we could have missed something in this message.` : `We can't read ${name} yet, so we only checked the links and numbers in this message.`,
  };
}

function textSignals(original: string): { signals: Signal[]; types: string[] } {
  const text = inEnglish(original);
  const facts = readFacts(text);
  const matches = matchScams(text, facts);
  const signals: Signal[] = matches.slice(0, 2).map(scamTypeSignal);
  for (const extra of [paymentCodeSignal(text, facts.words), languageSignal(original)]) if (extra) signals.push(extra);
  const job = jobScamSignal(text);
  if (job && !matches.some((m) => m.type.id === "job-task")) signals.push(job);
  if (facts.callForwarding) {
    signals.push({ id: "call-forwarding", category: "content", label: "Asks you to forward your calls", status: "danger", weight: 85, summary: "Dialling this code sends your calls, and the OTPs read out on them, to the scammer. If you already dialled it, dial ##002# to cancel." });
  }
  if (facts.remoteApp && matches.length) {
    signals.push({ id: "remote-app", category: "content", label: "Asks you to install a screen-sharing app", status: "danger", weight: 75, summary: "Apps like AnyDesk or TeamViewer let the caller see your screen, OTPs and bank app. No bank or company needs this to help you." });
  }
  if (facts.asksSecret) {
    signals.push({ id: "asks-secret", category: "content", label: "Asks for an OTP, PIN or card number", status: "danger", weight: 55, summary: "No bank, company or government office ever asks for these. Whoever has them can take your money." });
  }
  if (facts.company && facts.unknownLinks.length && !facts.realLinks.length) {
    // Real companies do use short links, so this alone is only a note unless the message also pushes the reader.
    signals.push({ id: "link-not-company", category: "address", label: "Link isn't the company's own site", status: "warning", weight: /\b(click|tap|claim|verify|secure|pay now|update|re-?activate|overdue|expir\w*|kare\w*|jay\w*|bhari\w*)\b/.test(facts.words) ? 35 : 20, summary: "The message names a company, but its link doesn't go to an address we know belongs to that company. Open the company's app or type its address yourself." });
  }
  for (const finding of analyzeText(facts.words)) {
    // Covered by the signal above, and mentioning an OTP isn't asking for one.
    if (finding.id === "credential-request") continue;
    signals.push({
      id: `text-${finding.id}`,
      category: "content",
      label: finding.label,
      status: "warning",
      weight: finding.weight,
      summary: `Found: "${finding.matches.join('", "')}".`,
    });
  }
  return { signals, types: matches.map((m) => m.type.id).concat(job && !matches.length ? ["job-task"] : []) };
}

/** The wording checks, plus a comparison with known scam messages when the database is connected. */
async function wordingSignals(text: string, deps: MessageDeps): Promise<{ signals: Signal[]; types: string[] }> {
  const { signals, types } = textSignals(text);
  const [example, claim] = await Promise.all([exampleSignal(text, deps.store), claimSignal(text, deps.store, deps.embed).catch(() => null)]);
  if (claim) signals.push(claim);
  if (example) {
    signals.push(example.signal);
    // A near copy of a reported message says which scam it is better than a rule does.
    if (example.type && !types.includes(example.type)) {
      if (example.signal.status === "danger") types.unshift(example.type);
      else if (!types.length) types.push(example.type);
    }
  }
  return { signals, types };
}

/** The main things wrong with a link, so the message report says why and not only that it is suspicious. */
function linkReasons(link: LinkResult): string {
  const reasons = (link.report?.signals ?? [])
    .filter((s) => (s.status === "danger" || s.status === "warning") && !s.advisory)
    .sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0))
    .slice(0, 3)
    .map((s) => s.summary);
  return reasons.length ? ` ${reasons.join(" ")}` : "";
}

async function finish(deps: MessageDeps, kind: MessageKind, started: number, now: Date, signals: Signal[], links: LinkResult[], identifiers: MessageReport["identifiers"], types: string[], text = ""): Promise<MessageReport> {
  const { verdict, riskScore } = scoreMessage(signals, links);
  for (const link of links) {
    if (link.verdict === "dangerous" || link.verdict === "suspicious") {
      signals.unshift({
        id: "link-check",
        category: "address",
        label: link.verdict === "dangerous" ? "Likely dangerous link" : "Suspicious link",
        status: link.verdict === "dangerous" ? "danger" : "warning",
        weight: link.riskScore,
        summary: `${link.url}: ${link.headline}${linkReasons(link)}`,
        ...(link.advisory ? { advisory: link.advisory } : {}),
      });
    }
  }
  const unread = links.find((l) => l.verdict === "incomplete");
  if (unread) {
    signals.push({ id: "link-unread", category: "address", label: "Link we couldn't check", status: "error", summary: `We couldn't read the page behind ${unread.report?.hostname ?? unread.url}, so we don't know what it does.` });
  }
  const background = await scamBackground(deps.store, types).catch(() => undefined);
  const organisation = namedOrganisation(text);
  const names = organisation && {
    name: organisation.name,
    sites: organisation.sites,
    linksMatch: links.length ? links.every((link) => ownsHost(organisation, new URL(link.report?.finalUrl ?? link.url).hostname)) : null,
  };
  return {
    kind,
    verdict,
    riskScore,
    headline: HEADLINES[verdict],
    summary: summaryLines(verdict, signals),
    signals,
    scamTypes: types,
    links,
    identifiers,
    ...(background ? { background } : {}),
    ...(names ? { names } : {}),
    checkedAt: now.toISOString(),
    durationMs: Date.now() - started,
    version: MESSAGE_CHECKER_VERSION,
  };
}

/** Check an SMS, WhatsApp or other message: scam wording, links, phone numbers and UPI IDs. */
export async function runMessageCheck(text: string, env: ScanEnv, deps: MessageDeps): Promise<MessageReport> {
  const started = Date.now();
  const now = deps.now?.() ?? new Date();
  const clean = text.trim().slice(0, 20000);
  if (clean.length < 3) throw new UserError("Paste the message you want to check.");
  const { signals, types } = await wordingSignals(clean, deps);
  const ids = await identifierSignals(extractPhones(clean), extractUpiIds(clean), deps);
  const links = await checkLinks(extractLinks(clean), env, deps);
  return finish(deps, "message", started, now, [...signals, ...ids.signals], links, ids.identifiers, types, clean);
}

/** Check an email: who really sent it (when headers are pasted), plus everything the message check does. */
export async function runEmailCheck(raw: string, env: ScanEnv, deps: MessageDeps): Promise<MessageReport> {
  const started = Date.now();
  const now = deps.now?.() ?? new Date();
  if (raw.trim().length < 3) throw new UserError("Paste the email you want to check.");
  const email = parseEmail(raw.slice(0, 200000));
  const body = `${email.headers.get("subject")?.[0] ?? ""}\n${email.body}`.slice(0, 20000);
  const { signals, types } = await wordingSignals(body, deps);
  const ids = await identifierSignals(extractPhones(body), extractUpiIds(body), deps);
  const links = await checkLinks(extractLinks(body), env, deps);
  return finish(deps, "email", started, now, [...emailHeaderSignals(email), ...signals, ...ids.signals], links, ids.identifiers, types, body);
}

/** Check one phone number or UPI ID. */
export async function runIdentifierCheck(value: string, deps: MessageDeps): Promise<MessageReport> {
  const started = Date.now();
  const now = deps.now?.() ?? new Date();
  const found = detectIdentifier(value);
  if (!found) throw new UserError("Enter a phone number (like +91 98765 43210) or a UPI ID (like name@okaxis).");
  const ids = found.kind === "phone" ? await identifierSignals([found.phone], [], deps) : await identifierSignals([], [found.upi], deps);
  if (ids.identifiers[0]?.reporters === 0) {
    ids.signals.push({ id: "no-reports", category: "reputation", label: "Reports", status: "ok", summary: "Nobody has reported this to Trustek yet. Scammers change numbers often, so this alone doesn't mean it's safe." });
  }
  return finish(deps, "identifier", started, now, ids.signals, [], ids.identifiers, []);
}

/** One box for everything: a link, a phone number, a UPI ID, an email or a message. */
export async function runAutoCheck(input: string, env: ScanEnv, deps: MessageDeps): Promise<MessageReport> {
  const value = input.trim();
  if (detectIdentifier(value)) return runIdentifierCheck(value, deps);
  if (/^\S+$/.test(value) && extractLinks(value).length === 1) {
    const started = Date.now();
    const report = await runScan(value, env, deps);
    return {
      kind: "link",
      verdict: report.verdict,
      riskScore: report.riskScore,
      headline: report.headline,
      summary: report.summary ?? [],
      signals: [],
      scamTypes: [],
      links: [linkResult(report)],
      identifiers: [],
      website: report,
      checkedAt: report.checkedAt,
      durationMs: Date.now() - started,
      version: MESSAGE_CHECKER_VERSION,
    };
  }
  if (/^from:/im.test(value) && /^(received|return-path|authentication-results|message-id):/im.test(value)) return runEmailCheck(value, env, deps);
  return runMessageCheck(value, env, deps);
}
