/** What the scam research agents pass to each other. */

/** The kinds of scam the researcher sorts reports into. "trustek" is the Message check type that should catch it, if one exists. */
export const KINDS = {
  "kyc-update": { title: "Fake KYC, PAN or account-blocked alert", trustek: "kyc-update" },
  "electricity-bill": { title: "Electricity disconnection threat", trustek: "electricity-bill" },
  "gas-bill": { title: "Piped gas or LPG disconnection threat", trustek: "electricity-bill" },
  parcel: { title: "Fake parcel or courier problem", trustek: "parcel" },
  "digital-arrest": { title: "Digital arrest: fake police, CBI or customs call", trustek: "digital-arrest" },
  "job-task": { title: "Part-time job or prepaid task scam", trustek: "job-task" },
  investment: { title: "Fake trading app or stock-tips group", trustek: "investment" },
  loan: { title: "Fake or abusive loan app", trustek: "loan" },
  "prize-refund": { title: "Prize, cashback or refund bait", trustek: "prize-refund" },
  "upi-receive": { title: "Scan or enter a PIN to receive money", trustek: "upi-refund" },
  "traffic-challan": { title: "Fake traffic challan app or link", trustek: "traffic-challan" },
  apk: { title: "Harmful app file (APK) sent as an invitation, bill or form", trustek: "apk" },
  sextortion: { title: "Video-call blackmail", trustek: "sextortion" },
  "popup-virus": { title: "Pop-up saying the device has a virus or needs an update", trustek: null },
  "customer-care": { title: "Fake customer care number and screen sharing", trustek: null },
  "call-forwarding": { title: "Dial a code that forwards your calls and OTPs", trustek: null },
  "whatsapp-takeover": { title: "WhatsApp takeover by pairing code or OTP", trustek: null },
  "sim-block": { title: "SIM block, SIM swap or eSIM scam", trustek: null },
  "govt-scheme": { title: "Fake government scheme, subsidy or bonus", trustek: "govt-scheme" },
  "voter-id": { title: "Fake voter list or voter ID update", trustek: null },
  "boss-scam": { title: "Boss or CEO impersonation", trustek: null },
  "voice-clone": { title: "Relative in trouble, often with a cloned voice", trustek: null },
  "fake-shop": { title: "Fake shopping site or sale", trustek: null },
  "travel-booking": { title: "Fake hotel, travel or pilgrimage booking site", trustek: null },
  "mule-account": { title: "Rent out your bank account for commission", trustek: null },
  romance: { title: "Romance, matrimonial or gift-parcel fraud", trustek: null },
} as const satisfies Record<string, { title: string; trustek: string | null }>;

export type Kind = keyof typeof KINDS;
export const isKind = (value: unknown): value is Kind => typeof value === "string" && Object.keys(KINDS).includes(value);

export type SourceClass = "official" | "news" | "fact-check";

/** One report, after the researcher has read it. Quotes are only kept if the page really contains them. */
export interface Evidence {
  kind: Kind;
  url: string;
  publisher: string;
  sourceClass: SourceClass;
  /** An official body the page names as the origin of the warning (RBI, I4C, police...). */
  authority: string | null;
  published: string | null;
  title: string;
  how: string;
  /** Short word-for-word quotes that show the trick. */
  quotes: string[];
  /** Wording of the scam message itself, where the report quotes it. */
  lures: string[];
  /** Addresses the report calls scams. Candidates for review only. */
  domains: string[];
}

export interface Objection {
  id: string;
  severity: "blocks" | "weakens" | "note";
  text: string;
}

export type Status = "confirmed" | "watch" | "rejected";

/** One kind of scam with all its evidence and the devil's advocate's case against it. */
export interface Finding {
  kind: Kind;
  status: Status;
  summary: string;
  evidence: Evidence[];
  objections: Objection[];
  /** How many separate publishers back it, and whether an official source does. */
  publishers: number;
  official: boolean;
  /** Quoted scam messages Trustek's Message check was tried on, and how many it caught. */
  luresTried: number;
  luresCaught: number;
}

/** Hand-over file from the research job to the feeder job. */
export interface Handover {
  version: 1;
  madeAt: string;
  findings: Finding[];
}
