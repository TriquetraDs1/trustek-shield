import type { MessageReport, NewsReport, ReviewReport, ScanReport } from "@/lib/scan/client";
import type { PageView, Signal, SignalStatus } from "../../../supabase/functions/_shared/scan/types.ts";
import { HELPLINES } from "@/lib/company";

/**
 * The background part of a report: facts in a table, how the score came about, who can act on it,
 * and where to look further. Like the summary, it only repeats what the check itself found, and
 * leaves a line out when there is no answer for it (older shared reports have fewer).
 */
export interface Fact {
  label: string;
  value: string;
  /** Safe to copy as it is. Everything else is copied with its addresses broken up. */
  plain?: boolean;
  /** Where the reader can see it for themselves. */
  url?: string;
}

export interface FactGroup {
  title: string;
  facts: Fact[];
}

export interface Place {
  label: string;
  text: string;
  url: string;
}

export interface ScorePart {
  label: string;
  status: SignalStatus;
  weight: number;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const facts = (rows: Array<[string, string | null | undefined | false, boolean?]>): Fact[] =>
  rows.flatMap(([label, value, plain]) => (value ? [{ label, value, ...(plain ? { plain } : {}) }] : []));

/** "28 Nov 2026", the same for every reader. */
export function day(iso: unknown): string | null {
  const date = new Date(typeof iso === "string" ? iso : NaN);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function age(from: string, to: string): string {
  const days = Math.max(0, Math.floor((Date.parse(to) - Date.parse(from)) / 86_400_000));
  if (days < 60) return plural(days, "day");
  return days < 730 ? plural(Math.floor(days / 30.44), "month") : plural(Math.floor(days / 365.25), "year");
}

const LISTED: Partial<Record<SignalStatus, string>> = { ok: "Not listed", danger: "Listed", warning: "Reported", error: "Didn't answer", skipped: "Not checked" };

export function answeredCount(signals: Signal[]): string {
  const answered = signals.filter((s) => s.status !== "error" && s.status !== "skipped").length;
  return `${answered} of ${signals.length}`;
}

export function websiteFacts(report: ScanReport): Fact[] {
  const find = (id: string) => report.signals.find((s) => s.id === id);
  const domain = find("domain-age")?.details;
  const hosting = find("hosting")?.details;
  const certificates = find("certificate-history")?.details;
  const listed = (id: string) => LISTED[find(id)?.status as SignalStatus];
  const registered = text(domain?.registered);
  const covered = Array.isArray(certificates?.addressesCovered) ? (certificates.addressesCovered as string[]).filter((n) => n.replace(/^\*\./, "") !== report.registrableDomain && n !== report.hostname) : [];
  const google = find("google-threats");
  return facts([
    ["Website", report.registrableDomain ?? report.hostname],
    ["Registered", registered && `${day(registered)}, ${age(registered, report.checkedAt)} before this check`],
    ["Sold by (registrar)", text(domain?.registrar)],
    ["Registrar's complaint desk", [text(domain?.registrarAbuseEmail), text(domain?.registrarAbusePhone)].filter(Boolean).join(", "), true],
    ["Hosted through", hosting && `${text(hosting.network)}${hosting.hidesServer ? " (hides the real server)" : ""}`],
    ["IP address", text(hosting?.ipAddress), true],
    ["Other names on its certificates", covered.slice(0, 5).join(", ")],
    ["Google's dangerous-site lists", google?.status === "danger" ? "Listed as suspected" : listed("google-threats")],
    ["Known scam lists", listed("known-scams")],
    ["Trustek reports", listed("community")],
    ["Checks that answered", answeredCount(report.signals)],
  ]);
}

/** What the page is built from, in words. */
export function pageFacts(page: PageView | undefined): Fact[] {
  const inside = page?.inside;
  if (!inside) return [];
  return facts([
    ["Asks for", page.asksFor.join(", ")],
    ["Sends what you type to", inside.formsSendTo.join(", ")],
    ["Offers an app file (APK)", inside.appFiles > 0 && "Yes. Never install an app from a web page."],
    ["Links to chats on", inside.chats.join(", ")],
    ["Loads code from", inside.loadsFrom.join(", ")],
    ["Tracking IDs", inside.trackingIds.join(", "), true],
    ["Contact, privacy or terms page", inside.hasPolicies ? "Linked" : "None linked on this page"],
  ]);
}

/** "Contact page: Contact us, 240 words." for each page the full read opened. */
export function pagesRead(report: ScanReport): Fact[] {
  return (report.site?.pages ?? []).map((p) => ({
    label: p.kind,
    value: [
      new URL(p.url).pathname,
      p.result === "missing" ? "The site links to it, but it doesn't exist." : p.result === "no_answer" ? "Didn't open." : `${p.title ? `"${p.title}", ` : ""}${plural(p.words, "word")}.${p.asksFor.length ? ` Asks for ${p.asksFor.join(" and ")}.` : ""}`,
    ].join(": "),
  }));
}

/** Who runs the site, going by the site itself. */
export function ownerFacts(report: ScanReport): Fact[] {
  const site = report.site;
  if (!site) return [];
  const read = site.pages.filter((p) => p.result === "read").length + 1;
  return facts([
    ["Read in total", `${plural(read, "page")}, ${plural(site.words, "word")}${site.scripts ? ` and ${plural(site.scripts, "script")}` : ""}`],
    ["Phone numbers", site.phones.join(", ") || "None found", true],
    ["Email addresses", site.emails.join(", ") || "None found"],
    ["UPI IDs", site.upiIds.join(", "), true],
    ...site.companyNumbers.map((n): [string, string, boolean] => [n.kind === "GST" ? "GST number" : "Company number (CIN)", `${n.value}. ${n.valid ? `${n.says}, going by the number. Anyone can copy a real number, so look it up.` : "This can't be a real number."}`, true]),
    ["Left over from a template", site.leftovers.join(", ")],
  ]);
}

/** Dated events in the site's life, oldest first. */
export function siteHistory(report: ScanReport): Fact[] {
  const details = (id: string) => report.signals.find((s) => s.id === id)?.details;
  const events: Array<[unknown, string]> = [
    [details("domain-age")?.registered, "Domain registered"],
    [details("certificate-history")?.oldestCurrentCertificate, "Oldest certificate still in use was issued"],
    [details("known-scams")?.since, "First seen on a public scam list"],
    [details("community")?.since ?? details("community")?.firstSeen, "First seen by Trustek"],
    [report.checkedAt, "Checked for this report"],
    [details("domain-age")?.expires, "Registration runs out unless it's renewed"],
  ];
  const dated = events.flatMap(([when, what]) => {
    const label = day(when);
    return label ? [{ at: Date.parse(when as string), label, value: what, plain: true }] : [];
  });
  // The check itself is no history.
  return dated.length < 2 ? [] : dated.sort((a, b) => a.at - b.at).map(({ label, value, plain }) => ({ label, value, plain }));
}

const siteGroups = (report: ScanReport): FactGroup[] =>
  [
    { title: "Who runs it, going by the site", facts: ownerFacts(report) },
    { title: "Other pages we read", facts: pagesRead(report) },
    { title: "Inside the page", facts: pageFacts(report.page) },
    { title: "History of the site", facts: siteHistory(report) },
  ].filter((g) => g.facts.length > 0);

export const websiteGroups = (report: ScanReport): FactGroup[] => [{ title: "Key facts", facts: websiteFacts(report) }, ...siteGroups(report)];

export interface Step {
  when: string;
  then: string;
}

/** For someone who finds out too late. Only shown with a warning. */
export function recoverySteps(kind: "website" | "message"): Step[] {
  return [
    { when: "Only opened it", then: "Close the page. Opening it rarely does harm by itself, but don't install or allow anything it offered." },
    { when: "Typed a password", then: "Change it on the real site now, and anywhere else you use the same one. Turn on two-step login." },
    { when: "Shared card details, an OTP or a PIN", then: `Call your bank on the number printed on your card and have the card or UPI blocked. Then call ${HELPLINES.phone}.` },
    { when: "Paid", then: `Call ${HELPLINES.phone} straight away and complain at cybercrime.gov.in. The sooner you do, the better the chance the money can be stopped. Keep the transaction number and screenshots.` },
    { when: "Installed an app", then: "Switch on flight mode, remove the app, and call your bank from another phone. If it won't go, back up your photos and reset the phone." },
    ...(kind === "message" ? [{ when: "Forwarded it", then: "Tell those people it's a scam and delete it from the groups you sent it to." }] : []),
  ];
}

/** The link in a message that matters most: the one with the worst result. */
export function mainLink(report: MessageReport) {
  return [...report.links].sort((a, b) => b.riskScore - a.riskScore)[0];
}

export function messageFacts(report: MessageReport): FactGroup[] {
  const type = report.signals.find((s) => s.id.startsWith("type-"));
  const { background, names } = report;
  const link = mainLink(report);
  const groups: FactGroup[] = [
    {
      title: "Key facts",
      facts: facts([
        ["Kind of scam", type?.label],
        ["Names this organisation", names?.name],
        ["Its real sites", names && (names.sites[0].startsWith(".") ? `Addresses ending in ${names.sites.join(" or ")}` : names.sites.join(", ")), true],
        ["Where the message sends you", names && names.linksMatch !== null && link && `${link.report?.registrableDomain ?? new URL(link.url).hostname}, ${names.linksMatch ? "which belongs to them" : "which isn't one of those"}`],
        ["How it works", background?.how],
        ["Seen on Trustek", background && background.checks > 0 && `${plural(background.checks, "check")} matched this kind in the last ${background.days} days`],
        ["News reports about it", background && background.reports.length > 0 && `${background.reports.length}, listed below`],
        ["Links inside", report.kind !== "identifier" && (report.links.length ? String(report.links.length) : "None")],
        ...report.identifiers.map((id): [string, string] => [
          id.display,
          [id.about, id.reporters ? `Reported to Trustek by ${plural(id.reporters, "person", "people")}.` : "Nobody has reported it to Trustek."].filter(Boolean).join(id.about?.endsWith(".") ? " " : ". "),
        ]),
        // With a link, most of the checking is on the link, and its own table says how much was checked.
        ["Checks that answered", !link?.report && answeredCount(report.signals)],
      ]),
    },
  ];
  if (link?.report) groups.push({ title: report.links.length > 1 ? "About the riskiest link" : "About the link", facts: websiteFacts(link.report) }, ...siteGroups(link.report));
  return groups;
}

export function newsFacts(report: NewsReport): Fact[] {
  const same = report.factChecks.filter((f) => f.relevance >= 0.5);
  const { coverage } = report;
  const checked = report.signals.some((s) => s.id === "fact-checks" && s.status !== "error" && s.status !== "skipped");
  return facts([
    ["Published by", report.outlet.domain && `${report.outlet.name ?? report.outlet.domain}${report.outlet.established ? " (established outlet)" : report.outlet.satire ? " (satire site)" : " (not on our list of established outlets)"}`],
    ["Written by", report.author],
    ["Published on", day(report.published)],
    ["Length", report.reading && report.reading.words > 0 && plural(report.reading.words, "word")],
    ["Claims compared", report.claims.length > 0 && String(report.reading?.claims.length ?? report.claims.length)],
    ["Fact-checks of this claim", checked && (same.length ? `${same.length}, from ${[...new Set(same.map((f) => f.publisher))].slice(0, 4).join(", ")}` : "None found")],
    ["Latest fact-check", day(same.map((f) => f.reviewDate ?? "").sort().pop())],
    ["Other sites with the story", coverage && String(coverage.independentSites)],
    ["Established outlets among them", coverage && coverage.independentSites > 0 && (coverage.establishedSites.slice(0, 5).join(", ") || "None")],
    ["First seen elsewhere", day(coverage?.firstSeen)],
    ["Checks that answered", answeredCount(report.signals)],
  ]);
}

const names = (items: string[]) => (items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

/** The story taken apart: every claim, the other articles, the fact-checks and the quotes. */
export function newsGroups(report: NewsReport): FactGroup[] {
  const key = { title: "Key facts", facts: newsFacts(report) };
  const { reading } = report;
  if (!reading) return [key];
  const compared = reading.articles.length;
  const left = [reading.unopened > 0 && `${reading.unopened} didn't open`, reading.offTopic > 0 && `${reading.offTopic} turned out to be about something else`].filter(Boolean).join(", ");
  return [
    key,
    {
      title: "Claim by claim",
      facts: reading.claims.map((c) => {
        const found = [
          c.rated && `${c.rated.publisher} rated this "${c.rated.ratingText}".`,
          c.agree.length > 0 && `${names(c.agree)} ${c.agree.length === 1 ? "says" : "say"} the same.`,
          ...c.differ.map((d) => (d.says ? `${d.outlet} puts it differently: "${d.says}"` : `This story says "${d.here}", ${d.outlet} says "${d.there}".`)),
        ].filter(Boolean);
        return { label: c.claim, value: found.join(" ") || (compared ? "Not in the other articles we read, and no fact-check found." : "No fact-check found, and no other article to compare it with."), ...(c.rated ? { url: c.rated.url } : {}) };
      }),
    },
    {
      title: "Other articles we read",
      facts: [...reading.articles.map((a) => ({ label: a.outlet, value: `${a.title}. ${[day(a.published), plural(a.words, "word")].filter(Boolean).join(", ")}.${a.copied ? " Mostly the same text as this story." : ""}`, url: a.url })), ...facts([["Not compared", left && `${left}.`]])],
    },
    {
      title: "What the fact-checks say",
      facts: reading.factChecks.map((f) => ({ label: f.publisher, value: `${f.exact ? "" : "About a similar claim. "}Rated "${f.rating}". ${f.says}`, url: f.url })),
    },
    {
      title: "Quotes in the story",
      facts: reading.quotes.map((q) => ({ label: `"${q.quote}"`, value: q.foundIn.length ? `Word for word in ${names(q.foundIn)} too.` : `Not in the ${compared === 1 ? "other article" : `${compared} other articles`} we read.` })),
    },
  ];
}

export function reviewFacts(report: ReviewReport): Fact[] {
  if (report.verdict === "job_scam") return [];
  const { counts, rating, stars, timeline } = report;
  const rated = Object.values(stars).reduce((a, b) => a + b, 0);
  const busiest = [...timeline].sort((a, b) => b.count - a.count)[0];
  const share = (n: number, of: number) => `${n} of ${of} (${Math.round((n / of) * 100)}%)`;
  return facts([
    ["Reviews read", String(counts.reviews)],
    ["Look unreliable", counts.reviews > 0 && share(counts.flagged, counts.reviews)],
    ["Average rating", rating.average !== null && `${rating.average} out of 5`],
    ["Without the unreliable ones", rating.adjusted !== null && counts.flagged > 0 && `${rating.adjusted} out of 5`],
    ["Five-star reviews", rated > 0 && share(stars["5"], rated)],
    ["One-star reviews", rated > 0 && share(stars["1"], rated)],
    ["Written between", timeline.length > 1 && `${day(timeline[0].date)} and ${day(timeline[timeline.length - 1].date)}`],
    ["Busiest day", timeline.length > 1 && busiest && `${day(busiest.date)}, ${plural(busiest.count, "review")} (${busiest.fiveStar} five-star)`],
    ["Groups of copied wording", String(report.duplicateGroups.length)],
    ["Checks that answered", answeredCount(report.signals)],
  ]);
}

/** One line on the link in a message: whose site it is, how new, and what it shows. */
export function linkSentence(report: ScanReport): string {
  const registered = text(report.signals.find((s) => s.id === "domain-age")?.details?.registered);
  const name = report.registrableDomain ?? report.hostname;
  return `The link goes to ${name}${registered ? `, a website registered ${age(registered, report.checkedAt)} before this check` : ""}.${report.page?.title ? ` Its page is titled "${report.page.title}".` : ""}`;
}

/** What each finding added to the risk score, largest first. */
export function scoreParts(signals: Signal[]): ScorePart[] {
  return signals
    .filter((s) => (s.weight ?? 0) > 0 && (s.status === "danger" || s.status === "warning" || s.status === "info"))
    .map((s) => ({ label: s.label, status: s.status, weight: Math.round(Math.min(s.weight!, 100)) }))
    .sort((a, b) => b.weight - a.weight);
}

const defangUrl = (url: string) => url.replace(/^http/, "hxxp").replace(/\./g, "[.]");

/** An email to the registrar's complaint desk, ready for the reader to look over and send themselves. */
function complaint(report: ScanReport, email: string): string {
  const reasons = report.signals.filter((s) => (s.status === "danger" || s.status === "warning") && !s.advisory).map((s) => `- ${s.summary}`);
  const domain = report.registrableDomain ?? report.hostname;
  const body = [
    `I am reporting a suspected scam website on a domain registered through you: ${defangUrl(domain)}`,
    "",
    `Address: ${defangUrl(report.url)}`,
    `Checked on: ${day(report.checkedAt)}`,
    report.page?.title && `Page title: ${report.page.title}`,
    report.page?.seenAs === "phone" && "The page opens on phones. Computers get an error.",
    reasons.length > 0 && `\nWhat was found:\n${reasons.join("\n")}`,
    "\nPlease look into it and suspend the domain if you agree.",
  ].filter((line) => typeof line === "string");
  return `mailto:${email}?subject=${encodeURIComponent(`Suspected scam website: ${defangUrl(domain)}`)}&body=${encodeURIComponent(body.join("\n").slice(0, 1500))}`;
}

const PIB: Place = { label: "PIB Fact Check", text: "The government's own fact-checkers. They answer questions about schemes and orders on WhatsApp, +91 87997 11259.", url: "https://factcheck.pib.gov.in/" };

/** Who can take a scam site down. Only for sites we warn about. */
export function takedownPlaces(report: ScanReport): Place[] {
  if (report.verdict !== "dangerous" && report.verdict !== "suspicious") return [];
  const details = (id: string) => report.signals.find((s) => s.id === id)?.details;
  const email = text(details("domain-age")?.registrarAbuseEmail);
  const registrar = text(details("domain-age")?.registrar);
  const places: Place[] = [];
  if (email) places.push({ label: `Email ${registrar ?? "the registrar"}`, text: "They sold the domain and can switch it off. This opens an email with the evidence filled in. Nothing is sent until you send it.", url: complaint(report, email) });
  if (details("hosting")?.network === "Cloudflare") places.push({ label: "Cloudflare abuse form", text: "The site runs through Cloudflare, which can put a warning in front of it and tell the real host.", url: "https://www.cloudflare.com/trust-hub/reporting-abuse/" });
  places.push({ label: "Google's phishing report", text: "If Google agrees, Chrome and other browsers warn everyone who opens it.", url: "https://safebrowsing.google.com/safebrowsing/report_phish/" });
  if (report.signals.some((s) => s.id === "government-giveaway")) places.push(PIB);
  return places;
}

export function messagePlaces(report: MessageReport): Place[] {
  const link = mainLink(report);
  return link?.report ? takedownPlaces(link.report) : [];
}

const search = (query: string) => `https://www.google.com/search?q=${encodeURIComponent(query)}`;

/** Free public tools that hold more on a website. They are given the site's name only, never the full link. */
export function websiteLookups(report: ScanReport): Place[] {
  const host = encodeURIComponent(report.hostname);
  const domain = report.registrableDomain && encodeURIComponent(report.registrableDomain);
  return [
    { label: "VirusTotal", text: "What dozens of security companies say about it.", url: `https://www.virustotal.com/gui/domain/${host}` },
    { label: "urlscan.io", text: "Screenshots and earlier scans, without opening the site yourself.", url: `https://urlscan.io/domain/${host}` },
    { label: "Google Safe Browsing status", text: "Google's own page on the site.", url: `https://transparencyreport.google.com/safe-browsing/search?url=${host}` },
    ...(domain
      ? [
          { label: "Registration record", text: "The full public WHOIS entry.", url: `https://www.whois.com/whois/${domain}` },
          { label: "Certificate log", text: "Every certificate issued for it, which shows its other addresses.", url: `https://crt.sh/?q=${domain}` },
          { label: "Wayback Machine", text: "What the site looked like before, if it existed.", url: `https://web.archive.org/web/*/${domain}` },
        ]
      : []),
    ...(report.site?.companyNumbers.some((n) => n.kind === "GST") ? [{ label: "GST number search", text: "Type in the GST number above to see which business it belongs to.", url: "https://services.gst.gov.in/services/searchtp" }] : []),
    ...(report.site?.companyNumbers.some((n) => n.kind === "CIN") ? [{ label: "Company register (MCA)", text: "Choose MCA Services, then company master data, and type in the company number above to see its name and address.", url: "https://www.mca.gov.in/" }] : []),
    { label: "Search for complaints", text: "What other people have written about it.", url: search(`"${report.registrableDomain ?? report.hostname}" scam`) },
  ];
}

/** A short piece of the message to search for, without links, numbers or email addresses. */
export function searchPhrase(message: string): string | null {
  const lines = message
    .replace(/(https?:\/\/|www\.)\S+|\S+@\S+/g, " ")
    .split(/[\n.!?।]+/)
    .map((l) => l.replace(/\+?\d[\d\s-]{5,}\d/g, " ").replace(/["“”*_]/g, "").replace(/\s+/g, " ").trim());
  const best = lines.find((l) => l.split(" ").length >= 5);
  return best ? best.split(" ").slice(0, 14).join(" ") : null;
}

/** `message` is only known right after the check, because messages aren't stored. */
export function messageLookups(report: MessageReport, message?: string): Place[] {
  const phrase = message && report.kind !== "identifier" ? searchPhrase(message) : null;
  const link = mainLink(report);
  return [
    ...(phrase
      ? [
          { label: "Search for the wording", text: `Looks for "${phrase}" on Google, to see if others got it too.`, url: search(`${phrase} scam`) },
          { label: "Fact Check Explorer", text: "Published fact-checks that mention the same thing.", url: `https://toolbox.google.com/factcheck/explorer/search/${encodeURIComponent(phrase)}` },
        ]
      : []),
    ...(report.identifiers.length ? [{ label: "Suspect Search", text: "The cybercrime portal has a search that shows if a number, UPI ID or bank account is linked to cybercrime complaints.", url: HELPLINES.cybercrime }] : []),
    ...(link?.report ? websiteLookups(link.report) : []),
  ];
}

export function newsLookups(report: NewsReport): Place[] {
  const topic = (report.title || report.claims[0] || "").slice(0, 150).trim();
  return [
    ...(topic
      ? [
          { label: "Fact Check Explorer", text: "Google's search across published fact-checks.", url: `https://toolbox.google.com/factcheck/explorer/search/${encodeURIComponent(topic)}` },
          { label: "Indian fact-checkers", text: "The same claim on BOOM, Alt News, Factly and Vishvas News.", url: search(`${topic} (site:boomlive.in OR site:altnews.in OR site:factly.in OR site:vishvasnews.com)`) },
          { label: "Google News", text: "Who else reports it, and since when.", url: `https://news.google.com/search?q=${encodeURIComponent(topic)}` },
        ]
      : []),
    PIB,
    { label: "Reverse image search", text: "Upload the picture to see where it was used first.", url: "https://images.google.com/" },
  ];
}

export function reviewLookups(report: ReviewReport): Place[] {
  if (report.verdict === "job_scam") return [];
  return [
    ...(report.productTitle
      ? [
          { label: "Complaints about it", text: "Problems people describe outside the shop.", url: search(`"${report.productTitle}" complaint OR problem`) },
          { label: "Video reviews", text: "See the product in use before you buy.", url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${report.productTitle} review`)}` },
        ]
      : []),
    { label: "National Consumer Helpline", text: "If the seller won't refund you, call 1915 or complain here. It's run by the government.", url: "https://consumerhelpline.gov.in/" },
  ];
}

/** What the reader could add to get a firmer answer next time. */
export function messageTips(report: MessageReport): string[] {
  if (report.kind === "identifier") return ["Paste the message or say what the caller wanted. The wording tells much more than a number."];
  return [
    ...(report.kind === "email" && !report.signals.some((s) => /^(spf|dkim|dmarc|email|sender|reply)/.test(s.id)) ? ["Paste the full original email (in Gmail: ⋮, then Show original), so the sender can be checked too."] : []),
    ...(!report.identifiers.length ? ["Add the number or name it came from. Numbers and UPI IDs are looked up too."] : []),
    ...(!report.links.length && report.kind === "message" ? ["If it had a link or button, include the address."] : []),
  ];
}

export function reviewTips(report: ReviewReport): string[] {
  const { reviews, withStars, withDates } = report.counts;
  if (report.verdict === "job_scam" || !reviews) return [];
  return [
    ...(reviews < 10 ? ["Paste at least 10 reviews. Patterns don't show in fewer."] : []),
    ...(withDates < reviews / 2 ? ["Include the dates. Fake reviews often arrive on the same few days."] : []),
    ...(withStars < reviews / 2 ? ["Include the stars, so the rating can be worked out again without the unreliable ones."] : []),
    ...(!report.productTitle ? ["Fill in the product name, to see if the reviews describe that product."] : []),
  ];
}

export function newsTips(report: NewsReport): string[] {
  return report.url ? [] : ["If you have a link to the story, check that too. Then we can look at who published it and when."];
}
