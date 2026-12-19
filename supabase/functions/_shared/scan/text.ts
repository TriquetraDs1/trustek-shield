import { parse } from "tldts";

/**
 * Plain-language scam patterns. Used on web pages and on text read from screenshots.
 * Each pattern is case-insensitive. Keep phrases specific to avoid flagging normal text.
 */
export const SCAM_PATTERNS: Array<{ id: string; label: string; weight: number; patterns: RegExp[] }> = [
  {
    id: "urgency",
    label: "Pressure to act fast",
    weight: 10,
    patterns: [
      /(तुरंत|तत्काल|24 घंटे|आज ही|अभी करें|जल्दी करें|अंतिम तिथि|आखिरी मौका)/, // Hindi
      /\b(within|in) (24|48|12|2|1) ?(hours?|hrs?)\b/i,
      /\b(immediately|urgent(ly)?|right now|final (notice|warning)|last chance|act now|expires? today)\b/i,
      /\bwill be (blocked|suspended|deactivated|closed|terminated|disconnected)\b/i,
    ],
  },
  {
    id: "account-threat",
    label: "Threat to your account",
    weight: 15,
    patterns: [
      /(खाता (बंद|ब्लॉक|निलंबित)|अकाउंट (बंद|ब्लॉक)|सिम (बंद|ब्लॉक)|बिजली (कनेक्शन )?(कट|काट)|कानूनी कार्रवाई|गिरफ्तार)/, // Hindi
      /\b(account|card|sim|number|electricity|connection|wallet) (has been|is|was|will be) (blocked|suspended|locked|restricted|deactivated|disconnected|frozen)\b/i,
      /\bunusual (sign[- ]?in|login|activity)\b/i,
      /\b(verify|confirm|update|re-?activate) (your )?(account|identity|details|information|kyc|pan|aadhaar)\b/i,
      /\bkyc (update|pending|expired|verification)\b/i,
    ],
  },
  {
    id: "credential-request",
    label: "Asks for passwords or codes",
    weight: 25,
    patterns: [
      /(ओटीपी|OTP (बताएं|शेयर|भेजें)|पिन (बताएं|डालें)|पासवर्ड|केवाईसी (अपडेट|पूरा)|KYC (अपडेट|पूरा)|आधार (नंबर|अपडेट)|पैन (कार्ड|अपडेट))/, // Hindi
      /\b(share|send|enter|provide|tell us)\b.{0,30}\b(otp|one[- ]time password|pin|cvv|password|passcode|verification code|seed phrase|recovery phrase|private key)\b/i,
      /\b(otp|cvv|upi pin|atm pin|seed phrase|secret recovery phrase)\b/i,
    ],
  },
  {
    id: "too-good",
    label: "Prize or money you didn't expect",
    weight: 15,
    patterns: [
      /(लॉटरी|इनाम|जीत(ा|े) (है|हैं)|मुफ्त|फ्री|कैशबैक|लाख रुपये|करोड़ रुपये|घर बैठे कमाएं)/, // Hindi
      /\b(you('ve| have)? (won|been selected)|congratulations[!,]? you)\b/i,
      /\b(lottery|lucky draw|jackpot|cash ?prize|free (iphone|gift)|claim (your|the) (prize|reward|refund|gift))\b/i,
      /\b(guaranteed|double your|risk[- ]free) (returns?|profits?|money|income)\b/i,
      /\b(work from home|part[- ]time job).{0,40}\b(earn|daily|per day|₹|rs\.?|\$)/i,
    ],
  },
  {
    id: "odd-payment",
    label: "Unusual payment method",
    weight: 20,
    patterns: [
      /(प्रोसेसिंग फीस|रजिस्ट्रेशन फीस|यूपीआई से भुगतान|गिफ्ट कार्ड|क्यूआर कोड स्कैन)/, // Hindi
      /\b(gift ?cards?|itunes card|google play card|steam card)\b/i,
      /\b(bitcoin|btc|usdt|crypto(currency)?) (wallet|address|payment|only)\b/i,
      /\b(pay|send|transfer).{0,25}\b(processing|release|delivery|customs|registration|verification) (fee|charge)\b/i,
      /\b(scan (this|the) qr|upi id)\b.{0,40}\b(receive|refund|get)\b/i,
    ],
  },
  {
    id: "impersonation",
    label: "Claims to be an authority",
    weight: 10,
    patterns: [
      /(बैंक (से|की ओर से)|आरबीआई|भारतीय रिज़र्व बैंक|आयकर विभाग|पुलिस (विभाग|से)|सीबीआई|कस्टम्स?)/, // Hindi
      /\b(customs|police|cyber ?cell|cbi|income tax department|rbi|trai|court notice|arrest warrant|digital arrest)\b/i,
      /\b(customer care|support team|security team|fraud department)\b.{0,30}\b(call|contact|whatsapp)\b/i,
    ],
  },
  {
    id: "delivery",
    label: "Fake delivery problem",
    weight: 10,
    patterns: [
      /(पार्सल|कूरियर|डिलीवरी (रुकी|असफल|फेल)|पता अपडेट)/, // Hindi
      /\b(parcel|package|shipment|delivery) (is |was )?(on hold|held|pending|failed|could not be delivered|returned)\b/i,
      /\b(update|confirm) (your )?(delivery|shipping) (address|details)\b/i,
    ],
  },
];

export interface TextFinding {
  id: string;
  label: string;
  weight: number;
  matches: string[];
}

/** Find scam patterns in free text. */
export function analyzeText(text: string): TextFinding[] {
  const findings: TextFinding[] = [];
  const clean = text.replace(/\s+/g, " ");
  for (const group of SCAM_PATTERNS) {
    const matches = new Set<string>();
    for (const pattern of group.patterns) {
      const match = clean.match(pattern);
      if (match) matches.add(match[0].trim());
    }
    if (matches.size) findings.push({ id: group.id, label: group.label, weight: group.weight, matches: [...matches].slice(0, 3) });
  }
  return findings;
}

/**
 * Pull web addresses out of text, including bare domains like "sbi-kyc.xyz/login".
 * Only keeps candidates with a real public domain ending.
 */
export function extractLinks(text: string): string[] {
  const found = new Map<string, string>();
  const candidates = text.match(/\b(?:https?:\/\/|www\.)?[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?)+(?::\d{2,5})?(?:\/[^\s<>"'()]*)?/gi) ?? [];
  for (const raw of candidates) {
    const candidate = raw.replace(/[.,;:!?)\]]+$/, "");
    if (/^[\w.+-]+@/.test(candidate)) continue;
    const host = candidate.replace(/^https?:\/\//i, "").split(/[/:?#]/)[0].toLowerCase();
    const info = parse(host);
    if (!info.domain || !info.isIcann || info.isIp) continue;
    // Skip things like "file.txt" or "v1.2" that only look like domains.
    if (/^\d+$/.test(info.domainWithoutSuffix ?? "")) continue;
    if (["txt", "png", "jpg", "jpeg", "pdf", "doc", "zip"].includes(info.publicSuffix ?? "") && !/^https?:/i.test(candidate)) continue;
    const url = /^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`;
    if (!found.has(host)) found.set(host, url);
  }
  // Drop matches that are part of an email address in the text.
  const emails = new Set((text.match(/[\w.+-]+@([\w-]+\.)+[a-z]{2,}/gi) ?? []).map((e) => e.split("@")[1].toLowerCase()));
  return [...found.entries()].filter(([host]) => !emails.has(host)).map(([, url]) => url).slice(0, 10);
}
