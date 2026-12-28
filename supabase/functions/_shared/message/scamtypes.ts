import type { Signal } from "../scan/types.ts";
import { readFacts, type MessageFacts } from "./facts.ts";
import { RULES, type RuleMatch } from "./rules.ts";

/**
 * The scam types people in India get most by SMS, WhatsApp and email, with one line of advice each.
 * Matching a type is what the message check reports first, and the counts (never the text) feed
 * the Scam alerts page.
 */
export interface ScamType {
  id: string;
  label: string;
  weight: number;
  advice: string;
  /** What the scammer does next, so the reader recognises it. */
  next?: string;
  /** Types without their own rule in rules.ts match on words: at least `min` of these patterns. */
  min?: number;
  patterns?: RegExp[];
}

/** Most common first: the home page shows the first five. */
export const SCAM_TYPES: ScamType[] = [
  {
    id: "kyc-update",
    label: "Fake KYC or account update",
    weight: 80,
    advice: "Banks and phone companies never ask you to update KYC through a message link or a personal number. Open the company's own app or visit the branch.",
    next: "The link or caller collects your card number and OTP, then empties the account.",
  },
  {
    id: "upi-refund",
    label: "UPI refund or \"sent by mistake\" trick",
    weight: 85,
    advice: "You never need a UPI PIN, a QR code or an approval to receive money. If money really came by mistake, don't send it back yourself: ask your bank to reverse it.",
    next: "The \"payment\" is a fake SMS or a request in disguise, so whatever you send or approve is your own money.",
  },
  {
    id: "job-task",
    label: "Fake job or part-time task offer",
    weight: 85,
    advice: "Real employers never charge you to join, and nobody pays you to like videos or rate hotels. Don't pay any fee or deposit.",
    next: "They pay you a little first, then ask for bigger and bigger deposits that you never get back.",
  },
  {
    id: "electricity-bill",
    label: "Electricity or gas disconnection threat",
    weight: 80,
    advice: "Power and gas companies don't send disconnection warnings from personal numbers. Check your bill in the company's own app or on your last paper bill.",
    next: "The \"officer\" asks for a payment of ₹10 or an app install, and uses it to get into your bank account.",
  },
  {
    id: "parcel",
    label: "Fake parcel or courier problem",
    weight: 78,
    advice: "Couriers don't ask for a fee, your OTP or your card details through a message. Track the parcel yourself on the courier's own site.",
    next: "The page takes your card details for a small \"redelivery\" fee, or the caller passes you to a fake police officer.",
  },
  {
    id: "digital-arrest",
    label: "Police, CBI or customs threat (\"digital arrest\")",
    weight: 85,
    advice: "There is no such thing as a 'digital arrest'. Police never investigate over video calls or ask for money to clear your name. Hang up and call 1930.",
    next: "They keep you on a video call, show fake papers, and make you transfer your savings to be \"verified\".",
  },
  {
    id: "investment",
    label: "Stock, IPO or crypto investment scam",
    min: 2,
    weight: 75,
    patterns: [
      /\b(stock|share market|ipo|trading|crypto|bitcoin|usdt|forex|f&o|options)\b/i,
      /\b(guaranteed|assured|double|\d{2,3}% (returns?|profit)|daily profit|vip group|expert tips|institutional account|allotment)\b/i,
      /\b(whats ?app|telegram) (group|channel)\b/i,
      /\b(multi-?bagger|special operator|no advance payment|earn up ?to|get return)\b/i,
    ],
    advice: "Nobody can guarantee stock or crypto returns. Invest only through a SEBI-registered broker's own app, never through a WhatsApp group's link.",
  },
  {
    id: "loan",
    label: "Fake loan or loan app threat",
    weight: 78,
    advice: "Real lenders take their fee out of the loan; they never ask you to pay before it is paid out. Check that the lender is on the RBI's list. If a loan app threatens you, don't pay under pressure: report it at cybercrime.gov.in or call 1930.",
    next: "After the first fee they invent another one, and the loan never comes.",
  },
  {
    id: "prize-refund",
    label: "Prize, cashback or reward bait",
    weight: 78,
    advice: "You can't win a contest you never entered. Don't open the link, and never enter a UPI PIN to receive money.",
    next: "They ask for a fee or your bank details before the prize is \"released\".",
  },
  {
    id: "traffic-challan",
    label: "Fake traffic challan",
    weight: 78,
    advice: "Check challans only on echallan.parivahan.gov.in. Fake challan messages often carry a harmful app.",
  },
  {
    id: "govt-scheme",
    label: "Fake government scheme or refund",
    weight: 80,
    advice: "The government doesn't hand out money through forwarded links. Look the scheme up yourself on a site ending in .gov.in, and check tax refunds only on incometax.gov.in.",
    next: "The page asks for your bank details or a small fee, or makes you forward the message to your contacts.",
  },
  {
    id: "family-emergency",
    label: "Fake \"new number\" or family emergency",
    weight: 80,
    advice: "Call the person on the number you already have, or ask something only they would know. Send nothing until you have heard their voice.",
    next: "Each payment is followed by another problem that needs more money.",
  },
  {
    id: "boss",
    label: "Fake boss or colleague asking for a favour",
    weight: 80,
    advice: "Call your boss or colleague on the number you already have before you buy or pay anything. No real employer asks for gift card codes.",
    next: "Once you send the codes or the payment, they ask for more, and the money can't be taken back.",
  },
  {
    id: "tower-rent",
    label: "Fake mobile tower rent offer",
    weight: 78,
    advice: "Phone companies don't offer tower rent by message, and they never ask the owner to pay. Don't send documents, a deposit or a \"tax\".",
    next: "They ask for a registration fee or tax first, and the tower and the advance never come.",
  },
  {
    id: "apk",
    label: "Asks you to install an app file",
    min: 1,
    weight: 85,
    patterns: [/\.apk\b/i, /\b(install|download) (this|the) (app|apk|file)\b.{0,40}\b(link|below|attached)\b/i],
    advice: "Never install an app from a link or file sent in a message. These apps read your OTPs and empty bank accounts. Use only the Play Store.",
  },
  {
    id: "sextortion",
    label: "Video-call blackmail",
    min: 2,
    weight: 70,
    patterns: [/\b(video|recording|photos?|clip)\b/i, /\b(viral|leak|upload|share with (your )?(family|contacts|friends))\b.{0,40}\b(pay|send|money|₹)/i, /\b(nudes?|naked|private (photos?|videos?)|on the web)\b.{0,60}\b(pay|send|transfer)\b|\b(pay|send|transfer)\b.{0,60}\b(nudes?|naked|private (photos?|videos?))\b/i],
    advice: "Don't pay: payment leads to more demands. Report at cybercrime.gov.in or call 1930, and block the caller.",
  },
];

