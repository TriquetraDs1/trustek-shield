import type { Signal } from "../scan/types.ts";

/**
 * Phone numbers and UPI IDs found in messages. Pure functions, no network.
 */

/** UPI handles (the part after @) used by the main apps and banks, from NPCI's published list. */
export const UPI_HANDLES = new Set([
  "ybl", "ibl", "axl", "paytm", "ptyes", "pthdfc", "ptsbi", "ptaxis", "okaxis", "okhdfcbank", "okicici", "oksbi", "okbizaxis",
  "apl", "yapl", "rapl", "upi", "axisbank", "axisb", "icici", "hdfcbank", "hdfcbankjd", "sbi", "kotak", "kmbl", "idfcbank",
  "idfcfirst", "indus", "federal", "fbl", "aubank", "barodampay", "pnb", "unionbank", "unionbankofindia", "cnrb", "boi",
  "cbin", "ikwik", "freecharge", "jupiteraxis", "slice", "naviaxis", "superyes", "waaxis", "wahdfcbank", "wasbi", "waicici",
  "yesbank", "yesbankltd", "rbl", "dbs", "airtel", "airtelpaymentsbank", "jio", "ratn", "abfspay", "tapicici", "timecosmos",
  "pingpay", "fam", "postbank", "ippb", "kvb", "kbl", "sib", "tmb", "cub", "dcb", "equitas", "ujjivan", "utbi", "mahb",
  "iob", "indianbank", "centralbank", "psb", "uco", "bandhan", "csbpay", "jsb", "nsdl", "eazypay", "hsbc", "sc", "citi", "dlb",
]);

/** Country codes that show up most in WhatsApp job, task and investment scams aimed at India. */
const SCAM_HEAVY_CODES: Record<string, string> = {
  "92": "Pakistan", "84": "Vietnam", "62": "Indonesia", "855": "Cambodia", "856": "Laos", "95": "Myanmar",
  "60": "Malaysia", "63": "Philippines", "234": "Nigeria", "254": "Kenya", "880": "Bangladesh", "977": "Nepal", "66": "Thailand",
};

export interface PhoneInfo {
  e164: string;
  kind: "indian-mobile" | "indian-landline" | "toll-free" | "service-1600" | "telemarketing-140" | "international";
  country: string | null;
}

