import { BRANDS, type Brand } from "../brands.ts";
import { assertPublicHost, fetchWithTimeout } from "../net.ts";
import { pageWordingSignal } from "../page-model.ts";
import { analyzeText } from "../text.ts";
import { redactUrl, registrableDomainOf } from "../url.ts";
import type { FetchLike, PageContents, PageView, Signal } from "../types.ts";

const MAX_REDIRECTS = 10;
/** Characters of visible text past which a few alarming words say little. */
const LONG_PAGE = 6000;
const MAX_BYTES = 1_500_000;
const PAGE_TYPES = /html|xml|text\/plain/i;
export const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 TrustekShieldScanner/1.0";
/** A phone browser, without our scanner tag: many phishing kits only show their page to phones. */
export const MOBILE_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

export interface Hop {
  url: string;
  status: number;
}

export interface FetchedPage {
  hops: Hop[];
  finalUrl: string;
  status: number;
  contentType: string;
  html: string | null;
  headers: Record<string, string>;
}

async function readCapped(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  await reader.cancel().catch(() => undefined);
  const all = new Uint8Array(Math.min(total, maxBytes));
  let offset = 0;
  for (const chunk of chunks) {
    const slice = chunk.subarray(0, Math.min(chunk.length, all.length - offset));
    all.set(slice, offset);
    offset += slice.length;
    if (offset >= all.length) break;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(all);
}

/** Follow redirects one hop at a time, refusing private addresses at every hop. */
export async function fetchPage(fetchFn: FetchLike, startUrl: string, userAgent = DESKTOP_UA, readable = PAGE_TYPES, maxBytes = MAX_BYTES): Promise<FetchedPage> {
  const hops: Hop[] = [];
  let current = startUrl;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const url = new URL(current);
    await assertPublicHost(fetchFn, url.hostname);
    const response = await fetchWithTimeout(
      fetchFn,
      current,
      { redirect: "manual", headers: { "user-agent": userAgent, accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5" } },
      8000,
    );
    hops.push({ url: current, status: response.status });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel().catch(() => undefined);
      current = new URL(location, current).toString();
      continue;
    }
    const contentType = response.headers.get("content-type") ?? "";
    const headers: Record<string, string> = {};
    response.headers.forEach((value, key) => (headers[key] = value));
    const html = readable.test(contentType) ? await readCapped(response, maxBytes) : null;
    if (html === null) await response.body?.cancel().catch(() => undefined);
    return { hops, finalUrl: current, status: response.status, contentType, html, headers };
  }
  throw new Error(`Gave up after ${MAX_REDIRECTS} redirects.`);
}

const codePoint = (n: number) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : " ");

export const decodeEntities = (text: string) =>
  text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code) => codePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => codePoint(parseInt(code, 16)));

/**
 * Replace every <tag ...>...</tag> with a space. Reads the page once from start to end: a regular
 * expression would start over at each unclosed tag, and a hostile page could keep the scan busy for minutes.
 */
function withoutBlocks(html: string, tag: string): string {
  const lower = html.replace(/[A-Z]+/g, (letters) => letters.toLowerCase()); // Plain toLowerCase can change the length
  let out = "";
  let from = 0;
  for (;;) {
    const open = lower.indexOf(`<${tag}`, from);
    const close = open < 0 ? -1 : lower.indexOf(`</${tag}>`, open);
    if (close < 0) return out + html.slice(from);
    out += `${html.slice(from, open)} `;
    from = close + tag.length + 3;
  }
}

/** Replace every tag with a space, also in one pass. */
function withoutTags(html: string): string {
  let out = "";
  let from = 0;
  for (;;) {
    const open = html.indexOf("<", from);
    const close = open < 0 ? -1 : html.indexOf(">", open + 1);
    if (close < 0) return out + html.slice(from);
    out += close === open + 1 ? html.slice(from, close + 1) : `${html.slice(from, open)} `;
    from = close + 1;
  }
}

export function visibleText(html: string): string {
  const text = withoutTags(["script", "style", "noscript"].reduce(withoutBlocks, html));
  return decodeEntities(text).replace(/\s+/g, " ").trim();
}

