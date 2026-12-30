import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { MessageReportView } from "@/components/scan/MessageCheck";
import { briefText, messageBrief, websiteBrief } from "@/lib/report/brief";
import { clues, separateClues } from "@/lib/report/clues";
import { searchPhrase } from "@/lib/report/details";
import { runMessageCheck } from "../../supabase/functions/_shared/message/index.ts";
import { claimSignal, scamBackground } from "../../supabase/functions/_shared/message/background.ts";
import { namedOrganisation, ownsHost } from "../../supabase/functions/_shared/message/claimed.ts";
import { giveawaySignal, pageContents } from "../../supabase/functions/_shared/scan/checks/page.ts";
import { runScan } from "../../supabase/functions/_shared/scan/index.ts";
import { memoryStore, type Store } from "../../supabase/functions/_shared/store.ts";

/** Modelled on a real scam seen in December 2026: computers get an error, phones get the scam page. */
const LINK = "https://gift.festival-cash.click/abc?p=w";
const MESSAGE = `PM Narendra Modi: Cash Benefit of ₹2,500 for All Indian Citizens\nClick the link below to receive it instantly.\n${LINK}`;
const SCAM = `<title>Every Indian citizen can receive ₹2,500</title><h1>PM Narendra Modi cash benefit</h1><p>Answer 3 questions to claim it. Share with 15 friends on WhatsApp to receive the money.</p>`;
const now = () => new Date("2026-12-28T05:30:00Z");
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const html = (body: string) => new Response(body, { headers: { "content-type": "text/html" } });
const txt = (data: string) => json({ Status: 0, Answer: [{ type: 16, data: `"${data}"` }] });

const scamSite = async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input));
  if (url.hostname === "dns.google") {
    const name = url.searchParams.get("name")!;
    if (name === "31.87.21.104.origin.asn.cymru.com") return txt("13335 | 104.21.80.0/20 | US | arin | 2014-03-28");
    if (name === "AS13335.asn.cymru.com") return txt("13335 | US | arin | 2010-07-14 | CLOUDFLARENET - Cloudflare, Inc., US");
    return url.searchParams.get("type") === "A" ? json({ Status: 0, Answer: [{ name, type: 1, data: "104.21.87.31" }] }) : json({ Status: 0 });
  }
  if (url.hostname === "rdap.org") {
    const registrar = { roles: ["registrar"], vcardArray: ["vcard", [["fn", {}, "text", "Example Registrar"]]], entities: [{ roles: ["abuse"], vcardArray: ["vcard", [["email", {}, "text", "abuse@registrar.test"], ["tel", {}, "uri", "tel:+1.555"]]] }] };
    return json({ events: [{ eventAction: "registration", eventDate: "2026-11-28T08:00:00Z" }], entities: [registrar] });
  }
  if (url.hostname === "gift.festival-cash.click") {
    return /iPhone|Android/.test(JSON.stringify(init?.headers ?? {})) ? html(SCAM) : new Response("error code: 520", { status: 520 });
  }
  throw new TypeError("offline");
};

