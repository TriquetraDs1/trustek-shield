// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { exampleText } from "../lib/example";
import { isDemoMessage } from "../../supabase/functions/_shared/message/demo.ts";
import { runAutoCheck, runEmailCheck, runIdentifierCheck, runMessageCheck, scoreMessage } from "../../supabase/functions/_shared/message/index.ts";
import { detectIdentifier, extractPhones, extractUpiIds, maskIdentifier, parsePhone } from "../../supabase/functions/_shared/message/identifiers.ts";
import { scamTypes } from "../../supabase/functions/_shared/message/scamtypes.ts";
import { emailHeaderSignals, parseEmail } from "../../supabase/functions/_shared/message/email.ts";
import { readFacts } from "../../supabase/functions/_shared/message/facts.ts";
import { evaluate, readCases } from "../../scripts/eval/message-eval.ts";
import { memoryStore } from "../../supabase/functions/_shared/store.ts";

// No network in these tests: every fetch fails, like an offline machine.
const offline = async (url: string) => {
  throw new TypeError(`offline: ${url}`);
};
const deps = { fetch: offline, hash: async (v: string) => `h:${v}` };

describe("phone numbers and UPI IDs", () => {
  it("normalises Indian and foreign numbers", () => {
    expect(parsePhone("98765 43210")).toMatchObject({ e164: "+919876543210", kind: "indian-mobile" });
    expect(parsePhone("+91-98765-43210")).toMatchObject({ e164: "+919876543210" });
    expect(parsePhone("+84 912 345 678")).toMatchObject({ kind: "international", country: "Vietnam" });
    expect(parsePhone("1600123456")).toMatchObject({ kind: "service-1600" });
    expect(parsePhone("1234")).toBeNull();
  });

  it("finds numbers and UPI IDs in a message but not email addresses or dates", () => {
    const text = "Pay to refund.help@ybl or call +91 98765 43210 before 21/12/2026. Mail care@bank.com";
    expect(extractUpiIds(text)).toEqual(["refund.help@ybl"]);
    expect(extractPhones(text).map((p) => p.e164)).toEqual(["+919876543210"]);
  });

  it("recognises a single value and masks it", () => {
    expect(detectIdentifier("someone@okaxis")).toMatchObject({ kind: "upi" });
    expect(detectIdentifier("+919876543210")).toMatchObject({ kind: "phone" });
    expect(detectIdentifier("hello there")).toBeNull();
    expect(maskIdentifier("someone@okaxis")).toBe("so•••••@okaxis");
    expect(maskIdentifier("+919876543210")).toBe("+9198•••••210");
  });
});

describe("scam types", () => {
  const ids = (text: string) => scamTypes(text).map((t) => t.id);
  it("spots the common Indian scams", () => {
    expect(ids("Dear customer your SBI KYC has expired, account will be blocked today. Update at sbi-kyc.top")).toContain("kyc-update");
    expect(ids("Dear consumer your electricity power will be disconnected tonight at 9.30 pm because previous month bill was not updated")).toContain("electricity-bill");
    expect(ids("This is CBI. A parcel with drugs in your name was seized. You are under digital arrest, stay on video call")).toContain("digital-arrest");
    expect(ids("Part time job! Earn ₹3000 daily by liking YouTube videos. Contact on Telegram")).toContain("job-task");
    expect(ids("Your e-challan is pending. Download the RTO Challan.apk to pay")).toEqual(expect.arrayContaining(["apk", "traffic-challan"]));
    expect(ids("प्रिय ग्राहक, आपका केवाईसी अपडेट नहीं हुआ तो खाता बंद हो जाएगा")).toContain("kyc-update");
  });
  it("leaves ordinary messages alone", () => {
    expect(ids("Your Swiggy order is out for delivery and will arrive in 20 minutes.")).toEqual([]);
    expect(ids("Software update available today. Restart your laptop tonight.")).toEqual([]);
    expect(ids("Hi, are we meeting for lunch tomorrow at 1?")).toEqual([]);
  });
});

describe("message check", () => {
  it("calls a KYC scam with a phone number dangerous, and counts reports", async () => {
    const { store } = memoryStore();
    for (const reporter of ["a", "b", "c"]) await store.addIdentifierReport({ kind: "phone", value_hash: "h:phone:+919876543210", category: "kyc-update", note: null, reporter });
    const report = await runMessageCheck("Dear customer, your KYC is pending and your account will be blocked today. Call 9876543210 to update.", {}, { ...deps, store });
    expect(report.verdict).toBe("dangerous");
    expect(report.scamTypes).toContain("kyc-update");
    expect(report.identifiers[0]).toMatchObject({ kind: "phone", reporters: 3 });
    expect(report.signals.map((s) => s.id)).toContain("phone-reports");
    expect(report.summary).toHaveLength(3);
  });
  it("finds nothing in a normal message", async () => {
    const report = await runMessageCheck("Hi Ma, I reached the office. Will call you in the evening.", {}, deps);
    expect(report.verdict).toBe("no_red_flags");
  });
  it("rejects an empty message", async () => {
    await expect(runMessageCheck("  ", {}, deps)).rejects.toThrow("Paste the message");
  });
  it("scores a dangerous link as dangerous", () => {
    expect(scoreMessage([], [{ url: "x", verdict: "dangerous", riskScore: 95, headline: "" }]).verdict).toBe("dangerous");
  });
});

