import type { MessageReport, NewsReport, ReviewReport, ScanReport } from "@/lib/scan/client";
import type { Advisory, PageView, Signal, SignalStatus, Verdict } from "../../../supabase/functions/_shared/scan/types.ts";
import { clues, type Clue } from "./clues";
import {
  linkSentence, mainLink, messageFacts, messageLookups, messagePlaces, messageTips, newsGroups, newsLookups, newsTips, recoverySteps, reviewFacts, reviewLookups, reviewTips,
  scoreParts, takedownPlaces, websiteGroups, websiteLookups, type FactGroup, type Place, type ScorePart, type Step,
} from "./details";

/**
 * Turns the result of any check into the same short written report: the answer, a summary,
 * the findings behind it, what to do, and what couldn't be checked.
 * Everything here is worded from the check's own findings. Nothing is generated or guessed,
 * so it costs nothing to run and also works for reports that were shared before this existed.
 */
export interface Finding {
  label: string;
  text: string;
  status: SignalStatus;
  url?: string;
  /** Google's credit, which must stay with warnings based on its threat lists. */
  advisory?: Advisory;
}

export interface ReportBrief {
  /** Name of the report, e.g. "Website check report". */
  title: string;
  /** What was checked. */
  subject: string;
  checkedAt: string;
  /** One line that answers the question. */
  answer: string;
  /** A short paragraph with the numbers and context behind the answer. */
  summary: string;
  findingsTitle: string;
  findings: Finding[];
  /** Results that speak for the thing checked. */
  inFavour: Finding[];
  actions: string[];
  /** Checks that gave no answer, so the reader knows what the result leaves out. */
  notChecked: string[];
  facts: FactGroup[];
  /** Quotes from the message that push the reader. Only right after a check. */
  clues?: Clue[];
  /** What to do if it already worked on the reader. */
  recovery?: Step[];
  /** What the site says about itself, when its page could be read. */
  page?: PageView;
  /** What made up the risk score. Empty when no score is shown. */
  score: ScorePart[];
  /** Who can take it down. */
  report: Place[];
  /** Free places that know more. */
  lookups: Place[];
  /** What the reader could add for a firmer answer. */
  tips: string[];
}

