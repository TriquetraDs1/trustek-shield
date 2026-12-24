import { SCAM_TYPES } from "../message/scamtypes.ts";
import type { ScamFindingRow } from "../store.ts";

/**
 * The "Scams going around in India" page, from what the scam research agents saved.
 * Only text a person wrote is shown: descriptions from the starter file, and the advice and examples
 * below. From the agents' own reading come just the publisher, date and link of each report, never a
 * headline or quote, because those can name victims or people who were only accused.
 */
export interface ScamsPayload {
  /** When the agents last saved something, or null if they haven't. */
  updatedAt: string | null;
  confirmed: ScamItem[];
  watch: ScamItem[];
}

export interface ScamItem {
  id: string;
  title: string;
  how: string | null;
  advice: string | null;
  example: string | null;
  /** What an honest message that looks the same might be. */
  lookalike: string | null;
  /** Whether Message check has a rule for this kind of scam. */
  recognised: boolean;
  reports: Array<{ publisher: string; url: string; date: string | null }>;
}

const MAX_REPORTS = 5;

/**
 * What to do about each kind. Kinds left out use Message check's own advice for that scam.
 * noLookalike hides the note about honest messages where it would only blur the advice.
 */
const GUIDE: Record<string, { advice?: string; example?: string; noLookalike?: true }> = {
  "kyc-update": { example: "Dear Customer, Your SBI account or SBI Credit Card closed today contact now and update your Aadhaar or PAN details" },
  "electricity-bill": { example: "Dear customer ur Electricity power will be disconnected. Tonight at 9.30 from electricity officer." },
  "gas-bill": {
    advice: "Don't call the number in the message. Check your bill in the gas company's own app, or call the number printed on an old bill.",
    example: "Your IGL GAS Connection will be disconnected tonight at 07:30 PM.",
  },
  parcel: { example: "Please update your address details within 48 hours otherwise your package will be returned." },
  sextortion: { noLookalike: true },
  "popup-virus": { advice: "Close the tab, and restart the phone or computer if it won't close. Don't call the number or install anything it offers. Update only from your device's own settings." },
  "customer-care": { advice: "Get the number from the company's own app or website, not from a search result. Don't share your screen, card number or OTP to get a refund.", noLookalike: true },
  "call-forwarding": { advice: "Don't dial a code because a caller asks you to. If you already did, dial ##002# to cancel all call forwarding, then tell your bank." },
  "whatsapp-takeover": { advice: "Never type a WhatsApp pairing code or share a six-digit code. Open Linked devices in WhatsApp's settings and log out anything you don't know.", noLookalike: true },
  "sim-block": { advice: "Don't call the number in the message. Use your phone company's own app or shop. If your SIM suddenly loses signal, call your bank from another phone.", example: "Your Sim card will be blocked within 24 hours. Call Immediately." },
  "govt-scheme": { advice: "Look the scheme up on a site ending in .gov.in before giving any details. Forwarded links with a deadline are the warning sign." },
  "voter-id": { advice: "The voter list doesn't need an OTP. If someone asks for one, hang up. Check your entry yourself at voters.eci.gov.in." },
  "boss-scam": { advice: "Call your boss on the number you already have before you pay. Agree at work that no payment is ever approved by chat alone." },
  "voice-clone": { advice: "Hang up and call the person back on their usual number, or ask another relative. A family code word helps too." },
  "fake-shop": { advice: "Open the brand's own site instead of the ad. Choose cash on delivery with a shop you don't know, and stop if it asks for extra charges after you pay." },
  "travel-booking": { advice: "Book on the official site, not from an ad. For Kedarnath helicopters that is IRCTC's own site. Don't send an advance to someone's personal UPI ID." },
  "mule-account": { advice: "Never let anyone use your bank account, ATM card or SIM, even for a commission. You can be arrested for the money that passes through it.", noLookalike: true },
  romance: { advice: "Meet in person before any money is involved. Someone you have only met online who asks for fees, or offers an investment, is the warning sign.", noLookalike: true },
};

export const adviceFor = (kind: string, trustekType: string | null): string | null =>
  GUIDE[kind]?.advice ?? SCAM_TYPES.find((type) => type.id === trustekType)?.advice ?? null;

const isWebLink = (url: unknown): url is string => typeof url === "string" && /^https?:\/\//.test(url);

function item(row: ScamFindingRow): ScamItem {
  const objections = row.objections as Array<{ id?: string; text?: string }>;
  const evidence = row.evidence as Array<{ url?: string; publisher?: string; published?: string | null }>;
  // Kinds from the starter file carry "research-" notes. Without one, the description came from the model.
  const written = objections.some((o) => o.id?.startsWith("research-"));
  return {
    id: row.kind,
    title: row.title,
    how: written ? row.summary : null,
    advice: adviceFor(row.kind, row.trustek_type),
    example: GUIDE[row.kind]?.example ?? null,
    lookalike: GUIDE[row.kind]?.noLookalike ? null : objections.find((o) => o.id === "research-genuine-lookalike")?.text ?? null,
    recognised: SCAM_TYPES.some((type) => type.id === row.trustek_type),
    reports: evidence.filter((e) => isWebLink(e.url) && e.publisher).slice(0, MAX_REPORTS).map((e) => ({ publisher: e.publisher!, url: e.url!, date: e.published?.slice(0, 10) ?? null })),
  };
}

export function buildScams(rows: ScamFindingRow[]): ScamsPayload {
  const newest = [...rows].sort((a, b) => (b.last_seen ?? "").localeCompare(a.last_seen ?? ""));
  return {
    updatedAt: rows.map((row) => row.updated_at).sort().at(-1) ?? null,
    confirmed: newest.filter((row) => row.status === "confirmed").map(item),
    watch: newest.filter((row) => row.status === "watch").map(item),
  };
}