describe("email check", () => {
  const raw = [
    'From: "SBI Security Team" <alerts@sbi-secure-mail.com>',
    "Reply-To: helpdesk.sbi@gmail.com",
    "Subject: Your account will be blocked",
    "Authentication-Results: mx.google.com; spf=fail smtp.mailfrom=sbi-secure-mail.com; dkim=none; dmarc=fail",
    "Received: from mail.example",
    "",
    "Dear customer, update your KYC within 24 hours or your account will be suspended.",
  ].join("\n");
  it("parses headers and flags forged senders", () => {
    const email = parseEmail(raw);
    expect(email.hasHeaders).toBe(true);
    const ids = emailHeaderSignals(email).map((s) => `${s.id}:${s.status}`);
    expect(ids).toEqual(expect.arrayContaining(["email-auth:danger", "email-brand-mismatch:danger", "email-reply-to:warning"]));
  });
  it("gives a dangerous verdict", async () => {
    expect((await runEmailCheck(raw, {}, deps)).verdict).toBe("dangerous");
  });
  it("explains that headers are missing when only text is pasted", () => {
    const signals = emailHeaderSignals(parseEmail("Hello, please see the attached invoice."));
    expect(signals[0]).toMatchObject({ id: "email-headers", status: "info" });
  });
});

describe("one-box check", () => {
  it("routes a UPI ID, a number and a message", async () => {
    expect((await runAutoCheck("refund.desk@ybl", {}, deps)).kind).toBe("identifier");
    expect((await runIdentifierCheck("+84 912 345 678", deps)).verdict).toBe("suspicious");
    expect((await runIdentifierCheck("+91 98765 43210", deps)).verdict).toBe("no_red_flags");
    expect((await runAutoCheck("You won a lottery! Claim your prize, share UPI PIN now", {}, deps)).kind).toBe("message");
  });
  it("flags a refund UPI ID as suspicious", async () => {
    const report = await runAutoCheck("refund.desk@ybl", {}, deps);
    expect(report.signals.map((s) => s.id)).toContain("upi-official-name");
  });
});

