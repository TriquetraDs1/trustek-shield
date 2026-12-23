import type { Signal } from "../scan/types.ts";

/**
 * The scam types people in India get most by SMS, WhatsApp and email, with one line of advice each.
 * Matching a type is what the message check reports first, and the counts (never the text) feed
 * the Scam alerts page.
 */
export interface ScamType {
  id: string;
  label: string;
  /** Needs this many patterns to match. */
  min: number;
  weight: number;
  patterns: RegExp[];
  advice: string;
}

export const SCAM_TYPES: ScamType[] = [
  {
    id: "kyc-update",
    label: "Fake KYC or account update",
    min: 2,
    weight: 70,
    patterns: [
      /\b(kyc|pan( card)?|aadhaa?r|e-?kyc)\b/i,
      /\b(update|verify|expired?|pending|link|complete)\b/i,
      /\b(blocked|suspended|deactivated|closed|freeze|frozen|today|24 ?hours?|immediately)\b/i,
      /(केवाईसी|पैन|आधार).{0,30}(अपडेट|बंद|ब्लॉक)/,
    ],
    advice: "Banks never ask you to update KYC through a link or a call. Open your bank's app or visit the branch.",
  },
  {
    id: "electricity-bill",
    label: "Electricity disconnection threat",
    min: 2,
    weight: 75,
    patterns: [/\b(electricity|power|bijli)\b/i, /\b(disconnect\w*|cut|9[.:]30|tonight|bill (not|is) (paid|updated))\b/i, /(बिजली).{0,30}(कट|काट|कनेक्शन)/],
    advice: "Power companies don't send disconnection warnings from personal numbers. Check your bill on the official app or site.",
  },
  {
    id: "parcel",
    label: "Fake parcel or courier problem",
    min: 2,
    weight: 55,
    patterns: [/\b(parcel|package|courier|shipment|consignment|india ?post|fedex|dhl|blue ?dart)\b/i, /\b(held|on hold|failed|pending|returned|customs|address (is )?(incomplete|incorrect|wrong)|redeliver|re-?schedule)\b/i, /(पार्सल|कूरियर).{0,30}(रुका|असफल|पता)/],
    advice: "Courier companies don't ask for a fee or your details through SMS links. Track the parcel on the courier's own site.",
  },
  {
    id: "digital-arrest",
    label: "Police, CBI or customs threat (\"digital arrest\")",
    min: 2,
    weight: 85,
    patterns: [
      /\b(cbi|ncb|narcotics|police|cyber ?(cell|crime)|customs|enforcement directorate|\bed\b|trai|court|crime branch)\b/i,
      /\b(arrest\w*|warrant|case (registered|filed)|money laundering|drugs?|illegal|fir|video (call|verification)|stay on (the )?call)\b/i,
      /(डिजिटल अरेस्ट|गिरफ्तार|वारंट|मनी लॉन्ड्रिंग)/,
    ],
    advice: "There is no such thing as a 'digital arrest'. Police never investigate over video calls or ask for money to clear your name. Hang up and call 1930.",
  },
  {
    id: "job-task",
    label: "Part-time job or task scam",
    min: 2,
    weight: 80,
    patterns: [
      /\b(part[- ]?time|work from home|wfh|home[- ]based|job offer|hiring|vacancy)\b/i,
      /\b(earn|salary|income|payment|commission)\b.{0,30}(₹|rs\.?|inr|\d{3,})/i,
      /\b(like|subscribe|rate|review|task|prepaid|merchant)\b/i,
      /\b(telegram|whats ?app)\b/i,
      /(घर बैठे|पार्ट टाइम|रोज़? कमाएं|टास्क)/,
    ],
    advice: "Real jobs don't pay you to like videos or rate hotels, and never ask you to pay to unlock earnings.",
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
    ],
    advice: "Nobody can guarantee stock or crypto returns. Invest only through a SEBI-registered broker's own app, never through a WhatsApp group's link.",
  },
  {
    id: "loan",
    label: "Instant loan offer",
    min: 2,
    weight: 55,
    patterns: [/\b(instant|pre-?approved|without documents?|no cibil|low cibil)\b.{0,30}\bloan\b|\bloan\b.{0,30}\b(approved|sanctioned|disbursed)\b/i, /\b(processing|insurance|gst|file|verification) (fee|charge)s?\b|\bdownload\b.{0,20}\bapp\b/i],
    advice: "Real lenders don't charge a fee before paying out a loan. Loan apps outside the RBI's list are known to harass borrowers.",
  },
  {
    id: "prize-refund",
    label: "Prize, cashback or refund bait",
    min: 2,
    weight: 60,
    patterns: [/\b(won|winner|lottery|lucky draw|prize|cashback|refund|reward points?|gift|kbc)\b/i, /\b(claim|redeem|receive|collect|credit(ed)?|scan|upi|pin|click)\b/i, /(इनाम|लॉटरी|कैशबैक|रिफंड)/],
    advice: "You never need to enter a UPI PIN or scan a QR code to receive money. That only sends money out.",
  },
  {
    id: "traffic-challan",
    label: "Fake traffic challan",
    min: 2,
    weight: 65,
    patterns: [/\b(e-?challan|traffic (fine|challan|violation)|rto|vahan|parivahan)\b/i, /\b(pay|due|pending|download|apk|click|link)\b/i],
    advice: "Check challans only on echallan.parivahan.gov.in. Fake challan messages often carry a harmful app.",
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
    patterns: [/\b(video|recording|photos?|clip)\b/i, /\b(viral|leak|upload|share with (your )?(family|contacts|friends))\b.{0,40}\b(pay|send|money|₹)/i],
    advice: "Don't pay: payment leads to more demands. Report at cybercrime.gov.in or call 1930, and block the caller.",
  },
];

/** Scam types matched in a message, most serious first. */
export function scamTypes(text: string): ScamType[] {
  const clean = text.replace(/\s+/g, " ");
  const devanagari = /[\u0900-\u097F]/;
  return SCAM_TYPES.filter((type) => {
    // Hindi patterns are already specific phrases, so one match is enough.
    if (type.patterns.some((p) => devanagari.test(p.source) && p.test(clean))) return true;
    // Otherwise the first pattern (the topic, e.g. "KYC") must match, plus enough of the others.
    return type.patterns[0].test(clean) && type.patterns.filter((p) => p.test(clean)).length >= type.min;
  }).sort((a, b) => b.weight - a.weight);
}

export function scamTypeSignal(type: ScamType): Signal {
  return {
    id: `type-${type.id}`,
    category: "content",
    label: type.label,
    status: "danger",
    weight: type.weight,
    summary: `This matches a common scam in India. ${type.advice}`,
  };
}