const MAX_FINDINGS = 6;
const MAX_IN_FAVOUR = 5;
/** Notes that add this much risk are worth a line in the summary. */
const NOTABLE_WEIGHT = 10;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (items: string[]) => (items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const unique = (items: string[]) => [...new Set(items)];

const toFinding = (s: Signal): Finding => ({ label: s.label, text: s.summary, status: s.status, url: s.source?.url, ...(s.advisory ? { advisory: s.advisory } : {}) });

/** Signals that count against the thing checked, most serious first. */
function concerns(signals: Signal[]): Signal[] {
  const rank: Partial<Record<SignalStatus, number>> = { danger: 0, warning: 1, info: 2 };
  return signals
    .filter((s) => s.status === "danger" || s.status === "warning" || (s.status === "info" && (s.weight ?? 0) >= NOTABLE_WEIGHT))
    .sort((a, b) => rank[a.status]! - rank[b.status]! || (b.weight ?? 0) - (a.weight ?? 0));
}

/** Passed checks, the most telling ones first. */
function passed(signals: Signal[], order: string[]): Finding[] {
  const place = (s: Signal) => (order.includes(s.id) ? order.indexOf(s.id) : order.length);
  return signals
    .filter((s) => s.status === "ok")
    .sort((a, b) => place(a) - place(b))
    .slice(0, MAX_IN_FAVOUR)
    .map(toFinding);
}

const unanswered = (signals: Signal[]) => unique(signals.filter((s) => s.status === "error" || s.status === "skipped").map((s) => s.label));

/** "Of the 14 checks that gave an answer, 2 found serious problems, 1 raised a warning and 11 raised no concern." */
function countsSentence(signals: Signal[]): string {
  const count = (status: SignalStatus) => signals.filter((s) => s.status === status).length;
  const [danger, warning, fine] = [count("danger"), count("warning"), count("ok") + count("info")];
  const answered = danger + warning + fine;
  if (!answered) return "None of the checks gave an answer.";
  const parts = [
    danger && `${danger} found ${danger === 1 ? "a serious problem" : "serious problems"}`,
    warning && `${warning} raised ${warning === 1 ? "a warning" : "warnings"}`,
    fine && `${fine} raised no concern`,
  ].filter((p): p is string => Boolean(p));
  return answered === 1 ? `One check gave an answer: it ${parts[0].slice(2)}.` : `Of the ${answered} checks that gave an answer, ${list(parts)}.`;
}

const LINK_ACTIONS: Record<Verdict, string[]> = {
  dangerous: [
    "Don't open it, log in or pay.",
    "If you typed a password there, change it now, and anywhere else you use the same one.",
    "If you shared card, bank or OTP details, call your bank and then 1930.",
  ],
  suspicious: [
    "Don't enter passwords, OTPs or card details there.",
    "Open the company's official site or app yourself instead of using this link.",
    "If someone sent you the link, ask them about it another way before you open it.",
  ],
  no_red_flags: [
    "Check that the address is exactly the one you expected.",
    "If a message rushed you here, open the company's site yourself.",
    "Don't share an OTP, a PIN or a card number just because this check found nothing.",
  ],
  incomplete: ["Treat the link with care until it can be checked.", "Try again in a few minutes."],
};

/** For a page that turned our server away, trying again rarely helps. */
const UNREAD_ACTIONS = [
  "If a message sent you this link, don't use it. Open the company's own site or app yourself.",
  "Check that the address is exactly the one you expected, letter by letter.",
  "Don't enter passwords, OTPs or card details there unless you are sure whose site it is.",
];

const PHONE_ONLY = "It showed computers an error, so we read the page it shows to phones.";
const isFlagged = (verdict: Verdict) => verdict === "dangerous" || verdict === "suspicious";

export function websiteBrief(report: ScanReport): ReportBrief {
  const worries = concerns(report.signals);
  const findings = worries.slice(0, MAX_FINDINGS).map(toFinding);
  if (report.model?.usedForVerdict) {
    findings.push({
      label: "Pattern of findings",
      text: `Taken together, the findings match past scam sites (${Math.round(report.model.phishingProbability * 100)}% estimate).`,
      status: "warning",
    });
  }
  const advisory = report.signals.some((s) => s.advisory);
  const known = report.signals.some((s) => s.category === "reputation" && s.status === "danger");
  const unopened = report.signals.some((s) => (s.id === "page" || s.id === "page-unread") && s.status === "error");
  const reason = report.signals.find((s) => s.id === "page-unread")?.summary;
  const answers: Record<Verdict, string> = {
    dangerous: advisory ? "Google lists this site as suspected of being dangerous. Don't open it." : known ? "This site is on a list of known dangerous sites. Don't open it." : "This is very likely a scam site. Don't enter any details.",
    suspicious: "This site shows warning signs of a scam. Don't trust it with your details.",
    no_red_flags: unopened ? "We found nothing wrong with the address, but we couldn't open the page, so nothing on it was checked." : findings.length ? `We didn't find signs of a scam, but ${findings.length === 1 ? "one thing is" : `${findings.length} things are`} worth a look.` : "We didn't find signs of a scam. New scam sites often pass every check, so decide for yourself before you log in or pay.",
    incomplete: unopened ? "We couldn't read this page, so we can't say if it's safe. We only checked its address and background." : "Too many checks failed, so we can't give a verdict yet.",
  };
  const redirected = report.finalUrl && hostOf(report.finalUrl) !== hostOf(report.url) ? hostOf(report.finalUrl) : null;
  // Without Google's list a clean result rests on much less, so say so next to it.
  const weakened = report.verdict === "no_red_flags" && report.signals.some((s) => s.id === "google-threats" && (s.status === "error" || s.status === "skipped")) && "Google's list of dangerous sites didn't answer this time, so this result is weaker than usual.";
  return {
    title: "Website check report",
    subject: report.hostname,
    checkedAt: report.checkedAt,
    answer: answers[report.verdict],
    summary: [reason, countsSentence(report.signals), redirected && `The link ends up at ${redirected}.`, report.page?.seenAs === "phone" && PHONE_ONLY, readSentence(report), weakened].filter(Boolean).join(" "),
    findingsTitle: report.verdict === "dangerous" || report.verdict === "suspicious" ? "Why we think so" : "Worth a look",
    findings,
    // Clean results next to a "dangerous" verdict would only be misread as reassurance.
    inFavour: report.verdict === "dangerous" ? [] : passed(report.signals, ["google-threats", "known-scams", "community", "domain-age", "popularity", "lookalike", "page-content", "site-read", "https"]),
    actions: unopened && report.verdict === "incomplete" ? UNREAD_ACTIONS : LINK_ACTIONS[report.verdict],
    notChecked: unanswered(report.signals),
    facts: websiteGroups(report),
    recovery: isFlagged(report.verdict) ? recoverySteps("website") : [],
    page: report.page,
    score: isFlagged(report.verdict) ? scoreParts(report.signals) : [],
    report: takedownPlaces(report),
    lookups: websiteLookups(report),
    tips: [],
  };
}

/** How much of the site the answer rests on. */
function readSentence(report: ScanReport): string | false {
  const read = report.site?.pages.filter((p) => p.result === "read").length ?? 0;
  return read > 0 && `We read ${plural(read + 1, "page")} of the site, not only the one you gave.`;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function countIdentifiers(ids: MessageReport["identifiers"]): string {
  const phones = ids.filter((i) => i.kind === "phone").length;
  const upis = ids.length - phones;
  return list([phones && plural(phones, "phone number"), upis && plural(upis, "UPI ID")].filter((p): p is string => Boolean(p)));
}

export function messageBrief(report: MessageReport, message?: string): ReportBrief {
  const what = report.kind === "email" ? "email" : report.kind === "identifier" ? (report.identifiers[0]?.kind === "upi" ? "UPI ID" : "number") : "message";
  const type = report.signals.find((s) => s.id.startsWith("type-"));
  const typeAdvice = type?.summary.replace(/^This matches a common scam in India\.\s*/, "");
  const flagged = isFlagged(report.verdict);
  const link = mainLink(report);
  const page = link?.report?.page;
  const worries = concerns(report.signals);
  const answers: Record<Verdict, string> = {
    dangerous: `This ${what} is very likely a scam. Don't reply, click, call back or pay.`,
    suspicious: `This ${what} has warning signs of a scam.`,
    // Most scam numbers have never been reported here, so a clean lookup says very little.
    no_red_flags:
      report.kind === "identifier"
        ? `Nobody has reported this ${what} to us. Most scam numbers and IDs are never reported, so this tells you very little.`
        : `We didn't find signs of a scam in this ${what}. A new or carefully written scam can still look like this.`,
    incomplete: `We couldn't check everything in this ${what}, so we can't say if it's safe.`,
  };

  const context: string[] = [];
  if (type) context.push(`It matches a scam we know: ${type.label}.`);
  if (report.links.length) {
    const unread = report.links.filter((l) => l.verdict === "incomplete").length;
    const bad = report.links.filter((l) => l.verdict === "dangerous" || l.verdict === "suspicious").length;
    context.push(`We checked ${plural(report.links.length, "link")} in it and ${bad ? `${bad} ${bad === 1 ? "looks" : "look"} unsafe` : unread ? `couldn't read the page behind ${unread === 1 ? "one" : unread} of them` : "found no warning signs"}.`);
  }
  if (link?.report) context.push(linkSentence(link.report));
  if (page?.seenAs === "phone") context.push(PHONE_ONLY);
  if (report.identifiers.length) {
    const reported = report.identifiers.filter((i) => i.reporters > 0).length;
    const subject = report.kind === "identifier" ? `This ${what}` : `It contains ${countIdentifiers(report.identifiers)}, and ${reported || "none"}`;
    context.push(report.kind === "identifier" ? `${subject} has ${reported ? `been reported to Trustek by ${plural(report.identifiers[0].reporters, "person", "people")}` : "not been reported to Trustek"}.` : `${subject} ${reported === 1 || !reported ? "has" : "have"} been reported to Trustek.`);
  }
  if (!context.length) context.push(worries.length ? countsSentence(report.signals) : "It has no scam wording, risky links or reported numbers.");

  return {
    title: report.kind === "email" ? "Email check report" : report.kind === "identifier" ? "Number check report" : "Message check report",
    subject: report.kind === "identifier" ? (report.identifiers[0]?.display ?? "A number or UPI ID") : `The ${what} you pasted`,
    checkedAt: report.checkedAt,
    answer: answers[report.verdict],
    summary: context.join(" "),
    findingsTitle: flagged ? "Why we think so" : "Worth a look",
    // The scam type's advice moves to "What to do", so it isn't said twice.
    // The link's own findings say more than "suspicious link", so they take its place.
    findings: worries.flatMap((s) => (s.id === "link-check" && link?.report && s.summary.startsWith(link.url) ? concerns(link.report.signals).map((c) => ({ ...c, label: `Link: ${c.label}` })) : [s])).slice(0, MAX_FINDINGS).map((s) => (s === type ? { ...toFinding(s), text: typeof s.details?.why === "string" ? s.details.why : "The wording matches a scam that is common in India." } : toFinding(s))),
    inFavour: report.verdict === "dangerous" ? [] : passed(report.signals, []),
    actions: flagged
      ? [typeAdvice, link && isFlagged(link.verdict) && "Don't open the link, and don't forward the message.", "Don't share OTPs, PINs or card details, and don't pay.", "If you already paid or shared details, call your bank and then 1930."].filter((a): a is string => Boolean(a))
      : ["If someone is rushing you, stop and call the company on a number you already know.", "Never share an OTP or PIN, whoever asks."],
    notChecked: unanswered(report.signals),
    facts: messageFacts(report),
    // Honest messages use some of the same words, so they are only pointed out next to a warning.
    clues: flagged && message ? clues(message) : [],
    recovery: flagged && report.kind !== "identifier" ? recoverySteps("message") : [],
    page,
    score: flagged ? messageScore(report) : [],
    report: messagePlaces(report),
    lookups: messageLookups(report, message),
    tips: messageTips(report),
  };
}

/** When the link alone made the score, show what made up the link's score. */
function messageScore(report: MessageReport): ScorePart[] {
  const parts = scoreParts(report.signals);
  const link = mainLink(report);
  return parts.length === 1 && link?.report && link.riskScore === report.riskScore && report.signals.some((s) => s.id === "link-check" && (s.weight ?? 0) > 0) ? scoreParts(link.report.signals) : parts;
}

export function newsBrief(report: NewsReport): ReportBrief {
  const onTopic = report.factChecks.filter((f) => f.relevance >= 0.5);
  const similar = onTopic.length ? undefined : report.factChecks.find((f) => f.close && f.ratingText);
  const searched = report.signals.some((s) => s.id === "fact-checks" && s.status !== "error" && s.status !== "skipped");
  const context: string[] = [];
  if (report.frontPage) context.push("News check looks at one story at a time.");
  else if (report.addressOnly) context.push(`The link goes to ${report.outlet.name ?? report.outlet.domain}, but a link's wording doesn't prove the story was published there. Open it to see.`);
  else if (report.outlet.domain) context.push(`The story was published by ${report.outlet.name ?? report.outlet.domain}${report.outlet.established ? ", an established outlet" : ""}.`);
  if (searched) context.push(onTopic.length ? `We found ${plural(onTopic.length, "published fact-check")} of this claim, from ${list(unique(onTopic.map((f) => f.publisher)).slice(0, 3))}.` : similar
      ? `We found no fact-check of this exact claim, but ${similar.publisher} looked into a similar one and rated it "${similar.ratingText}". It may or may not be the same story.`
      : "We found no published fact-check of this exact claim.");
  if (report.coverage) {
    const { independentSites: n, establishedSites: est, since } = report.coverage;
    const period = since ? `since ${since.slice(0, 10)}` : "in the last three months";
    context.push(n ? `${sentence(plural(n, "other site"))} reported a matching story ${period}${est.length ? `, including ${list(est.slice(0, 3))}` : ""}.` : `${since ? "We didn't find a matching story on other news sites" : "No other news site reported a matching story"} ${period}.`);
  }
  if (report.reading?.articles.length) {
    const { articles, claims } = report.reading;
    const backed = claims.filter((c) => c.agree.length).length;
    context.push(`We read ${articles.length} of those articles in full and compared ${plural(claims.length, "claim")}: ${backed ? `${backed} ${backed === 1 ? "is" : "are"} backed up there` : "none is clearly backed up there"}.`);
  }
  if (!context.length) context.push("We found too little to go on.");

  // Fact-checks come first whether they help or hurt, then anything suspicious.
  const main = report.signals.filter((s) => (s.id === "fact-checks" || s.id === "image-match") && (s.status === "danger" || s.status === "ok"));
  // The summary already covers coverage elsewhere.
  const rest = concerns(report.signals).filter((s) => !main.includes(s) && s.id !== "coverage");
  const findings = [...main, ...rest].slice(0, MAX_FINDINGS).map(toFinding);

  const share = "Don't share it as fact.";
  const actions: Record<NewsReport["verdict"], string[]> = {
    rated_false: ["Don't share it.", "If someone sent it to you, send them the fact-check."],
    rated_misleading: ["Read the fact-check before you share it: part of the story is wrong or missing."],
    rated_true: ["Read the fact-check for the full context."],
    satire: ["Enjoy it as a joke, and don't share it as news."],
    widely_reported: ["Compare how two or three outlets tell it. Early details often change."],
    known_outlet: ["Read past the headline before you share it.", "For something important, check whether a second outlet has it too."],
    unverified: [share, "Look for the story on outlets you trust, and check again in a day."],
    cant_tell: report.frontPage ? ["Open the story you want checked, copy its link and paste that here."] : [share, "Look for the story on outlets you trust before you decide."],
  };
  return {
    title: "News check report",
    subject: report.title || report.url || "The image you uploaded",
    checkedAt: report.checkedAt,
    answer: report.headline,
    summary: context.join(" "),
    findingsTitle: "What we found",
    findings,
    inFavour: [],
    actions: similar ? [`Open the ${similar.publisher} fact-check below and see if it's about the same thing.`, ...actions[report.verdict]] : actions[report.verdict],
    notChecked: unanswered(report.signals),
    facts: newsGroups(report),
    score: [],
    report: [],
    lookups: newsLookups(report),
    tips: newsTips(report),
  };
}

const PLATFORMS: Record<string, string> = { amazon: "Amazon", flipkart: "Flipkart" };

export function reviewBrief(report: ReviewReport): ReportBrief {
  const { reviews, flagged } = report.counts;
  const { average, adjusted } = report.rating;
  const context: string[] = [];
  if (report.verdict !== "job_scam") {
    const from = report.platform ? ` from ${PLATFORMS[report.platform] ?? report.platform}` : "";
    context.push(`We read ${plural(reviews, "review")}${from}, and ${flagged ? `${flagged} ${flagged === 1 ? "looks" : "look"} unreliable` : "none looks unreliable on its own"}.`);
    if (flagged && average !== null && adjusted !== null) {
      context.push(adjusted === average ? `The rating stays at ${average} stars without ${flagged === 1 ? "it" : "them"}.` : `Without ${flagged === 1 ? "it" : "them"}, the rating goes from ${average} to ${adjusted} stars.`);
    }
    const complaints = report.themes.complaints.slice(0, 2).map((c) => c.replace(/\s*\(\d+\)$/, ""));
    if (complaints.length) context.push(`The most common ${complaints.length === 1 ? "complaint mentions" : "complaints mention"} ${list(complaints.map((c) => `"${c}"`))}.`);
  } else {
    context.push("The text isn't a set of product reviews. It's an offer to pay you for posting reviews or likes, which is a common way to steal money.");
  }
  const worries = concerns(report.signals);
  const actions: Record<ReviewReport["verdict"], string[]> = {
    coordinated: ["Don't rely on the star rating.", "Read the 2 to 4 star reviews that describe real use.", "Compare the product on another shop before you buy."],
    some_warning_signs: ["Read the critical reviews before you buy.", "Give more weight to reviews that describe real use."],
    no_unusual_patterns: ["Read a few critical reviews too. Careful fakes can pass every check."],
    too_little: ["Paste at least 10 reviews, with their stars and dates, for a firmer answer."],
    job_scam: ["Don't reply, and never pay to unlock a task or a payout.", "If you already paid, call your bank and then 1930."],
  };
  return {
    title: "Review check report",
    subject: report.productTitle ?? (report.verdict === "job_scam" ? "The message you pasted" : report.platform ? `${PLATFORMS[report.platform] ?? report.platform} reviews` : "The reviews you pasted"),
    checkedAt: report.checkedAt,
    answer: report.headline,
    summary: context.join(" "),
    findingsTitle: report.verdict === "no_unusual_patterns" || report.verdict === "too_little" ? "Worth a look" : "Why we think so",
    findings: worries.slice(0, MAX_FINDINGS).map(toFinding),
    inFavour: report.verdict === "job_scam" || report.verdict === "coordinated" ? [] : passed(report.signals, ["copied-text", "burst"]),
    actions: actions[report.verdict],
    notChecked: unanswered(report.signals),
    facts: [{ title: "Key facts", facts: reviewFacts(report) }],
    score: [],
    report: [],
    lookups: reviewLookups(report),
    tips: reviewTips(report),
  };
}

/** The report as plain text, for pasting into a chat, an email or a complaint. */
export function briefText(brief: ReportBrief, verdictLabel: string, tr: (text: string) => string = (text) => text): string {
  const block = (title: string, lines: string[]) => (lines.length ? [`${tr(title)}:`, ...lines.map((l) => `- ${l}`), ""] : []);
  const text = (value: string) => defang(tr(value));
  return [
    `Trustek Shield: ${tr(brief.title)}`,
    // Broken up so a pasted report never turns a scam address back into a link.
    `${tr("Checked")}: ${text(brief.subject)}`,
    `${tr("When")}: ${new Date(brief.checkedAt).toLocaleString()}`,
    "",
    `${tr("Result")}: ${tr(verdictLabel)}`,
    tr(brief.answer),
    text(brief.summary),
    "",
    ...block(brief.findingsTitle, brief.findings.map((f) => `${tr(f.label)}: ${text(f.text)}${f.advisory ? ` (${f.advisory.text}: ${f.advisory.url})` : ""}`)),
    ...block("In its favour", brief.inFavour.map((f) => `${tr(f.label)}: ${text(f.text)}`)),
    ...block("What to do", brief.actions.map(tr)),
    ...block("If you already opened it, paid or shared something", (brief.recovery ?? []).map((s) => `${tr(s.when)}: ${tr(s.then)}`)),
    ...brief.facts.flatMap((g) => block(g.title, g.facts.map((f) => `${tr(f.label)}: ${f.plain ? tr(f.value) : text(f.value)}`))),
    ...(brief.page?.title ? block("What the page says", [defang(brief.page.title)]) : []),
    ...block("Not checked", brief.notChecked.map(tr)),
  ]
    .join("\n")
    .trim();
}

const defang = (text: string) => text.replace(/https?:\/\//g, (m) => m.replace("tt", "xx")).replace(/(?<=[\p{L}\p{N}])\.(?=\p{L}{2,})/gu, "[.]");
