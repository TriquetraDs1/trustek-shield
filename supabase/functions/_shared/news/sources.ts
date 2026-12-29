import type { Brand } from "../scan/brands.ts";

/**
 * News outlets with a long public track record. Being on this list doesn't make every story
 * true; it means the outlet is real, accountable and issues corrections.
 * keyword is used to catch lookalike domains (ndtv-news24.live).
 */
export const ESTABLISHED_OUTLETS: Brand[] = [
  // India
  { name: "NDTV", keyword: "ndtv", domains: ["ndtv.com"] },
  { name: "The Hindu", keyword: "thehindu", domains: ["thehindu.com", "thehindubusinessline.com"] },
  { name: "The Indian Express", keyword: "indianexpress", domains: ["indianexpress.com", "newindianexpress.com"] },
  { name: "Hindustan Times", keyword: "hindustantimes", domains: ["hindustantimes.com", "livehindustan.com", "livemint.com"] },
  { name: "Times of India", keyword: "timesofindia", domains: ["indiatimes.com", "timesnownews.com"] },
  { name: "India Today", keyword: "indiatoday", domains: ["indiatoday.in", "aajtak.in", "businesstoday.in"] },
  { name: "Aaj Tak", keyword: "aajtak", domains: ["aajtak.in"] },
  { name: "ABP News", keyword: "abplive", domains: ["abplive.com"] },
  { name: "News18", keyword: "news18", domains: ["news18.com"] },
  { name: "Zee News", keyword: "zeenews", domains: ["zeenews.india.com", "india.com"] },
  { name: "Deccan Herald", keyword: "deccanherald", domains: ["deccanherald.com"] },
  { name: "The Print", keyword: "theprint", domains: ["theprint.in"] },
  { name: "Scroll", keyword: "scroll", domains: ["scroll.in"] },
  { name: "The Wire", keyword: "thewire", domains: ["thewire.in"] },
  { name: "Mint", keyword: "livemint", domains: ["livemint.com"] },
  { name: "Economic Times", keyword: "economictimes", domains: ["indiatimes.com"] },
  { name: "Business Standard", keyword: "business-standard", domains: ["business-standard.com"] },
  { name: "Moneycontrol", keyword: "moneycontrol", domains: ["moneycontrol.com"] },
  { name: "The Telegraph (India)", keyword: "telegraphindia", domains: ["telegraphindia.com"] },
  { name: "The Tribune", keyword: "tribuneindia", domains: ["tribuneindia.com"] },
  { name: "The Statesman", keyword: "thestatesman", domains: ["thestatesman.com"] },
  { name: "Deccan Chronicle", keyword: "deccanchronicle", domains: ["deccanchronicle.com"] },
  { name: "The Financial Express", keyword: "financialexpress", domains: ["financialexpress.com"] },
  { name: "Outlook", keyword: "outlookindia", domains: ["outlookindia.com"] },
  { name: "The Week", keyword: "theweekindia", domains: ["theweek.in"] },
  { name: "Mid-day", keyword: "mid-day", domains: ["mid-day.com"] },
  { name: "Dainik Bhaskar", keyword: "dainikbhaskar", domains: ["bhaskar.com", "bhaskarenglish.in"] },
  { name: "Dainik Jagran", keyword: "dainikjagran", domains: ["jagran.com"] },
  { name: "Amar Ujala", keyword: "amarujala", domains: ["amarujala.com"] },
  { name: "Press Trust of India", keyword: "ptinews", domains: ["ptinews.com"] },
  { name: "ANI", keyword: "aninews", domains: ["aninews.in"] },
  { name: "DD News", keyword: "ddnews", domains: ["ddnews.gov.in"] },
  { name: "Press Information Bureau", keyword: "pib", domains: ["pib.gov.in"] },
  // International
  { name: "Reuters", keyword: "reuters", domains: ["reuters.com"] },
  { name: "Associated Press", keyword: "apnews", domains: ["apnews.com"] },
  { name: "AFP", keyword: "afp", domains: ["afp.com"] },
  { name: "BBC", keyword: "bbc", domains: ["bbc.com", "bbc.co.uk"] },
  { name: "CNN", keyword: "cnn", domains: ["cnn.com"] },
  { name: "The Guardian", keyword: "theguardian", domains: ["theguardian.com"] },
  { name: "The New York Times", keyword: "nytimes", domains: ["nytimes.com"] },
  { name: "The Washington Post", keyword: "washingtonpost", domains: ["washingtonpost.com"] },
  { name: "Al Jazeera", keyword: "aljazeera", domains: ["aljazeera.com"] },
  { name: "NPR", keyword: "npr", domains: ["npr.org"] },
  { name: "Bloomberg", keyword: "bloomberg", domains: ["bloomberg.com"] },
  { name: "Financial Times", keyword: "financialtimes", domains: ["ft.com"] },
  { name: "The Economist", keyword: "economist", domains: ["economist.com"] },
  { name: "Deutsche Welle", keyword: "deutschewelle", domains: ["dw.com"] },
];

/** Independent fact-checking organisations. Their articles are fact-checks, not news. */
export const FACT_CHECKERS: Brand[] = [
  { name: "Alt News", keyword: "altnews", domains: ["altnews.in"] },
  { name: "BOOM", keyword: "boomlive", domains: ["boomlive.in"] },
  { name: "Factly", keyword: "factly", domains: ["factly.in"] },
  { name: "Newschecker", keyword: "newschecker", domains: ["newschecker.in"] },
  { name: "Vishvas News", keyword: "vishvasnews", domains: ["vishvasnews.com"] },
  { name: "The Quint WebQoof", keyword: "thequint", domains: ["thequint.com"] },
  { name: "PIB Fact Check", keyword: "pibfactcheck", domains: ["pib.gov.in"] },
  { name: "Snopes", keyword: "snopes", domains: ["snopes.com"] },
  { name: "PolitiFact", keyword: "politifact", domains: ["politifact.com"] },
  { name: "Full Fact", keyword: "fullfact", domains: ["fullfact.org"] },
  { name: "AFP Fact Check", keyword: "factcheckafp", domains: ["factcheck.afp.com"] },
];

/** Sites that publish satire on purpose. Their stories are jokes, not lies. */
export const SATIRE_SITES: Array<{ name: string; domain: string }> = [
  { name: "The Onion", domain: "theonion.com" },
  { name: "The Babylon Bee", domain: "babylonbee.com" },
  { name: "The Beaverton", domain: "thebeaverton.com" },
  { name: "The Daily Mash", domain: "thedailymash.co.uk" },
  { name: "Faking News", domain: "fakingnews.com" },
  { name: "The UnReal Times", domain: "unrealtimes.com" },
  { name: "Waterford Whispers News", domain: "waterfordwhispersnews.com" },
  { name: "Reductress", domain: "reductress.com" },
];

export const establishedOutlet = (domain: string | null) =>
  domain ? ESTABLISHED_OUTLETS.find((outlet) => outlet.domains.includes(domain)) ?? null : null;
export const factChecker = (domain: string | null) =>
  domain ? FACT_CHECKERS.find((checker) => checker.domains.includes(domain)) ?? null : null;
export const satireSite = (domain: string | null) => (domain ? SATIRE_SITES.find((site) => site.domain === domain) ?? null : null);

/** Sites the scheduled sync pulls new fact-checks from (Fact Check API publisher filter). */
export const FACT_CHECK_SITES = FACT_CHECKERS.flatMap((checker) => checker.domains.slice(0, 1));
