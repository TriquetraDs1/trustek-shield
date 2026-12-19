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
}

export const BRANDS: Brand[] = [
  { name: "PayPal", keyword: "paypal", domains: ["paypal.com", "paypal.me"] },
  { name: "Google", keyword: "google", domains: ["google.com", "google.co.in", "gmail.com", "youtube.com", "goo.gl", "g.co"] },
  { name: "Apple", keyword: "apple", domains: ["apple.com", "icloud.com", "apple.co"] },
  { name: "iCloud", keyword: "icloud", domains: ["icloud.com", "apple.com"] },
  { name: "Microsoft", keyword: "microsoft", domains: ["microsoft.com", "live.com", "office.com", "microsoftonline.com", "outlook.com"] },
  { name: "Outlook", keyword: "outlook", domains: ["outlook.com", "live.com", "microsoft.com", "office.com"] },
  { name: "Office 365", keyword: "office365", domains: ["office.com", "microsoft.com"] },
  { name: "Amazon", keyword: "amazon", domains: ["amazon.com", "amazon.in", "amazon.co.uk", "amazon.de", "amzn.to", "aws.amazon.com"] },
  { name: "Netflix", keyword: "netflix", domains: ["netflix.com"] },
  { name: "Facebook", keyword: "facebook", domains: ["facebook.com", "fb.com", "fb.me", "meta.com"] },
  { name: "Instagram", keyword: "instagram", domains: ["instagram.com"] },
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
  // India
  { name: "State Bank of India", keyword: "onlinesbi", domains: ["onlinesbi.sbi", "sbi.co.in", "onlinesbi.com", "sbi.bank.in"] },
  { name: "SBI", keyword: "sbi", domains: ["sbi.co.in", "onlinesbi.sbi", "onlinesbi.com", "sbicard.com", "sbi.bank.in"] },
  { name: "HDFC Bank", keyword: "hdfc", domains: ["hdfcbank.com", "hdfc.com", "hdfcbank.bank.in"] },
  { name: "ICICI Bank", keyword: "icici", domains: ["icicibank.com", "icici.bank.in"] },
  { name: "Axis Bank", keyword: "axisbank", domains: ["axisbank.com", "axis.bank.in"] },
  { name: "Kotak", keyword: "kotak", domains: ["kotak.com", "kotak.bank.in"] },
  { name: "Paytm", keyword: "paytm", domains: ["paytm.com", "paytm.in", "paytmbank.com"] },
  { name: "PhonePe", keyword: "phonepe", domains: ["phonepe.com"] },
  { name: "Flipkart", keyword: "flipkart", domains: ["flipkart.com"] },
  { name: "IRCTC", keyword: "irctc", domains: ["irctc.co.in"] },
  { name: "Income Tax India", keyword: "incometax", domains: ["incometax.gov.in", "incometaxindia.gov.in"] },
  { name: "India Post", keyword: "indiapost", domains: ["indiapost.gov.in"] },
  { name: "Aadhaar / UIDAI", keyword: "uidai", domains: ["uidai.gov.in"] },
];

/** All real domains, for quick "is this an official domain" checks. */
export const OFFICIAL_DOMAINS = new Set(BRANDS.flatMap((brand) => brand.domains));
