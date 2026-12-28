/** Answers that must never be "No red flags found": pages nobody saw, languages nobody read, screenshots half checked. */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runScan, score } from "../../supabase/functions/_shared/scan/index.ts";
import { pageToRead, pageView, unreadReason, type FetchedPage } from "../../supabase/functions/_shared/scan/checks/page.ts";
import type { Signal } from "../../supabase/functions/_shared/scan/types.ts";
import { runMessageCheck } from "../../supabase/functions/_shared/message/index.ts";
import { inEnglish, partlyRead } from "../../supabase/functions/_shared/message/regional.ts";
import { computeAccuracy } from "../../supabase/functions/_shared/site/accuracy.ts";
import { websiteBrief, messageBrief } from "@/lib/report/brief";
import { recheckWatchlist, saveWatchlist } from "@/lib/scan/client";

const page = (html: string | null, status = 200, more: Partial<FetchedPage> = {}): FetchedPage => ({ hops: [], finalUrl: "https://shop.example.in/", status, contentType: "text/html", html, headers: {}, ...more });
const LONG = "Fresh fruit and vegetables delivered to your door every morning. ".repeat(40);

/** A website that always answers with this page, and DNS that knows every address. Everything else is offline. */
const site = (html: string, status: number) => async (url: string) => {
  if (url.startsWith("https://dns.google")) return new Response(JSON.stringify({ Status: 0, Answer: [{ name: "x", type: 1, data: "93.184.216.34" }] }));
  if (/rdap|crt\.sh|certspotter|registry/.test(url)) throw new TypeError("offline");
  return new Response(html, { status, headers: { "content-type": "text/html" } });
};
const scan = (url: string, html: string, status = 200) => runScan(url, {}, { fetch: site(html, status), model: null });