/** Normalise a phone number. Returns null for things that aren't phone numbers. */
export function parsePhone(raw: string): PhoneInfo | null {
  const plus = /^\s*(\+|00)/.test(raw);
  let digits = raw.replace(/\D/g, "");
  if (raw.trim().startsWith("00")) digits = digits.slice(2);
  if (digits.length < 7 || digits.length > 15) return null;
  if (!plus && /^1800\d{6,7}$/.test(digits)) return { e164: digits, kind: "toll-free", country: "India" };
  if (!plus && /^1600\d{6}$/.test(digits)) return { e164: digits, kind: "service-1600", country: "India" };
  if (!plus && /^140\d{7}$/.test(digits)) return { e164: digits, kind: "telemarketing-140", country: "India" };
  if (!plus && digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (!plus && digits.length === 10) {
    if (/^[6-9]/.test(digits)) return { e164: `+91${digits}`, kind: "indian-mobile", country: "India" };
    return { e164: `+91${digits}`, kind: "indian-landline", country: "India" };
  }
  if (digits.startsWith("91") && digits.length === 12) {
    return { e164: `+${digits}`, kind: /^91[6-9]/.test(digits) ? "indian-mobile" : "indian-landline", country: "India" };
  }
  if (!plus) return null;
  const code = ["3", "2", "1"].map((n) => digits.slice(0, Number(n))).find((c) => SCAM_HEAVY_CODES[c]);
  return { e164: `+${digits}`, kind: "international", country: code ? SCAM_HEAVY_CODES[code] : null };
}

/** Phone numbers in free text, normalised and without duplicates. */
export function extractPhones(text: string): PhoneInfo[] {
  const found = new Map<string, PhoneInfo>();
  for (const match of text.matchAll(/(?:\+|\b00)?\d[\d\s().-]{6,17}\d/g)) {
    const candidate = match[0];
    // Skip amounts, dates and order numbers that only look like numbers.
    if (/\d{1,2}[./-]\d{1,2}[./-]\d{2,4}/.test(candidate)) continue;
    const info = parsePhone(candidate);
    if (info && !found.has(info.e164)) found.set(info.e164, info);
  }
  return [...found.values()].slice(0, 5);
}

/** UPI IDs in free text (name@handle). Email addresses are left out: their domain has a dot. */
export function extractUpiIds(text: string): string[] {
  const ids = new Set<string>();
  for (const match of text.matchAll(/(?<![\w.@-])([a-z0-9][a-z0-9._-]{1,255})@([a-z][a-z0-9]{1,63})(?![\w.@-]*\.[a-z])/gi)) {
    ids.add(`${match[1]}@${match[2]}`.toLowerCase());
  }
  // upi://pay?pa=... links from QR codes
  for (const match of text.matchAll(/[?&]pa=([^&\s]+)/gi)) {
    try {
      ids.add(decodeURIComponent(match[1]).toLowerCase());
    } catch {
      // A broken % code in the link: not an ID anyone could pay.
    }
  }
  return [...ids].slice(0, 5);
}

/** What a single pasted value is, if it is one thing. */
export function detectIdentifier(value: string): { kind: "phone"; phone: PhoneInfo } | { kind: "upi"; upi: string } | null {
  const v = value.trim();
  if (/^[a-z0-9][a-z0-9._-]{1,255}@[a-z][a-z0-9]{1,63}$/i.test(v)) return { kind: "upi", upi: v.toLowerCase() };
  if (/^[+\d][\d\s().-]{6,20}$/.test(v)) {
    const phone = parsePhone(v);
    if (phone) return { kind: "phone", phone };
  }
  return null;
}

const OFFICIAL_WORDS = /(refund|kyc|help ?desk|customer ?care|customer ?support|support|care|cashback|reward|lottery|prize|govt|government|police|cyber|rbi|sbi|hdfc|icici|axis|electricity|bijli|bill|courier|fedex|dhl|bluedart|income ?tax|customs|trai|amazon|flipkart)/i;

/** Signals about a UPI ID that need no database. */
export function upiSignals(upi: string): Signal[] {
  const [name, handle] = upi.split("@");
  const signals: Signal[] = [];
  const base = { category: "address" as const };
  if (!UPI_HANDLES.has(handle)) {
    signals.push({ ...base, id: "upi-handle", label: "UPI handle", status: "warning", weight: 15, summary: `"@${handle}" isn't one of the UPI handles used by the main apps and banks. It may be a typo, or not a real UPI ID.`, details: { upiId: upi } });
  } else {
    signals.push({ ...base, id: "upi-handle", label: "UPI handle", status: "ok", summary: `"@${handle}" is a real UPI handle. That only means the ID can receive money, not that its owner is genuine.`, details: { upiId: upi } });
  }
  const word = name.match(OFFICIAL_WORDS)?.[0];
  if (word) {
    signals.push({
      ...base,
      id: "upi-official-name",
      label: "UPI ID named like a company or service",
      status: "warning",
      weight: 25,
      summary: `The ID contains "${word}". Banks, courier companies and government offices never ask you to pay a personal UPI ID to get a refund, reward or fix a problem.`,
      details: { upiId: upi },
    });
  }
  return signals;
}

/** Signals about a phone number that need no database. */
export function phoneSignals(phone: PhoneInfo): Signal[] {
  const base = { category: "address" as const, details: { number: phone.e164 } };
  switch (phone.kind) {
    case "international":
      return [{
        ...base,
        id: "phone-international",
        label: "Foreign number",
        status: "warning",
        weight: phone.country ? 30 : 20,
        summary: phone.country
          ? `This is a ${phone.country} number. Job offers, "tasks" and trading tips from ${phone.country} numbers on WhatsApp are a very common scam in India.`
          : "This is a foreign number. Indian banks, companies and government offices contact you from Indian numbers.",
      }];
    case "service-1600":
      return [{ ...base, id: "phone-series", label: "1600 number series", status: "ok", summary: "1600 numbers are reserved by TRAI for banks, insurers and other regulated companies' service calls. Scammers can still fake caller ID, so never share an OTP on a call." }];
    case "telemarketing-140":
      return [{ ...base, id: "phone-series", label: "140 number series", status: "info", summary: "140 numbers are registered telemarketers: ads, not your bank. You can block them with DND (dial 1909)." }];
    case "toll-free":
      return [{ ...base, id: "phone-series", label: "Toll-free number", status: "info", summary: "A toll-free number. Scammers also list fake toll-free 'customer care' numbers on search results, so take numbers only from the company's own app or website." }];
    case "indian-mobile":
      return [{ ...base, id: "phone-series", label: "Indian mobile number", status: "info", summary: "An ordinary Indian mobile number. Banks and companies don't call or WhatsApp from personal mobile numbers about KYC, refunds or blocked accounts." }];
    default:
      return [{ ...base, id: "phone-series", label: "Indian landline", status: "info", summary: "An Indian landline number." }];
  }
}

/** Mask a value for display: +91 98•••••210, ra•••@ybl. */
export function maskIdentifier(value: string): string {
  if (value.includes("@")) {
    const [name, handle] = value.split("@");
    return `${name.slice(0, 2)}${"•".repeat(Math.max(1, Math.min(name.length - 2, 6)))}@${handle}`;
  }
  return value.length > 7 ? `${value.slice(0, value.startsWith("+") ? 5 : 2)}${"•".repeat(value.length - 8)}${value.slice(-3)}` : value;
}
