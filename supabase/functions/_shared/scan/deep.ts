import { parsePhone, extractUpiIds } from "../message/identifiers.ts";
import { BRANDS } from "./brands.ts";
import { asksForSecrets, contentSignals, decodeEntities, fetchPage, giveawaySignal, phishingKitSignal, secretsAsked, shorten, titleOf, unreadReason, visibleText, type FetchedPage } from "./checks/page.ts";
import { isOfficial } from "./checks/lookalike.ts";
import { companyNumbers } from "./company.ts";
import { parseTarget, redactUrl, registrableDomainOf, type ParsedTarget } from "./url.ts";
import type { FetchLike, ScanDeps, Signal, SitePage, SiteReading } from "./types.ts";

/**
 * The full read: opens the rest of a site (contact, sign-in, policy and payment pages, and its own scripts)
 * and compares what they say. Runs only when a person checks one site, because it makes many requests.
 */

const MAX_PAGES = 8;
const MAX_SCRIPTS = 5;
/** Pages and scripts are read up to here. The part that matters is near the start, and reading costs time. */
const MAX_PAGE_BYTES = 400_000;
const MAX_SCRIPT_BYTES = 800_000;
/** Everything the full read does has to fit in this, however slow the site is. */
const TIME_LIMIT_MS = 12_000;

const KINDS: Array<[kind: string, pattern: RegExp]> = [
  ["Contact page", /contact|reach-?us|संपर्क/i],
  ["Sign-in page", /log-?in|sign-?in|my-?account/i],
  ["Payment page", /check-?out|payment|\bpay\b|pay-?now|recharge|deposit/i],
  ["Application form", /apply|\bkyc\b|verif(y|ication)|claim|regist(er|ration)|sign-?up/i],
  ["App download page", /download|\bapp\b|\bapk\b/i],
  ["About page", /about|who-we-are|company-?profile/i],
  ["Refund policy", /refund|return-?policy|cancellation|shipping/i],
  ["Privacy policy", /privacy/i],
  ["Terms", /terms|conditions|\btnc\b/i],
];

/** Opening these could change something for whoever owns the link. */
const ACTION = /log-?out|sign-?out|unsubscribe|delete|remove|add-?to-?cart|confirm|activate|reset|token|session|callback|oauth/i;
/** Addresses like index.php?page=contact are pages. Anything longer could carry someone's private code. */
const PLAIN_QUERY = /^(\?(page|p|route|view|id|q)=[\w/-]{1,40})?$/i;
const NOT_A_PAGE = /\.(pdf|jpe?g|png|gif|svg|webp|zip|apk|exe|dmg|docx?|xlsx?|pptx?|mp[34]|css|js|xml|json|ico)$/i;