describe("a scam that hides from computers", () => {
  const deps = { fetch: scamSite as typeof fetch, now, background: true };

  it("reads the page phones get, and names the owner's registrar and host", async () => {
    const report = await runScan(LINK, {}, deps);
    expect(report.verdict).toBe("dangerous");
    expect(report.page).toMatchObject({ seenAs: "phone", title: "Every Indian citizen can receive ₹2,500" });
    expect(report.signals.some((s) => s.id === "page-content" && s.status === "ok")).toBe(false);
    const brief = websiteBrief(report);
    const facts = Object.fromEntries(brief.facts[0].facts.map((f) => [f.label, f.value]));
    expect(facts).toMatchObject({
      Registered: "28 Nov 2026, 29 days before this check",
      "Sold by (registrar)": "Example Registrar",
      "Registrar's complaint desk": "abuse@registrar.test, +1.555",
      "Hosted through": "Cloudflare (hides the real server)",
    });
    const email = decodeURIComponent(brief.report[0].url);
    expect(email).toMatch(/^mailto:abuse@registrar\.test\?/);
    expect(email).not.toContain(LINK);
    expect(brief.score[0].weight).toBe(60);
  });

  it("tells the same story in the message report", async () => {
    const report = await runMessageCheck(MESSAGE, {}, deps);
    const brief = messageBrief(report, MESSAGE);
    expect(brief.summary).toMatch(/festival-cash\.click, a website registered 29 days before this check/);
    expect(brief.findings[0].label).toBe("Link: Government giveaway on a private site");
    expect(brief.facts.map((g) => g.title)).toEqual(["Key facts", "About the link", "Inside the page", "History of the site"]);
    expect(brief.facts[0].facts.find((f) => f.label === "Where the message sends you")?.value).toBe("festival-cash.click, which isn't one of those");
    expect(brief.recovery?.map((s) => s.when)).toContain("Forwarded it");
    expect(brief.report.map((p) => p.label)).toContain("PIB Fact Check");
    // The full link never goes to another site, only the site's name.
    expect(brief.lookups.every((p) => !p.url.includes("abc"))).toBe(true);
    expect(briefText(brief, "x")).not.toMatch(/festival-cash\.click/);
    render(<MemoryRouter><MessageReportView report={report} message={MESSAGE} /></MemoryRouter>);
    expect(screen.getByRole("link", { name: "Search for the wording" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "What the page says" })).toBeInTheDocument();
  });

  it("asks for hosting only when a person will read the report", async () => {
    const report = await runScan(LINK, {}, { ...deps, background: false });
    expect(report.signals.some((s) => s.id === "hosting")).toBe(false);
  });
});

describe("government giveaways", () => {
  const page = (body: string, finalUrl = "https://yojana-help.example.com/") => giveawaySignal({ html: body, finalUrl, status: 200 } as Parameters<typeof giveawaySignal>[0]);

  it("leaves government sites and long articles alone", () => {
    expect(page(SCAM)?.weight).toBe(60);
    expect(page(SCAM, "https://pmkisan.gov.in/")).toBeNull();
    expect(page(`${SCAM}<p>${"The scheme was announced in parliament. ".repeat(300)}</p>`)).toBeNull();
    expect(page("<title>Handmade mugs</title><p>Free gift with every order, share with 5 friends.</p>")).toBeNull();
  });
});

describe("message background", () => {
  it("adds news reports by publisher and date, and how often the scam was seen", async () => {
    const row = { kind: "fake-kyc", trustek_type: "kyc", status: "confirmed", publishers: 2, last_seen: "2026-12-20", objections: [], evidence: [{ publisher: "The Hindu", url: "https://www.thehindu.com/x", published: "2026-12-20", title: "Private person named" }] };
    const store = { ...memoryStore().store, scamFindings: async () => [row], scamStats: async () => [{ category: "kyc", hits: 3 }, { category: "job", hits: 9 }] } as unknown as Store;
    const background = await scamBackground(store, ["kyc"]);
    expect(background?.checks).toBe(3);
    expect(JSON.stringify(background)).not.toContain("Private person");
    expect(await scamBackground(store, [])).toBeUndefined();
  });

  it("warns when fact-checkers already rated the claim false, using our own archive only", async () => {
    const embed = async () => [1, 0, 0];
    const claim = "PM Narendra Modi has approved a cash benefit of ₹2,500 for all Indian citizens to celebrate Christmas";
    const factCheck = { claim, claimant: null, publisher: "PIB Fact Check", publisher_site: null, url: "https://pib.gov.in/1", title: null, rating: "false", rating_text: "Fake", review_date: "2026-12-20", language: "en", embedding: [1, 0, 0] };
    const { store } = memoryStore({ factChecks: [factCheck] });
    const found = await claimSignal(`${claim}.`, store, embed as never);
    expect(found).toMatchObject({ status: "warning", source: { name: "PIB Fact Check" } });
    expect(await claimSignal("See you at lunch.", store, embed as never)).toBeNull();
    expect(await claimSignal(`${claim}.`, store, undefined)).toBeNull();
  });

  it("searches for the wording without links or numbers", () => {
    expect(searchPhrase("Dear user, call 98765 43210 now to update your KYC https://x.in/a")).toBe("Dear user, call now to update your KYC");
    expect(searchPhrase("ok")).toBeNull();
  });
});

