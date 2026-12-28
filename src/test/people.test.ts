/** Scams in the name of someone you know, and News check telling two similar stories apart. */
import { describe, expect, it } from "vitest";
import { runMessageCheck } from "../../supabase/functions/_shared/message/index.ts";
import { extractArticle, isFrontPage } from "../../supabase/functions/_shared/news/extract.ts";
import { headlineWords, sameEvent, searchHeadlines, toHeadline } from "../../supabase/functions/_shared/news/headlines.ts";
import { runNewsCheck } from "../../supabase/functions/_shared/news/index.ts";
import { differentPlaces } from "../../supabase/functions/_shared/news/places.ts";
import { memoryStore } from "../../supabase/functions/_shared/store.ts";
import { newsBrief } from "@/lib/report/brief";

const offline = async () => {
  throw new TypeError("offline");
};
const check = (text: string) => runMessageCheck(text, {}, { fetch: offline });

describe("scams in the name of someone you know", () => {
  it("catches a fake boss who wants gift cards or a quiet payment", async () => {
    for (const text of [
      "Hi, this is Rajesh Sharma, CEO. I am in a conference call and can't talk. I need you to buy 5 Amazon gift cards of 5000 each urgently, will reimburse by evening.",
      "I'm in a meeting and need help getting some Amazon Gift Cards",
      "Can you get some Google Play cards from a store for a client gift? Scratch the back and send me the pictures.",
      "Need you to process an urgent payment of Rs 4,85,000 to a new vendor today. Keep this confidential till the deal is announced. I'm in a board meeting so can't take calls.",
      "Hello, I am your principal. Meeting mein hoon, call mat karna. 10000 rs is number par gpay kar do urgent, shaam ko de dunga",
    ]) expect(await check(text), text).toMatchObject({ verdict: "dangerous", scamTypes: ["boss"] });
    expect(await check("Do you have a moment? I have a request. I'm in a conference meeting right now and only have access to mail.")).toMatchObject({ verdict: "suspicious", scamTypes: ["boss"] });
  });

  it("catches family emergencies and new-number money requests", async () => {
    for (const text of [
      "Hi Dad, my phone is broken so I'm using a friend's number. I need to pay a bill of Rs 18,000 today, can you transfer it? I'll return tomorrow",
      "Mummy mera accident ho gaya hai, hospital mein hoon, 20000 rs is number par bhej do jaldi, papa ko mat batana. 9876543210",
      "Your son is in hospital after an accident. Send Rs 50,000 immediately for the operation.",
      "पापा मेरा एक्सीडेंट हो गया है, मैं अस्पताल में हूँ, दोस्त के फोन से मैसेज कर रहा हूँ। तुरंत 25000 रुपये भेज दो",
    ]) expect(await check(text), text).toMatchObject({ verdict: "dangerous", scamTypes: ["family-emergency"] });
    // The opening line, before any money is mentioned.
    expect(await check("Hi Mum, my phone has fallen, it's completely broken, I've had to get a new one, can you save this new number")).toMatchObject({ verdict: "suspicious", scamTypes: ["family-emergency"] });
  });

  it("leaves ordinary family and office messages alone", async () => {
    for (const text of [
      "Boss, I'm in a meeting, will call you in 10 min.",
      "Hi mum, this is my new number, please save it. Call me when free!",
      "MD sir has approved the vendor payment, please process it today as per the invoice.",
      "I'm in a meeting till 4, can you please pay the courier guy 200? He's at the gate",
      "Can you buy a gift card for Riya's farewell? We'll all split it on Friday.",
      "Mom reached hospital for the checkup, doctor is running late. Will call after.",
      "Papa ka operation ho gaya, sab theek hai. Doctor ne kal discharge bola hai.",
      "Dad can you transfer 5000 for hostel fees before Friday? Same account.",
      "Bhai mera phone kharab ho gaya, repair ke liye diya hai, kal milega",
      "Your brother's accident claim of Rs 45,000 has been approved by Star Health. View it in the app.",
    ]) expect((await check(text)).verdict, text).toBe("no_red_flags");
  });
});

