import type { Signal } from "../scan/types.ts";

/**
 * "Earn ₹500 a day by liking videos / rating hotels / reviewing products" messages: a common
 * task scam in India. Victims get small payouts first, then are asked to "invest" in prepaid tasks.
 */
const PATTERNS: Array<[string, RegExp]> = [
  ["paid for reviews, ratings or likes", /\b(rate|rating|review|like|subscribe|follow)\w*\b.{0,60}\b(earn|paid|payment|salary|income|commission|₹|rs\.?|inr)\b|\b(earn|paid|income)\b.{0,60}\b(rating|review|like|subscribe)\w*/i],
  ["easy daily earnings", /\b(earn|income|salary|payment)\b.{0,30}(₹|rs\.?|inr)\s?\d[\d,]*\s*(\/|per|a|each)?\s*(day|daily|task|hour)|\b(daily|per day) (income|earning|payment)\b|₹\s?\d[\d,]*\s*(daily|per day|\/day)/i],
  ["part-time or work-from-home job offer", /\b(part[- ]?time|work from home|wfh|home based) (job|work|opportunity)|\bjob offer\b|\bhiring\b.{0,40}\b(part[- ]?time|online)\b/i],
  ["move to Telegram or WhatsApp", /\b(telegram|whats ?app)\b.{0,40}\b(join|contact|message|add|group|receptionist|mentor|hr)\b|\bt\.me\//i],
  ["tasks, prepaid tasks or VIP levels", /\b(prepaid|merchant|vip|combo|bonus) tasks?\b|\btask (number|\d+)\b|\bcomplete (the |all )?tasks?\b|\brecharge\b.{0,30}\b(task|level|account)\b/i],
  ["hotel, Google Maps or YouTube reviewing work", /\b(google maps?|hotel|restaurant|youtube|amazon|flipkart)\b.{0,40}\b(review|rating|like)s?\b.{0,40}\b(job|task|earn|paid|work)\b/i],
  ["Hindi job-scam wording", /(घर बैठे|रोज़? कमाएं|प्रतिदिन ₹|पार्ट टाइम जॉब|लाइक करके कमाएं|रिव्यू देकर कमाएं|टास्क पूरा)/],
];

export function jobScamSignal(text: string): Signal | null {
  const hits = PATTERNS.filter(([, rx]) => rx.test(text)).map(([label]) => label);
  if (hits.length < 2) return null;
  return {
    id: "job-scam",
    category: "content",
    label: "Review-for-money job offer",
    status: "danger",
    weight: 90,
    summary: `This looks like a "get paid to review or like" job scam: ${hits.slice(0, 3).join(", ")}. These start with small payouts, then ask you to pay for "prepaid tasks". Don't send money or personal details.`,
    details: { matched: hits },
  };
}
