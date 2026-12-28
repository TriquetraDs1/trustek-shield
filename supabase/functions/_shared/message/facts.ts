import { parse } from "tldts";
import { BRANDS, OFFICIAL_DOMAINS } from "../scan/brands.ts";
import { extractLinks } from "../scan/text.ts";
import { extractPhones, extractUpiIds } from "./identifiers.ts";

/**
 * What a message says and what it wants from the reader, before deciding which scam it is.
 * A bank's own reminder and a fake one use the same words ("KYC", "blocked"). What gives the fake one
 * away is what it asks for: a link that isn't the bank's, a call to a personal number, a PIN, an app file.
 * Pure functions, no network. English, Hindi, and Hindi written in English letters (Hinglish).
 */

/** Real sites that genuine bill, delivery, bank and job messages link to, beyond the brand list. */
export const REAL_SITES = new Set([
  // Power and gas
  "bsesdelhi.com", "tatapower.com", "tatapower-ddl.com", "mahadiscom.in", "uppcl.org", "uppclonline.com", "adanielectricity.com",
  "torrentpower.com", "bescom.co.in", "cesc.co.in", "tangedco.org", "tnebnet.org", "iglonline.net", "mahanagargas.com",
  // Couriers and shops
  "bluedart.com", "dtdc.com", "dtdc.in", "delhivery.com", "ecomexpress.in", "ekartlogistics.com", "xpressbees.com", "shadowfax.in",
  "myntra.com", "meesho.com", "swiggy.com", "zomato.com",
  // Short links these companies own
  "fkrt.it", "amzn.in", "hdfcbk.io",
  // Phone companies, jobs, payments
  "airtel.in", "airtelxstream.in", "jio.com", "myvi.in", "naukri.com", "indeed.com", "bhimupi.org.in", "npci.org.in", "sbicard.com", "licindia.in",
]);
const CLOSED_ENDINGS = /(^|\.)(gov\.in|nic\.in|bank\.in|sbi)$/;
/** Chat links: a way to reach the sender, not a website. */
const CHAT_SITES = new Set(["wa.me", "whatsapp.com", "t.me", "telegram.me", "telegram.org"]);

function linkKind(url: string): "real" | "chat" | "unknown" {
  const info = parse(url);
  if (!info.domain) return "unknown";
  if (CHAT_SITES.has(info.domain)) return "chat";
  return CLOSED_ENDINGS.test(info.publicSuffix ?? "") || CLOSED_ENDINGS.test(info.hostname ?? "") || OFFICIAL_DOMAINS.has(info.domain) || REAL_SITES.has(info.domain) ? "real" : "unknown";
}

const DEVANAGARI_DIGITS = "०१२३४५६७८९";