describe("telling similar stories apart", () => {
  const LUDHIANA = "Cyber fraud: 3 Ludhiana residents duped of ₹6 lakh";
  const GURUGRAM = "Woman arrested for duping Gurugram man of ₹7 lakh on pretext of job at AIIMS: Police";
  const PUNE = "Pune Senior Citizen Duped Of Rs 25 Lakh In Cyber Fraud";

  it("needs more than the usual words of a crime report", () => {
    expect(sameEvent(LUDHIANA, PUNE)).toBe(false);
    expect(sameEvent(LUDHIANA, "Mumbai Cyber Fraud: 65-Year-Old Chembur Woman Duped Of ₹61.30 Lakh In 'Digital Arrest' Scam; FIR Registered")).toBe(false);
    expect(sameEvent(GURUGRAM, "Delhi Police Arrest Man For Duping Pensioner Of Rs 5.39 Lakh Via UPI")).toBe(false);
    expect(sameEvent(GURUGRAM, "Gurugram Police Arrest Woman In Rs 7 Lakh AIIMS Job Fraud")).toBe(true);
    expect(sameEvent("Hyderabad records 47% rise in cybercrime cases in 2026", "Hyderabad sees 7 per cent rise in overall crime in 2026; Cybercrime surges 47 per cent")).toBe(true);
    expect(sameEvent("Hyderabad records 47% rise in cybercrime cases in 2026", "Mumbai Cybercrime Cases Rise By 32% With 4,941 Offences Registered Between January & October 2026")).toBe(false);
  });

  it("compares the places two headlines name", () => {
    expect(differentPlaces("Fire in Pune market", "Fire in Nagpur market")).toBe(true);
    expect(differentPlaces("Fire in Pune market", "Maharashtra: market fire kills two")).toBe(false);
    expect(differentPlaces("लखनऊ में आग", "Fire in Lucknow")).toBe(false);
    expect(differentPlaces("Bangalore techie duped", "Bengaluru techie duped")).toBe(false);
    expect(differentPlaces("Fire in a market", "Fire in Pune market")).toBe(false);
  });

  const listed = (domain: string, title: string) => toHeadline({ url: `https://www.${domain}/x-${title.length}`, title, lang: "en", date: "2026-12-28T06:00:00Z" })!;
  it("doesn't count other cities' stories as the same report", async () => {
    const { store } = memoryStore();
    await store.saveHeadlines([listed("rediff.com", PUNE), listed("ndtv.com", "Three Ludhiana residents duped of Rs 6 lakh by cyber fraudsters")]);
    const found = await searchHeadlines(store, [LUDHIANA], "trusted", LUDHIANA);
    expect(found?.articles.map((a) => a.domain)).toEqual(["ndtv.com"]);
  });

  it("doesn't match an article by an older story it mentions", async () => {
    const { store } = memoryStore();
    const old = "Harjinder Singh of Dashmesh Colony lost Rs 2,45,700 after phone hacked";
    await store.saveHeadlines([listed("ndtv.com", old)]);
    expect((await searchHeadlines(store, [LUDHIANA, old], "trusted", LUDHIANA))?.articles).toEqual([]);
    expect((await searchHeadlines(store, [LUDHIANA, old], "trusted"))?.articles).toHaveLength(1);
    expect(headlineWords(old).length).toBeGreaterThan(4);
  });

  it("asks for one story when given a front page", async () => {
    const html = "<title>Example News - Latest headlines from India</title><p>The prime minister has announced his plans for the next 10 years in a long speech.</p>";
    const at = (url: string, page = html) => isFrontPage(extractArticle(page, url), url);
    for (const url of ["https://www.bbc.com/", "https://www.bbc.com/news", "https://www.thehindu.com/news/national/", "https://x.in/cities/chandigarh-news"]) expect(at(url), url).toBe(true);
    for (const url of ["https://telanganatoday.com/man-arrested", "https://www.bbc.com/news/articles/c0abc12", "https://x.in/news/modi-visits-varanasi-101798"]) expect(at(url), url).toBe(false);
    expect(at("https://x.in/news", `<meta property="article:published_time" content="2026-12-28T06:00:00Z">${html}`)).toBe(false);

    const report = await runNewsCheck({ url: "https://www.bbc.com/news" }, { FACTCHECK_API_KEY: "k" }, {
      fetch: async (url: string) => {
        if (url.startsWith("https://www.bbc.com")) return new Response(html, { headers: { "content-type": "text/html" } });
        if (url.startsWith("https://dns.google") || url.startsWith("https://cloudflare-dns")) return new Response(JSON.stringify({ Status: 0, Answer: [{ name: "x", type: 1, data: "203.0.113.9" }] }));
        return offline();
      },
      deep: true,
    });
    expect(report).toMatchObject({ verdict: "cant_tell", frontPage: true, coverage: null, headline: expect.stringMatching(/lists many stories/) });
    expect(newsBrief(report).actions).toEqual([expect.stringMatching(/copy its link/)]);
  });
});