const LINK = /<a\b[^<>]{0,400}?\bhref\s*=\s*["']?([^"'\s<>]{1,500})[^<>]{0,400}>/gi;
const SCRIPT = /<script\b[^<>]{0,300}?\bsrc\s*=\s*["']?([^"'\s<>]{1,500})/gi;
/** Everyone's code. Nothing about this site is in it. */
const LIBRARY = /jquery|bootstrap|swiper|slick|owl\.|modernizr|polyfill|popper|fancybox|lightbox|aos\.|gsap|wow\.|moment|lodash|chart|recaptcha|gtm|analytics|wp-(includes|emoji|embed)|webpack-runtime|framework-|runtime[.~-]/i;

const TELEGRAM_BOT = /\bbot\d{8,10}:[A-Za-z0-9_-]{35}\b|\b\d{8,10}:AA[A-Za-z0-9_-]{33}\b/;
const DISCORD_HOOK = /discord(?:app)?\.com\/api\/webhooks\/\d+/i;
const SCRIPT_PASSWORD = /type:\s*["']password["']|\bname:\s*["'](?:otp|mpin|upi_?pin|atm_?pin|cvv)["']/i;

/** What a hosting company or template shows before anyone has made a site. */
const EMPTY_FRONT = /^(index of \/|apache2? .{0,30}(default|test) page|welcome to nginx|iis windows|default web site page|coming soon|under construction|domain (is )?for sale|account suspended|it works!?$|hello world!?$|test page)/i;

const LEFTOVERS: Array<[RegExp, string]> = [
  [/\blorem ipsum\b/i, "Lorem ipsum filler text"],
  [/\b(your company|company name here|your business name|your website name)\b/i, "“Your company” placeholder"],
  [/\b(info|contact|support|hello|email)@(example|yourdomain|domain|company|yoursite|mysite|website)\.com\b/i, "A made-up email address"],
  [/\b(\+?1[ -]?)?\(?(123|555)\)?[ -]?(456|555)[ -]?(7890|1234)\b|\b(98765 ?43210|12345 ?67890)\b/, "A made-up phone number"],
  [/\b123 (main |fifth |any )?(street|st|avenue)\b/i, "A made-up address"],
];

/** Sites everyone links to, so links to them say nothing. */
const LINKED_BY_ALL = /^(facebook|instagram|whatsapp|telegram|twitter|linkedin|youtube|google|apple|snapchat|microsoft|x|t|wa|fb|gmail)\./;

interface SiteLink {
  url: string;
  kind: string | null;
}

/** On shared hosting (sbi-kyc.netlify.app) only the same address is the same site. */
export function sameSite(target: ParsedTarget): (url: URL) => boolean {
  return (url) => (target.platform || !target.registrableDomain ? url.hostname.toLowerCase() === target.hostname : registrableDomainOf(url.toString()) === target.registrableDomain);
}

function addresses(html: string, pattern: RegExp, base: string): Array<{ url: URL; after: number }> {
  const found: Array<{ url: URL; after: number }> = [];
  for (const match of html.matchAll(pattern)) {
    try {
      found.push({ url: new URL(decodeEntities(match[1]), base), after: match.index + match[0].length });
    } catch {
      // Not an address
    }
    if (found.length >= 600) break;
  }
  return found;
}

/** The pages worth opening: the telling kinds first, one of each, then whatever else the site links to. */
export function pagesToOpen(page: FetchedPage, target: ParsedTarget): SiteLink[] {
  const html = (page.html ?? "").slice(0, MAX_PAGE_BYTES);
  const own = sameSite(target);
  const here = redactUrl(page.finalUrl).replace(/\/$/, "");
  const byKind = new Map<string, SiteLink>();
  const others = new Map<string, SiteLink>();
  for (const { url, after } of addresses(html, LINK, page.finalUrl)) {
    if (!/^https?:$/.test(url.protocol) || !own(url) || NOT_A_PAGE.test(url.pathname) || !PLAIN_QUERY.test(url.search) || ACTION.test(url.pathname + url.search)) continue;
    url.hash = "";
    const address = url.toString();
    if (redactUrl(address).replace(/\/$/, "") === here && !url.search) continue;
    const words = html.slice(after, after + 200).split(/<\/a/i)[0].replace(/<[^>]*>/g, " ").trim();
    const kind = KINDS.find(([, pattern]) => pattern.test(url.pathname + url.search))?.[0] ?? (words.length <= 40 ? KINDS.find(([, pattern]) => pattern.test(words))?.[0] : undefined) ?? null;
    if (kind) byKind.set(kind, byKind.get(kind) ?? { url: address, kind });
    else others.set(address, { url: address, kind: null });
  }
  const front = new URL("/", page.finalUrl).toString();
  const links = KINDS.flatMap(([kind]) => byKind.get(kind) ?? []);
  others.delete(front);
  const start: SiteLink[] = here === front.replace(/\/$/, "") ? [] : [{ url: front, kind: "Front page" }];
  // Short addresses are a site's main sections, long ones single articles.
  const rest = [...others.values()].sort((a, b) => a.url.length - b.url.length);
  return [...start, ...links, ...rest].slice(0, MAX_PAGES);
}

const withinTime = <T,>(work: Promise<T>, ms: number): Promise<T | null> => {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([work.catch(() => null), new Promise<null>((done) => (timer = setTimeout(() => done(null), ms)))]).finally(() => clearTimeout(timer));
};

/** One DNS answer per name: every page here is on the same few hosts. */
function rememberDns(fetchFn: FetchLike): FetchLike {
  const answers = new Map<string, Promise<Response>>();
  return (url, init) => {
    if (!url.startsWith("https://dns.google/")) return fetchFn(url, init);
    // Its own time limit, because the first caller giving up must not fail the others.
    if (!answers.has(url)) answers.set(url, fetchFn(url, { ...init, signal: AbortSignal.timeout(4000) }));
    return answers.get(url)!.then((r) => r.clone());
  };
}

/** Cloudflare writes email addresses in code to keep spammers away. The first byte is the key to the rest. */
const hiddenEmail = (hex: string) => {
  const bytes = hex.match(/../g)!.map((b) => parseInt(b, 16));
  return String.fromCharCode(...bytes.slice(1).map((b) => b ^ bytes[0]));
};

const EMAIL = /(?<![\w.+-])[a-z0-9][\w.+-]{0,60}@[a-z0-9-]{1,60}(?:\.[a-z0-9-]{1,30}){0,3}\.[a-z]{2,12}\b/gi;

/** Ways to reach whoever runs the site. Only numbers it presents as phone numbers count. */
export function contacts(html: string, text: string): { phones: string[]; emails: string[]; upiIds: string[] } {
  const phones = new Set<string>();
  const add = (raw: string) => {
    const phone = parsePhone(raw);
    if (phone) phones.add(phone.e164);
  };
  for (const [, number] of html.matchAll(/href\s*=\s*["']?tel:([+\d\s().%-]{7,30})/gi)) add(number.replace(/%20/g, " "));
  for (const [, number] of html.matchAll(/(?:wa\.me\/|whatsapp\.com\/send\/?\?phone=|whatsapp:\/\/send\?phone=)\+?(\d{10,15})/gi)) add(`+${number}`);
  for (const [, number] of text.matchAll(/(?:phone|mobile|call|tel|contact|whats ?app|help ?line|customer care|toll.?free)[^\d+]{0,30}(\+?\d[\d\s().-]{6,17}\d)/gi)) add(number);
  const emails = new Set<string>();
  for (const [email] of text.matchAll(EMAIL)) emails.add(email.toLowerCase());
  for (const [, email] of html.matchAll(/href\s*=\s*["']?mailto:([^"'?\s>]{5,100})/gi)) if (new RegExp(`^${EMAIL.source}$`, "i").test(email)) emails.add(email.toLowerCase());
  for (const [, hex] of html.matchAll(/data-cfemail\s*=\s*["']((?:[0-9a-f]{2}){6,80})["']/gi)) emails.add(hiddenEmail(hex).toLowerCase());
  const pay = [...html.matchAll(/upi:\/\/pay\?[^"'\s>]{0,300}/gi)].map(([link]) => decodeEntities(link)).join(" ");
  return { phones: [...phones], emails: [...emails].filter((e) => !/\.(png|jpe?g|webp|svg|gif)$/.test(e)), upiIds: extractUpiIds(`${text} ${pay}`) };
}

interface ReadPage {
  link: SiteLink;
  page: FetchedPage;
  text: string;
}

/**
 * A fake login names the brand first ("HDFC Bank NetBanking") or says what to do. Real sites also have pages about
 * a brand with their own sign-in box on them ("Repair for your Samsung phone").
 */
const posesAsBrand = (title: string) => /\b(log ?in|sign ?in|net ?banking|verif\w+|kyc|unlock|account|wallet)\b/i.test(title) || BRANDS.some((b) => title.toLowerCase().startsWith(b.name.toLowerCase()));

/** Findings on an inner page that count against the whole site. Milder ones would only repeat what most sites have. */
function innerFindings({ link, page }: ReadPage): Signal[] {
  if (page.status >= 400) return [];
  const where = `On its ${(link.kind ?? "inner page").toLowerCase()} (${new URL(page.finalUrl).pathname.slice(0, 60)}): `;
  const found = [...contentSignals(page).filter((s) => (s.id === "brand-login" && posesAsBrand(titleOf(page.html))) || s.id === "offsite-form"), phishingKitSignal(page), giveawaySignal(page)];
  return found
    .filter((s): s is Signal => s !== null && (s.status === "danger" || s.status === "warning"))
    .map((s) => ({ ...s, weight: Math.round((s.weight ?? 0) * 0.75), summary: where + s.summary }));
}

/** The page was copied from a brand: its menu still leads to the real site. */
function copiedMenu(page: FetchedPage, target: ParsedTarget): Signal | null {
  const html = (page.html ?? "").slice(0, MAX_PAGE_BYTES);
  if (!asksForSecrets(html)) return null;
  const own = sameSite(target);
  const links = addresses(html, LINK, page.finalUrl).filter(({ url }) => /^https?:$/.test(url.protocol));
  const away = new Map<string, number>();
  for (const { url } of links) {
    const domain = own(url) ? null : registrableDomainOf(url.toString());
    if (domain && !LINKED_BY_ALL.test(domain)) away.set(domain, (away.get(domain) ?? 0) + 1);
  }
  const [domain, count] = [...away].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  const brand = domain && BRANDS.find((b) => b.domains.includes(domain));
  if (!brand || count < 4 || count < links.length / 2) return null;
  return {
    id: "copied-page",
    category: "content",
    label: "Copied from a real site",
    status: "danger",
    weight: 45,
    summary: `The page asks for ${secretsAsked(html).join(" and ")}, and ${count} of its ${links.length} links lead to ${brand.name}'s real site. Copies of a login page look like this.`,
  };
}

/** What the site's own scripts give away. Pages built by script have nothing to read in the page itself. */
function scriptFindings(scripts: string[], asksSecrets: boolean): Signal | null {
  const code = scripts.join("\n");
  const channel = TELEGRAM_BOT.test(code) ? "a private Telegram bot" : DISCORD_HOOK.test(code) ? "a private Discord channel" : null;
  if (!channel) return null;
  const secrets = asksSecrets || SCRIPT_PASSWORD.test(code);
  return {
    id: "script-sends-away",
    category: "content",
    label: "Sends what you type to a chat",
    status: secrets ? "danger" : "warning",
    weight: secrets ? 60 : 25,
    summary: `The site's own code sends what visitors enter to ${channel}.${secrets ? " It also asks for passwords or codes. No real company collects those in a chat." : ""}`,
  };
}

async function reportedContacts(reading: SiteReading, deps: ScanDeps): Promise<Signal | null> {
  const { store, hash } = deps;
  if (!store || !hash) return null;
  const ids = [...reading.phones.slice(0, 4).map((v) => ["phone", v] as const), ...reading.upiIds.slice(0, 3).map((v) => ["upi", v] as const)];
  const counts = await Promise.all(ids.map(async ([kind, value]) => ({ value, people: (await store.identifierStats(await hash(`${kind}:${value}`)).catch(() => null))?.reporters ?? 0 })));
  const worst = counts.sort((a, b) => b.people - a.people)[0];
  if (!worst?.people) return null;
  return {
    id: "reported-contact",
    category: "reputation",
    label: "Reported contact details",
    // Anyone can report a number, so one report isn't proof.
    status: "warning",
    weight: worst.people >= 3 ? 50 : 20,
    summary: `The site gives ${worst.value}, which ${worst.people === 1 ? "one person has" : `${worst.people} people have`} reported to Trustek.`,
  };
}

/** Read the rest of the site, given the page that was already opened. */
export async function readSite(first: FetchedPage, userAgent: string, deps: ScanDeps, now: Date): Promise<{ site: SiteReading; signals: Signal[] } | null> {
  if (!first.html || unreadReason(first)) return null;
  const target = parseTarget(first.finalUrl);
  const official = isOfficial(target.registrableDomain) && !target.platform;
  const own = sameSite(target);
  const fetchFn = rememberDns(deps.fetch);
  const links = pagesToOpen(first, target);
  const scriptUrls = [...new Set(addresses(first.html.slice(0, MAX_PAGE_BYTES), SCRIPT, first.finalUrl).filter(({ url }) => own(url) && /^https?:$/.test(url.protocol) && !LIBRARY.test(url.pathname)).map(({ url }) => url.toString()))].slice(0, MAX_SCRIPTS);

  const [opened, scripts] = await Promise.all([
    Promise.all(links.map((link) => withinTime(fetchPage(fetchFn, link.url, userAgent, undefined, MAX_PAGE_BYTES), TIME_LIMIT_MS))),
    Promise.all(scriptUrls.map((url) => withinTime(fetchPage(fetchFn, url, userAgent, /javascript|ecmascript|text\/plain/i, MAX_SCRIPT_BYTES), TIME_LIMIT_MS))),
  ]);

  const read: ReadPage[] = [];
  const pages: SitePage[] = links.map((link, i) => {
    const page = opened[i];
    const base = { kind: link.kind ?? "Other page", url: redactUrl(link.url).slice(0, 200), title: "", words: 0, asksFor: [] };
    // A page that sends visitors to another site isn't part of this one.
    if (!page || !own(new URL(page.finalUrl)) || (page.status >= 400 && page.status !== 404 && page.status !== 410)) return { ...base, result: "no_answer" as const };
    if (page.status >= 400) return { ...base, result: "missing" as const };
    if (unreadReason(page)) return { ...base, result: "no_answer" as const };
    const text = visibleText(page.html ?? "");
    read.push({ link, page, text });
    return { ...base, result: "read" as const, title: shorten(titleOf(page.html), 100), words: text ? text.split(" ").length : 0, asksFor: secretsAsked(page.html ?? "") };
  });

  const code = scripts.flatMap((s) => (s?.html && s.status < 400 ? [s.html] : []));
  const all: ReadPage[] = [{ link: { url: first.finalUrl, kind: null }, page: first, text: visibleText(first.html) }, ...read];
  const found = all.map(({ page, text }) => contacts((page.html ?? "").slice(0, MAX_PAGE_BYTES), text));
  const merge = (pick: (c: (typeof found)[number]) => string[], max: number) => [...new Set(found.flatMap(pick))].slice(0, max);
  const everything = all.map((p) => p.text).join("\n");
  const site: SiteReading = {
    pages,
    words: all.reduce((n, p) => n + (p.text ? p.text.split(" ").length : 0), 0),
    scripts: code.length,
    phones: merge((c) => c.phones, 5),
    emails: merge((c) => c.emails, 5),
    upiIds: merge((c) => c.upiIds, 3),
    companyNumbers: companyNumbers(everything, now),
    leftovers: LEFTOVERS.filter(([pattern]) => pattern.test(everything)).map(([, name]) => name),
  };

  if (official) return { site, signals: [] };
  const secrets = all.some((p) => asksForSecrets(p.page.html ?? ""));
  const signals = new Map<string, Signal>();
  for (const signal of [...read.flatMap(innerFindings), copiedMenu(first, target), scriptFindings(code, secrets), await reportedContacts(site, deps), ...siteFindings(site, all, secrets)]) {
    if (signal && !signals.has(signal.id)) signals.set(signal.id, signal);
  }
  if (![...signals.values()].some((s) => s.status === "danger" || s.status === "warning") && read.length) {
    signals.set("site-read", { id: "site-read", category: "content", label: "The rest of the site", status: "ok", summary: `Read ${read.length} more ${read.length === 1 ? "page" : "pages"} of the site and found nothing suspicious on ${read.length === 1 ? "it" : "them"}.` });
  }
  return { site, signals: [...signals.values()] };
}

/** What stands out once the pages are put side by side. */
function siteFindings(site: SiteReading, all: ReadPage[], secrets: boolean): Array<Signal | null> {
  const base = { category: "content" as const };
  const wrong = site.companyNumbers.find((n) => !n.valid);
  const front = all.find((p) => p.link.kind === "Front page");
  const frontTitle = front && (titleOf(front.page.html) || front.text);
  const missing = site.pages.filter((p) => p.result === "missing" && p.kind !== "Other page" && p.kind !== "Front page");
  const reachable = site.phones.length || site.emails.length || site.pages.some((p) => p.result === "read" && /Contact|About|policy|Terms/.test(p.kind));
  return [
    wrong
      ? { ...base, id: "company-number", label: `${wrong.kind === "GST" ? "GST" : "Company"} number`, status: "warning", weight: 20, summary: `The site gives ${wrong.kind === "GST" ? "GST number" : "company number"} ${wrong.value}, which can't be a real one: ${wrong.kind === "GST" ? "its last characters don't fit the rest" : "the year in it is impossible"}.` }
      : null,
    secrets && all[0] !== front && frontTitle && EMPTY_FRONT.test(frontTitle)
      ? { ...base, id: "empty-front", label: "Nothing on the front page", status: "warning", weight: 20, summary: `This page asks for ${secretsAsked(all.map((p) => p.page.html ?? "").join("\n")).join(" and ")}, but the site's front page is empty ("${shorten(frontTitle, 50)}"). Scam pages are often hidden on sites like this.` }
      : null,
    missing.length >= 2
      ? { ...base, id: "missing-pages", label: "Pages that don't exist", status: "info", weight: 10, summary: `The site links to its own ${missing.map((p) => p.kind.toLowerCase()).slice(0, 3).join(", ")}, but they don't exist.` }
      : null,
    secrets && !reachable
      ? { ...base, id: "no-contact", label: "No way to reach the owner", status: "info", weight: 10, summary: "The site asks for private details, but we found no phone number, email address, contact page or policy on it." }
      : null,
    site.leftovers.length
      ? { ...base, id: "leftovers", label: "Unfinished template", status: "info", weight: 5, summary: `The site still has text its template came with: ${site.leftovers.join(", ").toLowerCase()}.` }
      : null,
  ];
}