describe("common Indian scams", () => {
  it("catches every scam message in the test set, with the right type", async () => {
    const results = await evaluate(readCases("scams"));
    expect(results.length).toBeGreaterThan(100);
    expect(results.filter((r) => r.verdict !== "dangerous" || !r.found.includes(r.type)).map((r) => r.text)).toEqual([]);
  });

  it("warns about scam messages quoted in the news, even when the link or number is left out", async () => {
    const results = await evaluate(readCases("quoted"));
    expect(results.length).toBeGreaterThan(5);
    expect(results.filter((r) => !r.flagged || !r.found.includes(r.type)).map((r) => r.text)).toEqual([]);
  });

  it("tells a shop's spend-and-earn offer from fake reward points", async () => {
    const check = async (text: string) => (await runMessageCheck(text, {}, deps)).verdict;
    // The link can't be opened here, so the message isn't called clean either.
    expect(await check("Redeem 300 Bonus Points on Rs 1500 shopping at store or bit.ly/example till 24 Nov. TnC")).toBe("incomplete");
    expect(await check("Your 9,850 reward points worth Rs 9,850 expire today. Redeem now: bit.ly/example")).toBe("dangerous");
    // Adding a purchase amount doesn't help a message that asks for a PIN.
    expect(await check("Redeem 300 bonus points on Rs 1500 shopping. Click bit.ly/example and enter your UPI PIN")).toBe("dangerous");
  });

  it("spots fake government gifts and tax refunds, but not real scheme messages", async () => {
    const check = async (text: string) => runMessageCheck(text, {}, deps);
    const gift = "PM Narendra Modi: Cash Benefit of ₹2,500 for All Indian Citizens During Christmas. Click the link below and you will instantly receive the cash benefit provided by the Government of India. https://example.click/abc";
    for (const text of [
      gift,
      // A real address next to the fake one doesn't help it.
      `${gift} More at https://www.india.gov.in`,
      "जन धन योजना के माध्यम से सभी नागरिकों को 5000 रुपये मुफ्त दिए जा रहे हैं। क्लिक करें https://example.click/abc",
      "Dear Taxpayer, IncomeTax requires you to submit a formal refund request for your approved refund of Rs 1,45,290. https://example.click/abc",
    ]) expect(await check(text), text).toMatchObject({ verdict: "dangerous", scamTypes: ["govt-scheme"] });
    expect((await check("PM-KISAN: Rs 2,000 has been credited to your account. Check status at https://pmkisan.gov.in")).verdict).toBe("no_red_flags");
  });

  it("spots offers of money that ask for your details, a charge or one more click", async () => {
    const types = async (text: string) => {
      const report = await runMessageCheck(text, {}, deps);
      return [report.verdict, ...report.scamTypes];
    };
    expect(await types("YOUR MOBILE NO HAS GOT 3 CRORE FROM RBI FUND. TO RECEIVE SEND NAME, AGE, ADDRESS, MOBILE NO")).toEqual(["dangerous", "prize-refund"]);
    expect(await types("Your A/C is credited INR 45,000 but on HOLD. Please pay GST charge 1,200 to receive it")).toEqual(["dangerous", "prize-refund"]);
    expect(await types("Mobile tower on your plot, advance 65 lakh and monthly rent. Call 9876501234")).toEqual(["dangerous", "tower-rent"]);
    expect(await types("You are shortlisted for interview in Tata Group. Download your letter: https://example.click/abc")).toEqual(["dangerous", "job-task"]);
    expect(await types("Accountant needed, package 6 lakh, salary monthly. Send name, age, address and mobile no")).toEqual(["no_red_flags"]);
  });

  it("reads a zero typed for the letter o", () => {
    expect(readFacts("Y0N0 acc0unt CL0SED, you w0n Rs 500 on 10 May").words).toBe("yono account closed, you won rs 500 on 10 may");
  });

  it("doesn't warn about genuine messages that use the same words", async () => {
    const results = await evaluate(readCases("genuine"));
    expect(results.length).toBeGreaterThan(100);
    expect(results.filter((r) => r.flagged).map((r) => r.text)).toEqual([]);
  });

  const verdict = async (text: string) => (await runMessageCheck(text, {}, deps)).verdict;

  it("sees through spelling tricks and added safety advice", async () => {
    expect(await verdict("Dear customer your K.Y.C is pending, a/c will be blocked today. Share 0TP with our officer 9876543210")).toBe("dangerous");
    expect(await verdict("Your K\u200BYC expired and account is blocked. Click http://sbi-help.top. Never share your OTP with anyone.")).toBe("dangerous");
  });

  it("tells a real link from a fake one in the same message", async () => {
    const bill = (link: string) => `Mahadiscom: your bill is overdue. Pay today at ${link} to avoid disconnection.`;
    expect(await verdict(bill("https://www.mahadiscom.in"))).toBe("no_red_flags");
    expect(await verdict(bill("https://mahadiscom-pay.top"))).toBe("dangerous");
    expect(readFacts("see https://www.onlinesbi.sbi and https://wa.me/919876543210")).toMatchObject({ unknownLinks: [], chatLink: true });
  });

  it("doesn't read a delivery code at the door as a request for an OTP", () => {
    expect(readFacts("Share OTP 5521 with the delivery agent only after receiving the package.").asksSecret).toBe(false);
    expect(readFacts("Share the OTP with our agent now").asksSecret).toBe(true);
  });

  it("explains what the message wants and what happens next", async () => {
    const report = await runMessageCheck("Aaj raat 9:30 baje aapki bijli kaat di jayegi. Turant sampark kare 9876543217", {}, deps);
    const type = report.signals.find((s) => s.id === "type-electricity-bill");
    expect(type?.details?.why).toMatch(/threatens to cut your electricity.*personal mobile number/);
    expect(report.summary[2]).toMatch(/disconnection warnings from personal numbers/);
  });

  it("warns about call forwarding codes", async () => {
    const report = await runMessageCheck("To get your delivery today dial *401*9876543210#", {}, deps);
    expect(report.signals.map((s) => s.id)).toContain("call-forwarding");
    expect(report.verdict).toBe("dangerous");
  });
});

describe("our own example messages", () => {
  it("are known, so trying them doesn't add to the public scam counts", () => {
    expect(isDemoMessage(exampleText("en"))).toBe(true);
    expect(isDemoMessage(exampleText("hi"))).toBe(true);
    const link = readFileSync("README.md", "utf8").match(/https:\/\/trustek-shield\.pages\.dev\/simple\?text=[^)\s]+/)?.[0] ?? "";
    expect(isDemoMessage(new URL(link).searchParams.get("text") ?? "")).toBe(true);
    expect(isDemoMessage("Your electricity will be disconnected tonight")).toBe(false);
  });
});