/** Signals about where the link really leads and how the connection behaves. */
export function connectionSignals(startUrl: string, page: FetchedPage): Signal[] {
  const signals: Signal[] = [];
  const startDomain = registrableDomainOf(startUrl);
  const finalDomain = registrableDomainOf(page.finalUrl);
  const redirects = page.hops.length - 1;

  if (redirects > 0) {
    const crossesDomains = startDomain !== finalDomain;
    signals.push({
      id: "redirects",
      category: "connection",
      label: "Where the link really goes",
      status: crossesDomains ? (redirects >= 3 ? "warning" : "info") : "ok",
      weight: crossesDomains ? (redirects >= 3 ? 15 : 5) : 0,
      summary: crossesDomains
        ? `Redirects ${redirects} time${redirects === 1 ? "" : "s"} and ends up on ${finalDomain}.`
        : `Redirects ${redirects} time${redirects === 1 ? "" : "s"} within ${finalDomain}.`,
      details: { chain: page.hops.map((hop) => `${hop.status} ${redactUrl(hop.url)}`) },
    });
  } else {
    signals.push({ id: "redirects", category: "connection", label: "Where the link really goes", status: "ok", summary: "No redirects. The link goes where it says." });
  }

  const finalHttps = page.finalUrl.startsWith("https:");
  signals.push({
    id: "https",
    category: "connection",
    label: "Secure connection",
    status: finalHttps ? "ok" : "warning",
    weight: finalHttps ? 0 : 10,
    summary: finalHttps
      ? "Connected over HTTPS with a valid certificate."
      : "The final page isn't encrypted (http). Don't type passwords or card details here.",
    details: { hsts: Boolean(page.headers["strict-transport-security"]) },
  });

  if (page.status >= 400) {
    signals.push({
      id: "http-status",
      category: "connection",
      label: "Page status",
      status: "info",
      summary: `The server answered with HTTP ${page.status}${page.status === 404 ? " (not found). The page may have been taken down." : "."}`,
    });
  }
  return signals;
}

/** Cloudflare's block page, shown in place of a site it has found to be phishing. */
export const isHostWarning = (page: FetchedPage) =>
  page.status === 403 && /<title>\s*Suspected (Phishing|Malware)[^<]*Cloudflare/i.test(page.html ?? "") && /cloudflare/i.test(page.headers["server"] ?? "");

/** The company hosting the site has already blocked it as phishing. As strong as a blocklist hit. */
export function hostWarningSignal(page: FetchedPage): Signal | null {
  if (!isHostWarning(page)) return null;
  return {
    id: "host-warning",
    category: "reputation",
    label: "Blocked by its own host",
    status: "danger",
    weight: 90,
    summary: "Cloudflare, which serves this site, has replaced it with a phishing warning.",
    source: { name: "Cloudflare" },
  };
}