describe("who a message names", () => {
  it("knows real sites from lookalikes, and ignores apps mentioned in passing", () => {
    const sbi = namedOrganisation("Dear SBI customer, reply on WhatsApp")!;
    expect(sbi.name).toBe("SBI");
    expect(ownsHost(sbi, "www.onlinesbi.sbi")).toBe(true);
    expect(ownsHost(sbi, "onlinesbi.sbi.evil.example")).toBe(false);
    const government = namedOrganisation(MESSAGE)!;
    expect(ownsHost(government, "pmkisan.gov.in")).toBe(true);
    expect(ownsHost(government, "pmkisan-gov.in")).toBe(false);
    expect(namedOrganisation("Message me on WhatsApp")).toBeNull();
    expect(namedOrganisation("See https://sbi-login.example/paytm")).toBeNull();
  });
});

describe("words that push the reader", () => {
  it("quotes the message in order", () => {
    const quotes = clues(`${MESSAGE}\nI have already claimed my benefit.`).map((c) => c.quote.toLowerCase());
    expect(quotes).toEqual(["pm narendra modi", "cash benefit of ₹2,500", "click the link below", "instantly", "i have already claimed my benefit"]);
    expect(clues("Are we still meeting for lunch tomorrow at 1?")).toEqual([]);
  });

  it("says nothing about an honest message, even if it uses such words", async () => {
    const text = "Mummy, call me immediately when you reach home.";
    expect(messageBrief(await runMessageCheck(text, {}, { fetch: scamSite as typeof fetch }), text).clues).toEqual([]);
  });
});

describe("what a page is built from", () => {
  it("lists where forms go, code, IDs, app files and chats", () => {
    const html = `<script src="https://cdn.evil.example/a.js"></script><script src="/own.js"></script><script>gtag('config','G-ABCDEF1234');fbq('init', '123456789012345')</script><form action="https://collector.example.net/p.php"></form><a href="https://wa.me/9198">Chat</a><a href="/files/bank.apk">Get</a><a href="/privacy">Privacy</a>`;
    expect(pageContents(html, "https://shop.example.com/")).toEqual({
      formsSendTo: ["example.net"], loadsFrom: ["evil.example"], trackingIds: ["G-ABCDEF1234", "Facebook 123456789012345"], appFiles: 1, chats: ["WhatsApp"], hasPolicies: true,
    });
  });

  it("isn't slowed down by a hostile page", () => {
    const start = performance.now();
    pageContents("<script ".repeat(200_000), "https://x.example/");
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe("marking the message", () => {
  it("finds each clue's place in the message, also after a link", () => {
    const text = "Pay at https://refund-tonight.example/x now.  Your account will be\nblocked tonight, call the police.";
    const found = clues(text);
    expect(found.map((c) => text.slice(c.from, c.to).replace(/\s+/g, " "))).toEqual(found.map((c) => c.quote));
    expect(found.map((c) => c.quote)).toContain("tonight");
  });

  it("never lets two marks overlap", () => {
    const marks = separateClues(clues("Earn Rs 5000 daily, message HR on WhatsApp immediately and share the OTP with friends and family groups."));
    expect(marks.length).toBeGreaterThan(1);
    marks.slice(1).forEach((mark, i) => expect(mark.from).toBeGreaterThanOrEqual(marks[i].to));
  });
});