export interface ScamMatch extends RuleMatch {
  type: ScamType;
}

function matchPatterns(type: ScamType, text: string): RuleMatch | null {
  const patterns = type.patterns ?? [];
  const devanagari = /[\u0900-\u097F]/;
  // Hindi patterns are already specific phrases, so one match is enough.
  const hindi = patterns.some((p) => devanagari.test(p.source) && p.test(text));
  // Otherwise the first pattern (the topic, e.g. "loan") must match, plus enough of the others.
  const enough = patterns[0]?.test(text) && patterns.filter((p) => p.test(text)).length >= (type.min ?? 1);
  return hindi || enough ? { strength: "strong", reasons: [] } : null;
}

/** Scam types matched in a message, clearest and most serious first. */
export function matchScams(text: string, facts: MessageFacts = readFacts(text)): ScamMatch[] {
  const clean = text.replace(/\s+/g, " ");
  return SCAM_TYPES.flatMap((type) => {
    const match = RULES[type.id] ? RULES[type.id](facts) : matchPatterns(type, clean);
    return match ? [{ type, ...match }] : [];
  }).sort((a, b) => Number(b.strength === "strong") - Number(a.strength === "strong") || b.type.weight - a.type.weight);
}

export const scamTypes = (text: string): ScamType[] => matchScams(text).map((m) => m.type);

export function scamTypeSignal({ type, strength, reasons }: ScamMatch): Signal {
  const strong = strength === "strong";
  return {
    id: `type-${type.id}`,
    category: "content",
    label: type.label,
    status: strong ? "danger" : "warning",
    weight: strong ? type.weight : 40,
    summary: `This matches a common scam in India. ${type.advice}`,
    ...(reasons.length ? { details: { why: `It ${joinList(reasons.slice(0, 3))}.${strong && type.next ? ` What usually happens next: ${type.next.charAt(0).toLowerCase()}${type.next.slice(1)}` : ""}` } } : {}),
  };
}

const joinList = (items: string[]) => (items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);