/** Lengths are capped so a page of unclosed tags can't slow the scan down. */
const TITLE = /<title[^>]{0,200}>([\s\S]{0,1000}?)<\/title>/i;
const PASSWORD_FIELD = /<input[^>]{1,600}type\s*=\s*["']?password/i;
const CARD_FIELD = /autocomplete\s*=\s*["']?cc-(number|csc)|name\s*=\s*["']?(card_?number|cardnumber|cc_?num|cvv|cvc)\b/i;
const OTP_FIELD = /name\s*=\s*["']?(otp|mpin|upi_?pin|atm_?pin)\b|autocomplete\s*=\s*["']?one-time-code/i;
export const asksForSecrets = (html: string) => PASSWORD_FIELD.test(html) || CARD_FIELD.test(html) || OTP_FIELD.test(html);

/** Shops built on Shopify send customers to shopify.com to sign in. */
const SHARED_SIGN_IN = new Set(["shopify.com", "myshopify.com"]);

/** Titles of the robot checks and error pages that sites and their protection services send with an ordinary "200 OK". */
const STAND_IN_TITLE = new RegExp(
  [
    "just a moment\\b", "one moment, please", "attention required", "access (to this page (has been|is) )?(denied|blocked)", "request (rejected|blocked|unsuccessful)", "pardon our interruption",
    "(ddos|bot|robot|human) (protection|check|verification|or human)", "security check(point)?$", "checking your browser", "(are you|verify(ing)? (that )?you('re| are)) (not )?(a )?(human|robot)",
    "(radware )?captcha( page)?$", "(sorry, )?you have been blocked", "([45]\\d\\d[ :-]*)?(error|error page|forbidden|page not found|not found|service (temporarily )?unavailable|bad gateway|internal server error)$", "(error )?[45]\\d\\d$",
  ].map((t) => `^${t}`).join("|"),
  "i",
);
/** What those services leave in the code of a page that shows nothing else. */
const STAND_IN_CODE = /_Incapsula_Resource|window\._cf_chl_opt|captcha-delivery\.com|awsWafCookieDomainList|id\s*=\s*["']px-captcha/i;
/** A real page this short has little to say, and an article about robot checks is much longer. */
const STAND_IN_LENGTH = 1500;

/**
 * Why the page we were sent isn't the one a visitor would see, or null when it is. Many real sites turn away
 * every automated visitor, and scam sites do it to hide, so what we got says nothing either way.
 */
export function unreadReason(page: FetchedPage): string | null {
  if (isHostWarning(page)) return null;
  const { status, html } = page;
  if (status === 404 || status === 410) return `There is no page at this address any more (HTTP ${status}).`;
  if (status >= 500) return `The site answered with an error instead of its page (HTTP ${status}).`;
  if (status >= 400) return `The site refused to show our server its page (HTTP ${status}). Some real sites refuse every automated visitor, and some scam sites do it to hide.`;
  if (html === null || asksForSecrets(html)) return null;
  const text = visibleText(html);
  const title = titleOf(html);
  if (text.length <= STAND_IN_LENGTH && (STAND_IN_TITLE.test(title) || STAND_IN_CODE.test(html))) {
    return "The site showed our server a robot check or an error instead of its page. Some real sites do this to every automated visitor, and some scam sites do it to hide.";
  }
  if (!text && !title && !/<(script|iframe|frame|img|meta[^>]{1,100}refresh)\b/i.test(html)) return "The page is blank.";
  return null;
}

/** Where each form that asks for a password, card or code sends it. A newsletter box on the same page doesn't count. */
function secretFormTargets(html: string, pageUrl: string): string[] {
  const targets: string[] = [];
  for (const [form] of html.matchAll(/<form\b(?:(?!<\/?form\b)[\s\S])*/gi)) {
    const action = form.match(/^<form[^>]*?\baction\s*=\s*["']?([^"'\s>]+)/i)?.[1];
    if (!action || !asksForSecrets(form)) continue;
    try {
      targets.push(new URL(decodeEntities(action), pageUrl).toString());
    } catch { /* not an address */ }
  }
  return targets;
}

export const secretsAsked = (html: string) =>
  [PASSWORD_FIELD.test(html) && "a password", CARD_FIELD.test(html) && "card details", OTP_FIELD.test(html) && "an OTP or PIN"].filter(Boolean) as string[];

export const shorten = (text: string, max: number) => (text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, "")}…` : text);

const TAG_WITH_ADDRESS = /<(script|iframe|form|a)\b[^>]{0,300}?\b(?:src|action|href)\s*=\s*["']?([^"'\s>]{1,500})/gi;
const TRACKING_ID = /\b(G-[A-Z0-9]{8,12}|UA-\d{5,10}-\d{1,3}|GTM-[A-Z0-9]{5,8}|AW-\d{8,12}|ca-pub-\d{12,18})\b|\bfbq\(\s*["']init["']\s*,\s*["'](\d{12,18})/g;

/** What the page is built from. Reads only its start, so a huge page can't slow the scan down. */
export function pageContents(html: string, pageUrl: string): PageContents {
  const start = html.slice(0, 400_000);
  const own = registrableDomainOf(pageUrl);
  const [forms, loads, chats] = [new Set<string>(), new Set<string>(), new Set<string>()];
  let appFiles = 0;
  let hasPolicies = false;
  for (const [, tag, address] of start.matchAll(TAG_WITH_ADDRESS)) {
    let url: URL;
    try {
      url = new URL(decodeEntities(address), pageUrl);
    } catch {
      continue;
    }
    const kind = tag.toLowerCase();
    if (kind === "a") {
      if (/(^|\.)(wa\.me|whatsapp\.com)$/.test(url.hostname) || url.protocol === "whatsapp:") chats.add("WhatsApp");
      if (/(^|\.)(t\.me|telegram\.me)$/.test(url.hostname) || url.protocol === "tg:") chats.add("Telegram");
      if (/\.apk$/i.test(url.pathname)) appFiles++;
      if (/privacy|terms|contact|refund|about/i.test(url.pathname)) hasPolicies = true;
      continue;
    }
    if (!/^https?:$/.test(url.protocol)) continue;
    const domain = registrableDomainOf(url.toString()) ?? url.hostname;
    if (domain !== own) (kind === "form" ? forms : loads).add(domain);
  }
  const ids = new Set([...start.matchAll(TRACKING_ID)].map((m) => m[1] ?? `Facebook ${m[2]}`));
  return { formsSendTo: [...forms].slice(0, 5), loadsFrom: [...loads].slice(0, 8), trackingIds: [...ids].slice(0, 5), appFiles, chats: [...chats], hasPolicies };
}

/** What a visitor would read on the page, for the report. Null for errors, files and host warnings. */
export function pageView(page: FetchedPage, seenAs: PageView["seenAs"]): PageView | null {
  if (!page.html || unreadReason(page) || isHostWarning(page)) return null;
  const title = decodeEntities(page.html.match(TITLE)?.[1] ?? "").replace(/\s+/g, " ").trim();
  const text = visibleText(page.html);
  if (!title && !text) return null;
  return { seenAs, title: shorten(title, 160), excerpt: shorten(text.startsWith(title) ? text.slice(title.length).trim() : text, 320), asksFor: secretsAsked(page.html), inside: pageContents(page.html, page.finalUrl) };
}

/**
 * The page to judge. Some scam sites answer computers with an error and show the scam only to phones,
 * so when only the phone got a real page, the phone's page is the one to read.
 */
export function pageToRead(desktop: FetchedPage, phone: FetchedPage | null): { page: FetchedPage; seenAs: PageView["seenAs"] } {
  const phoneOnly = unreadReason(desktop) && phone?.html && phone.status < 300 && !unreadReason(phone);
  return phoneOnly ? { page: phone, seenAs: "phone" } : { page: desktop, seenAs: "computer" };
}

const GOVERNMENT = /\b(pm|prime minister|narendra) modi\b|\bgovernment of india\b|\b(every|all) indian citizens?\b|\b(pradhan mantri|sarkari) \w+|प्रधानमंत्री|भारत सरकार/i;
const HANDOUT = /\b(cash|benefit|gift|bonus|relief fund|free (recharge|laptop|ration)|scholarship|subsidy)\b|(₹|\brs\.?)\s?\d|मुफ्त|फ्री|उपहार/i;
const CLAIM_IT = /\b(claim|receive|collect|get|apply|check (your )?eligib\w+|can)\b|पाएं|प्राप्त/i;
const PASS_IT_ON = /\b(share|send|forward)\b.{0,60}\b\d+\s*(whatsapp )?(friends|groups|people|contacts)\b/i;

/** A money giveaway in the government's name, on a site that isn't the government's. News about schemes is longer. */
export function giveawaySignal(page: FetchedPage): Signal | null {
  if (!page.html || page.status >= 400 || /\.(gov|nic|mil)\.in$/.test(new URL(page.finalUrl).hostname)) return null;
  const title = decodeEntities(page.html.match(TITLE)?.[1] ?? "").replace(/\s+/g, " ").trim();
  const text = `${title} ${visibleText(page.html)}`;
  if (text.length > LONG_PAGE || !GOVERNMENT.test(text) || !HANDOUT.test(text) || !CLAIM_IT.test(text)) return null;
  const chain = PASS_IT_ON.test(text);
  return {
    id: "government-giveaway",
    category: "content",
    label: "Government giveaway on a private site",
    status: "warning",
    // Without the "send this to 10 friends" step it could still be someone writing about a real scheme.
    weight: chain ? 60 : 30,
    summary: `The page offers money or a gift in the government's name, but it isn't on a government address (.gov.in).${chain ? " It also makes visitors pass the link on, which is how these scams spread." : ""}`,
    details: { pageTitle: title.slice(0, 160) },
  };
}

/** Signals from the page's HTML and visible text. */
export function contentSignals(page: FetchedPage): Signal[] {
  const signals: Signal[] = [];
  const html = page.html;
  if (isHostWarning(page)) {
    // What we can see is the host's warning, not the site, so there's nothing to call clean.
    signals.push({ id: "page-content", category: "content", label: "Page content", status: "info", summary: "The page itself couldn't be read, because its host shows a warning instead." });
    return signals;
  }
  const unread = unreadReason(page);
  // The error page is still searched for a login form or stolen brand below: some scam pages are sent as errors.
  if (unread) signals.push({ id: "page-unread", category: "content", label: "Reading the page", status: "error", summary: unread });
  if (!html) {
    if (unread) return signals;
    signals.push({ id: "page-content", category: "content", label: "Page content", status: "info", summary: `Not a web page (${page.contentType || "unknown type"}), so its content wasn't analysed.` });
    return signals;
  }
  const finalDomain = registrableDomainOf(page.finalUrl);
  const title = decodeEntities(html.match(TITLE)?.[1] ?? "").replace(/\s+/g, " ").trim();
  const text = visibleText(html);
  const textLower = `${title} ${text.slice(0, 20000)}`.toLowerCase();

  const hasPassword = PASSWORD_FIELD.test(html);
  const hasCard = CARD_FIELD.test(html);
  const otpField = OTP_FIELD.test(html);

  // Brands the page claims to be, on a domain that isn't theirs.
  const claimed = BRANDS.filter((brand) => {
    if (finalDomain && brand.domains.includes(finalDomain)) return false;
    const word = new RegExp(`\\b${brand.name.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}\\b`, "i");
    return word.test(title) || (!brand.commonWord && brand.keyword.length >= 5 && new RegExp(`\\b${brand.keyword}\\b`, "i").test(title));
  });

  // Forms that send what you type to another site.
  const offsiteForms = secretFormTargets(html, page.finalUrl).filter((target) => {
    const domain = registrableDomainOf(target);
    return /^https?:/.test(target) && domain !== finalDomain && !SHARED_SIGN_IN.has(domain ?? "");
  });

  const asksSecrets = hasPassword || hasCard || otpField;
  const secretKinds = secretsAsked(html);

  if (asksSecrets && claimed.length) {
    signals.push({
      id: "brand-login",
      category: "content",
      label: "Fake login page",
      status: "danger",
      weight: 60,
      summary: `The page calls itself ${claimed[0].name} and asks for ${secretKinds.join(" and ")}, but it isn't on any of ${claimed[0].name}'s real domains.`,
      details: { pageTitle: title, realDomains: claimed[0].domains },
    });
  } else if (claimed.length) {
    signals.push({
      id: "brand-mention",
      category: "content",
      label: "Uses another brand's name",
      status: "warning",
      // "Netflix login" on someone else's site says more than an article that mentions Netflix.
      weight: /\b(log ?in|sign ?in|verif\w+|wallet|account|kyc|unlock)\b/i.test(title) ? 25 : 15,
      summary: `The page title mentions ${claimed.map((b) => b.name).join(", ")}, but the site isn't theirs.`,
      details: { pageTitle: title },
    });
  }

  if (offsiteForms.length) {
    signals.push({
      id: "offsite-form",
      category: "content",
      label: "Sends your details elsewhere",
      status: "danger",
      weight: 45,
      summary: `A form asking for ${secretKinds.join(" and ")} sends it to ${registrableDomainOf(offsiteForms[0])}, a different site.`,
      details: { formTargets: offsiteForms.map(redactUrl).slice(0, 3) },
    });
  } else if (asksSecrets && !claimed.length) {
    signals.push({
      id: "asks-secrets",
      category: "content",
      label: "Asks for sensitive details",
      status: "info",
      summary: `The page asks for ${secretKinds.join(" and ")}. Only enter it if you opened this site yourself, not from a message.`,
    });
  }

  const obfuscated = /eval\s*\(\s*(atob|unescape|decodeURIComponent)\s*\(|document\.write\s*\(\s*unescape\s*\(|String\.fromCharCode\((\d+,\s*){40,}/i.test(html);
  if (obfuscated) {
    signals.push({ id: "obfuscated-code", category: "content", label: "Hidden code", status: "warning", weight: 15, summary: "The page runs scrambled code, a trick phishing kits use to avoid detection." });
  }

  const metaRefresh = html.match(/<meta[^>]{1,600}http-equiv\s*=\s*["']?refresh[^>]{1,600}content\s*=\s*["']?\d+\s*;\s*url=([^"'>]+)/i)?.[1];
  const jsRedirect = /(window|document|top)\.location(\.href)?\s*=\s*["'`]https?:/i.test(html);
  if (metaRefresh || jsRedirect) {
    const target = metaRefresh ? registrableDomainOf(new URL(metaRefresh, page.finalUrl).toString()) : null;
    signals.push({
      id: "client-redirect",
      category: "content",
      label: "Redirects again in the browser",
      status: target && target !== finalDomain ? "warning" : "info",
      weight: target && target !== finalDomain ? 10 : 0,
      summary: target ? `The page forwards visitors to ${target} after loading.` : "The page can forward visitors elsewhere with script, which this scan doesn't follow.",
    });
  }

  const hiddenIframes = (html.match(/<iframe[^>]{1,600}(width\s*=\s*["']?0|height\s*=\s*["']?0|display\s*:\s*none|visibility\s*:\s*hidden)/gi) ?? []).length;
  if (hiddenIframes) {
    signals.push({ id: "hidden-iframe", category: "content", label: "Hidden frames", status: "warning", weight: 10, summary: `The page loads ${hiddenIframes} invisible frame${hiddenIframes === 1 ? "" : "s"}.` });
  }

  const findings = analyzeText(textLower);
  if (findings.length) {
    const weight = Math.min(40, findings.reduce((sum, f) => sum + f.weight, 0));
    // News and other long pages use some of these words by chance. Scam pages say little else.
    const share = textLower.length > LONG_PAGE ? 4 : 2;
    signals.push({
      id: "scam-wording",
      category: "content",
      label: "Scam wording",
      status: weight >= 25 ? "warning" : "info",
      weight: Math.round(weight / share),
      summary: `Contains wording common in scams: ${findings.map((f) => f.label.toLowerCase()).join("; ")}.`,
      details: { examples: findings.flatMap((f) => f.matches).slice(0, 6) },
    });
  }

  if (!signals.length) {
    signals.push({
      id: "page-content",
      category: "content",
      label: "Page content",
      status: "ok",
      summary: title ? `Nothing suspicious found on the page "${title.slice(0, 80)}".` : "Nothing suspicious found on the page.",
    });
  }
  return signals;
}

/** Does the page read like known scam pages? Only for pages that loaded: error pages say nothing about the site. */
export function wordingSignal(page: FetchedPage): Signal | null {
  if (!page.html || page.status >= 400) return null;
  const title = titleOf(page.html);
  // A web server's own "it works" page isn't the site's wording.
  if (/^(welcome to nginx|apache2? .*(default|test) page|iis windows|index of \/)/i.test(title)) return null;
  return pageWordingSignal(title, visibleText(page.html));
}

/** The brand that owns both domains, e.g. sbi.co.in and sbi.bank.in. */
const sameBrand = (a: string | null, b: string | null): Brand | undefined =>
  BRANDS.find((brand) => a !== null && b !== null && brand.domains.includes(a) && brand.domains.includes(b));

/** The page's title as written. */
export const titleOf = (html: string | null) => decodeEntities(html?.match(TITLE)?.[1] ?? "").replace(/\s+/g, " ").trim();
const pageTitle = (html: string | null) => titleOf(html).toLowerCase();
const hasPasswordField = (html: string | null) => Boolean(html && PASSWORD_FIELD.test(html));

/** Whether two page titles share at least half their words, so they plausibly name the same page. */
function similarTitles(a: string, b: string): boolean {
  if (a.includes(b) || b.includes(a)) return true;
  const [x, y] = [a, b].map((title) => new Set(title.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []));
  return [...x].filter((word) => y.has(word)).length >= Math.min(x.size, y.size) / 2;
}

/** Too many requests, a server error, or Google's robot check, which Blogger sends busy scanners to. */
const turnedAway = (page: FetchedPage) => page.status === 429 || page.status >= 500 || /^https:\/\/(www\.)?google\.[a-z.]+\/sorry\//.test(page.finalUrl);

/**
 * Cloaking: phishing kits often show a harmless page to scanners and the real one to phones.
 * Fetch again as a phone and compare where it ends up and what it shows.
 */
export async function cloakingSignal(fetchFn: FetchLike, startUrl: string, desktop: FetchedPage, phone?: FetchedPage): Promise<Signal | null> {
  const mobile = phone ?? (await fetchPage(fetchFn, startUrl, MOBILE_UA));
  // A server that turned one of the visits away (too many requests, a robot check) shows nothing about the site.
  if (mobile.status === 403 || [desktop, mobile].some(turnedAway)) return null;
  // Company portals send some visitors straight to their staff sign-in. A phone that ends on the real one is safe there.
  if (/^https:\/\/(login\.microsoftonline\.com|accounts\.google\.com)\//.test(mobile.finalUrl)) return null;
  const differences: string[] = [];
  const desktopDomain = registrableDomainOf(desktop.finalUrl);
  const mobileDomain = registrableDomainOf(mobile.finalUrl);
  if (desktopDomain !== mobileDomain) differences.push(`a computer ends up on ${desktopDomain}, a phone on ${mobileDomain}`);
  if (Math.floor(desktop.status / 100) !== Math.floor(mobile.status / 100)) differences.push(`a computer gets HTTP ${desktop.status}, a phone gets HTTP ${mobile.status}`);
  const loginDiffers = hasPasswordField(desktop.html) !== hasPasswordField(mobile.html);
  if (loginDiffers) differences.push("only one of them is shown a password box");
  const [dt, mt] = [pageTitle(desktop.html), pageTitle(mobile.html)];
  const titlesDiffer = Boolean(dt && mt) && !similarTitles(dt, mt);
  if (titlesDiffer) differences.push(`page titles differ ("${dt.slice(0, 40)}" vs "${mt.slice(0, 40)}")`);
  if (!differences.length) return null;
  // Many real companies send phones to a separate mobile site they also own.
  const owner = sameBrand(desktopDomain, mobileDomain);
  if (owner) {
    return {
      id: "cloaking",
      category: "connection",
      label: "Separate phone and computer sites",
      status: "info",
      weight: 0,
      summary: `Phones and computers get different pages, but both are on ${owner.name}'s real domains.`,
    };
  }
  // Many real sites leave the sign-in box out of one layout, so that alone means little under the same title.
  const serious = desktopDomain !== mobileDomain || (loginDiffers && (titlesDiffer || !dt || !mt));
  return {
    id: "cloaking",
    category: "connection",
    label: "Shows different pages to different visitors",
    status: serious ? "warning" : "info",
    weight: serious ? 40 : 5,
    summary: `The site answers a phone differently from a computer: ${differences.join("; ")}. ${serious ? "Scam sites do this to hide from scanners." : "Ordinary sites often do this too."}`,
    details: { computerEndsAt: redactUrl(desktop.finalUrl), phoneEndsAt: redactUrl(mobile.finalUrl) },
  };
}

/** Traces left by common phishing kits: where they send stolen details, and how they hide. */
export function phishingKitSignal(page: FetchedPage): Signal | null {
  const html = page.html;
  if (!html) return null;
  const found: string[] = [];
  let severe = false;
  if (/api\.telegram\.org\/bot/i.test(html)) {
    found.push("sends data to a Telegram bot");
    severe = true;
  }
  if (/discord(app)?\.com\/api\/webhooks\//i.test(html)) {
    found.push("sends data to a Discord webhook");
    severe = true;
  }
  const formServices = /(formsubmit\.co|getform\.io|submit-form\.com|formspree\.io|emailjs\.com|script\.google\.com\/macros)/i;
  const collectsSecrets = asksForSecrets(html);
  if (collectsSecrets && formServices.test(html)) {
    found.push("passes passwords or card details to a third-party form service");
    severe = true;
  }
  // Ordinary sites use bot detection too, so it only counts on a page that asks for secrets.
  const hides = collectsSecrets && /(antibot|anti-bot|blocker\.php|bot_check)/i.test(html);
  if (hides) found.push("includes anti-bot code to hide from scanners");
  // Many Indian government and bank sites do this on purpose, so it's only a small hint.
  if (collectsSecrets && /contextmenu[\s\S]{0,200}preventDefault|keyCode\s*==\s*123|key\s*===?\s*["']F12["']/i.test(html)) {
    found.push("blocks right-click and developer tools on a login page");
  }
  if (!found.length) return null;
  return {
    id: "phishing-kit",
    category: "content",
    label: "Phishing kit traces",
    status: severe ? "danger" : hides ? "warning" : "info",
    weight: severe ? 60 : hides ? 20 : 10,
    summary: `The page's code ${found.join("; ")}.`,
  };
}
