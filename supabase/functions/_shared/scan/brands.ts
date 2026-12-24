import { OWNED_DOMAINS } from "./brand-domains.ts";

/**
 * Brands that are often impersonated, with the domains they really use.
 * Used to spot lookalike domains and brand names on pages that aren't theirs.
 * Keep labels lowercase. Add regional brands as the user base grows.
 */
export interface Brand {
  name: string;
  /** Distinctive word to look for in domains and page text. */
  keyword: string;
  domains: string[];
  /** The keyword is also an everyday word ("ledger"), so it only counts next to a word like "login". */
  commonWord?: boolean;
}

/** The same brand on many country endings: google.de, google.co.uk. */
const onEndings = (name: string, endings: string) => endings.split(" ").map((ending) => `${name}.${ending}`);

const LISTED: Brand[] = [
  { name: "PayPal", keyword: "paypal", domains: ["paypal.com", "paypal.me"] },
  { name: "Google", keyword: "google", domains: ["google.com", "google.co.in", "gmail.com", "youtube.com", "goo.gl", "g.co", "withgoogle.com",
    ...onEndings("google", "de fr it es nl be ch at pl pt se no dk fi ie gr cz hu ro ru ca cl co.uk co.jp co.kr co.id co.th co.za co.nz co.il com.au com.br com.mx com.ar com.co com.tr com.sg com.my com.ph com.vn com.hk com.tw com.pk com.bd com.ua com.sa com.eg ae lk com.np com.bh com.kw com.qa com.om jo com.lb iq dz co.ma tn com.ly com.ng com.gh co.ke co.tz co.ug com.et co.zw co.zm com.na co.bw rw sn ci cm com.pe com.ec com.bo com.py com.uy co.ve com.gt com.sv hn com.ni co.cr com.pa com.do com.cu com.pr com.jm tt bg rs hr si sk lt lv ee is lu com.mt com.cy al ba mk me md ge am az kz com.uz kg com.kh la com.mm mn mv bt com.af com.bn com.fj")] },
  { name: "Apple", keyword: "apple", domains: ["apple.com", "icloud.com", "apple.co", "apple.com.cn"] },
  { name: "iCloud", keyword: "icloud", domains: ["icloud.com", "apple.com"] },
  { name: "Microsoft", keyword: "microsoft", domains: ["microsoft.com", "live.com", "office.com", "microsoftonline.com", "outlook.com", "cloud.microsoft", "microsoft365.com", "sharepoint.com"] },
  { name: "Outlook", keyword: "outlook", domains: ["outlook.com", "live.com", "microsoft.com", "office.com"] },
  { name: "Office 365", keyword: "office365", domains: ["office.com", "microsoft.com"] },
  { name: "Amazon", keyword: "amazon", domains: ["amazon.com", "amazon.in", "amazon.co.uk", "amazon.de", "amzn.to", "aws.amazon.com",
    ...onEndings("amazon", "com.au com.br com.mx com.tr com.be ca fr it es nl pl se sg ae sa eg co.jp cn ie co.za")] },
  { name: "Netflix", keyword: "netflix", domains: ["netflix.com"] },
  { name: "Facebook", keyword: "facebook", domains: ["facebook.com", "fb.com", "fb.me", "meta.com"] },
  { name: "Instagram", keyword: "instagram", domains: ["instagram.com"] },
  { name: "Snapchat", keyword: "snapchat", domains: ["snapchat.com", "snap.com"] },
  { name: "WhatsApp", keyword: "whatsapp", domains: ["whatsapp.com", "wa.me"] },
  { name: "Telegram", keyword: "telegram", domains: ["telegram.org", "t.me"] },
  { name: "LinkedIn", keyword: "linkedin", domains: ["linkedin.com", "lnkd.in"] },
  { name: "X / Twitter", keyword: "twitter", domains: ["twitter.com", "x.com", "t.co"] },
  { name: "DHL", keyword: "dhl", domains: ["dhl.com", "dhl.de"] },
  { name: "FedEx", keyword: "fedex", domains: ["fedex.com"] },
  { name: "UPS", keyword: "ups", domains: ["ups.com"] },
  { name: "Coinbase", keyword: "coinbase", domains: ["coinbase.com"] },
  { name: "Binance", keyword: "binance", domains: ["binance.com"] },
  { name: "MetaMask", keyword: "metamask", domains: ["metamask.io"] },
  { name: "Steam", keyword: "steam", domains: ["steampowered.com", "steamcommunity.com"] },
  { name: "Dropbox", keyword: "dropbox", domains: ["dropbox.com"] },
  { name: "DocuSign", keyword: "docusign", domains: ["docusign.com", "docusign.net"] },
  { name: "Adobe", keyword: "adobe", domains: ["adobe.com"] },
  { name: "Chase", keyword: "chase", domains: ["chase.com"] },
  { name: "Wells Fargo", keyword: "wellsfargo", domains: ["wellsfargo.com"] },
  { name: "Bank of America", keyword: "bankofamerica", domains: ["bankofamerica.com"] },
  { name: "OneDrive", keyword: "onedrive", domains: ["onedrive.com", "live.com", "microsoft.com", "sharepoint.com"] },
  { name: "Meta Verified", keyword: "metaverified", domains: ["meta.com", "facebook.com", "instagram.com"] },
  { name: "Meta Business", keyword: "metabusiness", domains: ["meta.com", "facebook.com", "instagram.com"] },
  { name: "Roblox", keyword: "roblox", domains: ["roblox.com", "rbxcdn.com"] },
  { name: "Spotify", keyword: "spotify", domains: ["spotify.com", "spotify.link", "spotifycdn.com"] },
  { name: "Xfinity", keyword: "xfinity", domains: ["xfinity.com", "comcast.net", "comcast.com"] },
  { name: "Comcast", keyword: "comcast", domains: ["comcast.com", "comcast.net", "xfinity.com"] },
  { name: "PNC Bank", keyword: "pnc", domains: ["pnc.com"] },
  { name: "Trezor", keyword: "trezor", domains: ["trezor.io"] },
  { name: "Ledger Live", keyword: "ledger", domains: ["ledger.com"], commonWord: true },
  { name: "KuCoin", keyword: "kucoin", domains: ["kucoin.com"] },
  { name: "OpenSea", keyword: "opensea", domains: ["opensea.io"] },
  // India
  { name: "State Bank of India", keyword: "onlinesbi", domains: ["onlinesbi.sbi", "sbi.co.in", "onlinesbi.com", "sbi.bank.in"] },
  { name: "SBI", keyword: "sbi", domains: ["sbi.co.in", "onlinesbi.sbi", "onlinesbi.com", "sbicard.com", "sbi.bank.in"] },
  { name: "HDFC Bank", keyword: "hdfc", domains: ["hdfcbank.com", "hdfc.com", "hdfcbank.bank.in", "hdfc.bank.in"] },
  { name: "ICICI Bank", keyword: "icici", domains: ["icicibank.com", "icici.bank.in"] },
  { name: "Axis Bank", keyword: "axisbank", domains: ["axisbank.com", "axis.bank.in"] },
  { name: "Kotak", keyword: "kotak", domains: ["kotak.com", "kotak.bank.in"] },
  { name: "Paytm", keyword: "paytm", domains: ["paytm.com", "paytm.in", "paytmbank.com"] },
  { name: "PhonePe", keyword: "phonepe", domains: ["phonepe.com"] },
  { name: "Flipkart", keyword: "flipkart", domains: ["flipkart.com"] },
  { name: "IRCTC", keyword: "irctc", domains: ["irctc.co.in"] },
  { name: "Income Tax India", keyword: "incometax", domains: ["incometax.gov.in", "incometaxindia.gov.in"] },
  { name: "India Post", keyword: "indiapost", domains: ["indiapost.gov.in"] },
  { name: "Blue Dart", keyword: "bluedart", domains: ["bluedart.com"] },
  { name: "Delhivery", keyword: "delhivery", domains: ["delhivery.com"] },
  { name: "Mahadiscom (MSEDCL)", keyword: "mahadiscom", domains: ["mahadiscom.in"] },
  { name: "Aadhaar / UIDAI", keyword: "uidai", domains: ["uidai.gov.in"] },
];

/** Every brand, with the country sites it owns added after its main ones. */
export const BRANDS: Brand[] = LISTED.map((brand) => ({ ...brand, domains: [...new Set([...brand.domains, ...(OWNED_DOMAINS[brand.name] ?? [])])] }));

/** All real domains, for quick "is this an official domain" checks. */
export const OFFICIAL_DOMAINS = new Set(BRANDS.flatMap((brand) => brand.domains));