describe("pages we were not shown", () => {
  it("knows refusals, robot checks, error pages and blank pages", () => {
    for (const p of [
      page("<title>Access Denied</title>You don't have permission", 403),
      page("<title>Attention Required! | Cloudflare</title>", 403),
      page("<title>Just a moment...</title><p>Checking your browser</p>"),
      page("<title>Radware Captcha Page</title>"),
      page("<title>Request Rejected</title>The requested URL was rejected."),
      page("<html><script src='/_Incapsula_Resource?x=1'></script></html>"),
      page("<title>404 Not Found</title>"),
      page("<title>Gone</title>", 410),
      page("", 503),
      page("<html><body></body></html>"),
    ]) expect(unreadReason(p), p.html ?? "").not.toBeNull();
  });

  it("doesn't mistake real pages for one", () => {
    for (const p of [
      page(`<title>Fresh Basket</title>${LONG}`),
      page(`<title>Access denied: how to fix it</title>${LONG}`),
      page("<title>500 rupees a day from home</title>Join now"),
      page("<title>Captcha typing jobs</title>Earn daily"),
      page("<title>My app</title><div id=root></div><script src=/app.js></script>"),
      page("<title>Security check</title><form><input type=password></form>"),
      page(null, 200, { contentType: "application/pdf" }),
    ]) expect(unreadReason(p), p.html ?? "").toBeNull();
  });

  it("reads the phone's page when only the computer was turned away, but not a second refusal", () => {
    const robot = page("<title>Just a moment...</title>");
    const real = page(`<title>Fresh Basket</title>${LONG}`);
    expect(pageToRead(robot, real)).toMatchObject({ page: real, seenAs: "phone" });
    expect(pageToRead(robot, robot).seenAs).toBe("computer");
    expect(pageView(robot, "computer")).toBeNull();
  });

  it("says it couldn't check instead of calling the site clean", async () => {
    for (const [html, status] of [["<title>Access Denied</title>", 403], ["<title>Just a moment...</title>", 200], ["<title>Not here</title>", 404]] as const) {
      const report = await scan("https://fresh-basket-store.in", html, status);
      expect(report.verdict, html).toBe("incomplete");
      expect(report.signals.some((s) => s.id === "page-content" && s.status === "ok")).toBe(false);
      const brief = websiteBrief(report);
      expect(brief.answer).toMatch(/couldn't read this page/);
      expect(brief.summary).toContain(report.signals.find((s) => s.id === "page-unread")!.summary);
      expect(brief.actions.join(" ")).not.toMatch(/few minutes/);
    }
    expect((await scan("https://fresh-basket-store.in", `<title>Fresh Basket</title>${LONG}`)).verdict).toBe("no_red_flags");
  });

  it("can still vouch for the address when it is certain whose it is", async () => {
    const irctc = await scan("https://www.irctc.co.in", "<title>Access Denied</title>", 403);
    expect(irctc).toMatchObject({ verdict: "no_red_flags", headline: expect.stringMatching(/belongs to IRCTC, but we couldn't read the page/) });
    expect(websiteBrief(irctc).answer).toMatch(/couldn't open the page/);
    expect((await scan("https://www.epfindia.gov.in", "<title>Error</title>", 200)).headline).toMatch(/government office or bank/);
    // Anyone can make a short link, and a page that is gone proves nothing.
    expect((await scan("https://lnkd.in/abc", "<title>Access Denied</title>", 403)).verdict).toBe("incomplete");
    expect((await scan("https://www.irctc.co.in/old", "<title>Not found</title>", 404)).verdict).toBe("incomplete");
  });

  it("keeps a warning found on a page that was sent as an error", async () => {
    const report = await scan("https://secure-session-page.in", "<title>PayPal: log in</title><form><input type=password></form>", 404);
    expect(report.verdict).not.toBe("incomplete");
    expect(report.signals.some((s) => s.id === "brand-login" && s.status === "danger")).toBe(true);
  });

  it("lets warnings outrank the missing page", () => {
    const unread: Signal = { id: "page-unread", category: "content", label: "", status: "error", summary: "" };
    expect(score([unread, { id: "x", category: "address", label: "", status: "danger", weight: 40, summary: "" }]).verdict).toBe("suspicious");
  });

  it("carries over to messages, the watchlist and the public accuracy numbers", async () => {
    const message = await runMessageCheck("Hi, the photos are here: fresh-basket-store.in", {}, { fetch: site("<title>Access Denied</title>", 403) });
    expect(message.verdict).toBe("incomplete");
    expect(message.summary[1]).toContain("fresh-basket-store.in");
    expect(messageBrief(message).summary).not.toContain("no warning signs");

    saveWatchlist([{ url: "https://a.in/", verdict: "no_red_flags", riskScore: 0, checkedAt: "2026-01-01T00:00:00Z" }]);
    const report = await scan("https://fresh-basket-store.in", "<title>Access Denied</title>", 403);
    expect((await recheckWatchlist(3, async () => report))[0].changedFrom).toBeNull();

    const row = (label: "phishing" | "benign", verdict: string) => ({ input: "x", label, source: "s", verdict, risk_score: 0, signals: {}, run_date: "2026-12-28" });
    expect(computeAccuracy([row("phishing", "dangerous"), row("phishing", "incomplete")], 30).phishing.rate).toBe(50);
  });
});

describe("messages in other Indian languages", () => {
  const check = (text: string) => runMessageCheck(text, {}, { fetch: async () => { throw new TypeError("offline"); } });
  const SCAMS: Array<[language: string, type: string, text: string]> = [
    ["Tamil", "electricity-bill", "அன்புள்ள வாடிக்கையாளரே, உங்கள் மின்சார இணைப்பு இன்று இரவு 9.30 மணிக்கு துண்டிக்கப்படும். உடனடியாக மின்வாரிய அதிகாரியை 9876543210 என்ற எண்ணில் தொடர்பு கொள்ளவும்."],
    ["Telugu", "kyc-update", "ప్రియమైన కస్టమర్, మీ బ్యాంక్ ఖాతా ఈరోజు బ్లాక్ చేయబడుతుంది. వెంటనే కేవైసీ అప్‌డేట్ చేయండి: sbi-kyc-update.top"],
    ["Bengali", "kyc-update", "প্রিয় গ্রাহক, আপনার ব্যাংক অ্যাকাউন্ট আজ ব্লক করা হবে। কেওয়াইসি আপডেট করতে ৯৮৭৬৫৪৩২১০ নম্বরে কল করুন।"],
    ["Marathi", "electricity-bill", "प्रिय ग्राहक, तुमचे वीज कनेक्शन आज रात्री ९.३० वाजता खंडित केले जाईल. ताबडतोब वीज अधिकाऱ्याशी ९८७६५४३२१० वर संपर्क साधा."],
    ["Gujarati", "parcel", "તમારું પાર્સલ અટકી ગયું છે કારણ કે સરનામું ખોટું છે. ફરી ડિલિવરી માટે 25 રૂપિયા ચૂકવો: indiapost-redelivery.cc"],
  ];
  it("catches common scams", async () => {
    for (const [language, type, text] of SCAMS) {
      const report = await check(text);
      expect(report.verdict, language).toBe("dangerous");
      expect(report.scamTypes, language).toContain(type);
      expect(partlyRead(text), language).toEqual({ name: language, known: true });
    }
  });

  it("never calls a message it can't fully read clean", async () => {
    for (const [text, name] of [
      ["நாளை மாலை ஆறு மணிக்கு வீட்டுக்கு வருகிறேன். சாப்பாடு செய்து வைக்கவும்.", "Tamil"],
      ["ನಿಮ್ಮ ಬ್ಯಾಂಕ್ ಖಾತೆಯನ್ನು ಇಂದು ನಿರ್ಬಂಧಿಸಲಾಗುವುದು, ತಕ್ಷಣ ಕರೆ ಮಾಡಿ", "Kannada"],
      ["നിങ്ങളുടെ ബാങ്ക് അക്കൗണ്ട് ഇന്ന് ബ്ലോക്ക് ചെയ്യും, ഉടൻ വിളിക്കുക", "Malayalam"],
    ]) {
      const report = await check(text);
      expect(report.verdict, name).toBe("incomplete");
      expect(report.summary[1], name).toContain(name);
      expect(messageBrief(report, text).answer).toMatch(/can't say if it's safe/);
    }
    expect((await check("नमस्ते, कल शाम को घर आ रहा हूँ। खाना बना कर रखना।")).verdict).toBe("no_red_flags");
    expect((await check("Hi Ma, I reached the office. Will call you in the evening.")).verdict).toBe("no_red_flags");
  });

  it("leaves safety advice and handing a code to a driver alone", async () => {
    for (const text of [
      "ஒருபோதும் உங்கள் ஓடிபி அல்லது பின் எண்ணை யாருடனும் பகிர வேண்டாம். - SBI வங்கி",
      "আপনার ওটিপি কারো সাথে শেয়ার করবেন না। - HDFC ব্যাংক",
      "તમારા ઉબેર ડ્રાઇવર આવે છે. સફર શરૂ કરવા ડ્રાઇવર સાથે PIN 4821 શેર કરો.",
    ]) expect((await check(text)).verdict, text).toBe("incomplete");
  });

  it("only touches the languages it knows, and turns their numbers into ordinary ones", () => {
    const english = "Your SBI account will be blocked today";
    expect(inEnglish(english)).toBe(english);
    const hindi = "आपका खाता बंद हो जाएगा, अभी कॉल करें";
    expect(inEnglish(hindi)).toBe(hindi);
    expect(inEnglish("১৫ হাজার টাকা")).toContain("rs 15000 rupees");
    expect(inEnglish("চমৎকার দিনটি")).not.toMatch(/[a-z]/);
  });

  it("spots a payment code sent as a way to be paid", async () => {
    expect((await check("upi://pay?pa=desk@okaxis&tn=Claim%20refund\nScan to receive Rs 4,999")).signals.map((s) => s.id)).toContain("payment-code");
    expect((await check("upi://pay?pa=sharma.store@okaxis&pn=Sharma%20Store\nScan and pay")).signals.map((s) => s.id)).not.toContain("payment-code");
  });
});

vi.mock("@/lib/scan/ocr", async (original) => ({ ...(await original<object>()), readImageText: vi.fn(async () => "Your electricity will be disconnected tonight. Call 9876543210") }));
vi.mock("@/lib/scan/qr", () => ({ readQrCode: vi.fn(async () => null) }));

describe("the screenshot tab", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
  it("gives a picture's text the full Message check, in the language chosen", async () => {
    const { ScreenshotCheck } = await import("@/components/scan/ScreenshotCheck");
    const { readImageText } = await import("@/lib/scan/ocr");
    const report = await runMessageCheck("Your electricity will be disconnected tonight. Call 9876543210", {}, { fetch: async () => { throw new TypeError("offline"); } });
    const sent: unknown[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify(report));
    }));
    URL.createObjectURL = () => "blob:x";
    URL.revokeObjectURL = () => undefined;
    render(<MemoryRouter><ScreenshotCheck /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText("Language in the picture"), { target: { value: "eng+tam" } });
    fireEvent.change(screen.getByLabelText("Screenshot"), { target: { files: [new File(["x"], "sms.png", { type: "image/png" })] } });
    await waitFor(() => expect(screen.getAllByText("Likely dangerous").length).toBeGreaterThan(0));
    expect(vi.mocked(readImageText).mock.calls[0][2]).toBe("eng+tam");
    expect(sent).toEqual([{ kind: "message", text: "Your electricity will be disconnected tonight. Call 9876543210" }]);
  });
});