/** One spelling for the tricks and variants people use: "K Y C", "0TP", ज़ and ज, चाँद and चांद. */
export function normalise(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[\u200B-\u200F\u2060\uFEFF\u00AD]/g, "")
    .replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)))
    .normalize("NFD")
    .replace(/\u093C/g, "") // nukta
    .normalize("NFC")
    .replace(/\u0901/g, "\u0902") // chandrabindu
    .replace(/[’‘`]/g, "'")
    .toLowerCase()
    .replace(/\b(k)[\s.\-_]*(y)[\s.\-_]*(c)\b/g, "kyc")
    .replace(/\b[o0][\s.\-_]*t[\s.\-_]*p\b/g, "otp")
    // A zero or a 5 inside a word stands for a letter: "Y0N0", "acc0unt", "w0n", "CL0SED", "clo5e".
    .replace(/(?<![\p{L}\d])(?=(?:0*[a-z]){2})[a-z0]*0[a-z0]*(?![\p{L}\d])/gu, (w) => w.replace(/0/g, "o"))
    .replace(/\bclo5e/g, "close")
    .replace(/\bw o n\b/g, "won")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Safety advice, not a request: "never share your OTP", "we don't charge any fee", "beware of fraudsters".
 * Only the advice itself is taken out, so adding "never share your OTP" to a scam doesn't hide the rest of it.
 */
const ADVICE = [
  /\b(never|do not|don'?t|does not|doesn'?t|will not|won'?t)(\s+[\w']+){0,2}\s+(shar(e|ing)|ask\w*|disclos\w*|reveal|tell|give|charge\w*|collect|demand\w*)\b/,
  /\bno (fees?|charges?|payment)( of any kind)? (is|are|will be)\b/,
  /\b(beware|be alert|stay alert|be careful|be cautious)\b.{0,40}\b(fraud\w*|scam\w*|fake)\b/,
  /\breport\b.{0,40}\b(1930|cybercrime\.gov\.in)\b|\b(call|dial) 1930\b/,
  /\b(otp|pin|cvv|password|details?)\b.{0,30}\b(mat|na|nahi)\b.{0,12}\b(bata\w*|de|den|dena|share|bhej\w*)\b|\bkisi (ko|se) (bhi )?.{0,30}\b(na|mat) (bata\w*|share|de\w*)\b/,
  /(कभी|कोई).{0,60}(नहीं (मांग|पूछ)|न बता|साझा न)|(किसी (को|से) (भी )?).{0,30}(न |नहीं |मत )(बता|दें|साझा|शेयर)|(साझा|शेयर) न करें|(ओटीपी|पिन|पासवर्ड|जानकारी).{0,40}(न |मत )(बता|दें|साझा|शेयर)/,
].map((rx) => new RegExp(`(?:${rx.source})[^.,;!?।]{0,60}`, "g"));

const PERSON_SECRET = "(otp|one[- ]time password|(upi |atm |card |m)?pin|cvv|password|passcode|verification code|\\d[- ]digit code|(16|sixteen)[- ]digit|card (number|no\\.?|details)|code you (got|received))";
const HINDI_SECRET = "(ओटीपी|पिन|सीवीवी|पासवर्ड|कार्ड नंबर)";

/** Handing a code to the delivery person at the door is how genuine deliveries work. */
const AT_THE_DOOR = /\b(only (after|when|on|to)|upon delivery|at the time of delivery|delivery (agent|partner|executive|boy) only|with (the|your) driver|jab)\b|(डिलीवरी|मिलने) के समय/;

const COMPANY = new RegExp(
  `\\b(${[...new Set(BRANDS.filter((b) => !b.commonWord && b.keyword.length >= 3 && b.keyword !== "ups").map((b) => b.keyword))].join("|")}|axis bank|pnb|canara|bank of baroda|yono|airtel|jio|vodafone|vi|bsnl|lic|epfo|fastag|gpay|google pay|dtdc|delhivery|blue ?dart|india ?post|myntra|meesho|zomato|swiggy|income tax|rbi|lpg|aadhaa?r|pan card|pm ?kisan)\\b`,
);

export interface MessageFacts {
  /** The message without safety advice, links, phone numbers and UPI IDs. Lower case, one spelling. */
  words: string;
  unknownLinks: string[];
  realLinks: string[];
  chatLink: boolean;
  /** A personal mobile number, as opposed to a toll-free or bank service number. */
  mobile: boolean;
  foreignNumber: boolean;
  upiId: boolean;
  apk: boolean;
  /** AnyDesk, TeamViewer and similar: lets a stranger see and control the phone. */
  remoteApp: boolean;
  /** Asks to dial *401*, *21* and so on, which forwards the victim's calls and OTPs. */
  callForwarding: boolean;
  asksSecret: boolean;
  /** Names a bank, shop, phone, power or courier company. */
  company: boolean;
  money: boolean;
  tapsLink: boolean;
  urgent: boolean;
}

export function readFacts(text: string): MessageFacts {
  const links = extractLinks(text);
  const phones = extractPhones(text.replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d))));
  const upis = extractUpiIds(text);
  const whole = normalise(text);

  let bare = text;
  for (const link of links) bare = bare.split(link.replace(/^https:\/\//, "")).join(" ");
  bare = bare.replace(/https?:\/\/\S*/gi, " ");
  for (const upi of upis) bare = bare.replace(new RegExp(upi.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), " ");
  bare = bare.replace(/(?:\+|\b00)?\d[\d\s().-]{8,17}\d/g, (m) => (m.replace(/\D/g, "").length >= 10 ? " " : m));

  const words = ADVICE.reduce((t, rx) => t.replace(rx, " "), normalise(bare.replace(/\n+/g, " . ")));

  const secret =
    new RegExp(`\\b(shar(e|ing)|send|tell|give|provide|enter|put|type|confirm|submit|reply with|forward|fill)\\b.{0,40}\\b${PERSON_SECRET}\\b`).test(words) ||
    new RegExp(`\\b${PERSON_SECRET}\\b.{0,40}\\b(bata\\w*|batay\\w*|de do|di?jiye|dena|bhej\\w*|dal\\w*|daal\\w*|(share|enter|confirm) (kar|ki|kij)\\w*)\\b`).test(words) ||
    /\bsms (the |your |me )?otp\b/.test(words) ||
    /\b(we|i) need (your|ur) .{0,12}card (details?|number)\b/.test(words) ||
    /\b(16 ank|card).{0,20}\bnumber\b.{0,20}\bbata\w*/.test(words) ||
    new RegExp(`${HINDI_SECRET}.{0,40}(बता|डाल|भेज|दर्ज|शेयर|साझा|दें)`).test(words);

  return {
    words,
    unknownLinks: links.filter((l) => linkKind(l) === "unknown"),
    realLinks: links.filter((l) => linkKind(l) === "real"),
    chatLink: links.some((l) => linkKind(l) === "chat"),
    mobile: phones.some((p) => p.kind === "indian-mobile"),
    foreignNumber: phones.some((p) => p.kind === "international"),
    upiId: upis.length > 0,
    apk: /\.apk\b/.test(whole) || /\b(download|install)\b.{0,30}\bapk\b/.test(whole),
    remoteApp: /\b(any ?desk|team ?viewer|quick ?support|rust ?desk|air ?droid|screen ?shar(e|ing) app)\b/.test(words),
    callForwarding: /\*(21|401|61|62|67|002|004)\*/.test(whole),
    asksSecret: secret && !AT_THE_DOOR.test(words),
    company: COMPANY.test(whole),
    money: /(₹|\brs\.?|\binr|\brupees?|\brupa?y\w*|रुपये|रुपए|रुपयों|\bpaise\b|\bpaisa\b|पैसे|पैसा)|\b\d{1,2},\d{3}\b|\b\d{3,6}\b|\blakhs?\b|लाख/.test(words),
    tapsLink: /\b(click|tap|link|visit|open)\b|(लिंक|क्लिक)/.test(words),
    urgent: /\b(today|tonight|immediate\w*|urgent\w*|within \d+|in \d+ ?(hrs?|hours?|min\w*)|\d+ ?(hrs?|hours?|ghant\w*)|final (notice|reminder|warning)|turant|abhi|jaldi|aaj|asap|at the earliest|right away|now)\b|(तुरंत|आज|अभी|जल्दी|घंटे)/.test(words),
  };
}
