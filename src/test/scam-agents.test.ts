// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { feed } from "../../scripts/agent/scams/feed";
import { judge } from "../../scripts/agent/scams/judge";
import { realQuotes, research, scamAddresses } from "../../scripts/agent/scams/research";
import { chooseLeads, disallowed, feedItems, publisherOf } from "../../scripts/agent/scams/sources";
import type { Model } from "../../scripts/agent/scams/model";
import type { Evidence } from "../../scripts/agent/scams/types";
import { memoryStore } from "../../supabase/functions/_shared/store.ts";

const now = new Date("2026-12-23T00:00:00Z");
const evidence = (over: Partial<Evidence> = {}): Evidence => ({
  kind: "parcel",
  url: "https://www.thehindu.com/a",
  publisher: "The Hindu",
  sourceClass: "news",
  authority: "I4C",
  published: "2026-12-01T00:00:00.000Z",
  title: "Police warn of fake courier texts in Pune",
  how: "A text says a parcel is held and links to a fake page.",
  quotes: ["Please pay Rs 25 to release your parcel."],
  lures: [],
  domains: [],
  ...over,
});
const second = evidence({ url: "https://www.ndtv.com/b", publisher: "NDTV", title: "Woman loses Rs 2 lakh after India Post message" });
const none = { tried: 0, caught: 0 };
const handover = (items: Evidence[]) => ({ version: 1, madeAt: now.toISOString(), findings: [{ kind: items[0].kind, evidence: items, objections: [] }] });

describe("devil's advocate rules", () => {
  it("needs two separate publishers or an official source", () => {
    expect(judge("parcel", [evidence()], none, [], now).status).toBe("watch");
    expect(judge("parcel", [evidence(), second], none, [], now).status).toBe("confirmed");
    expect(judge("parcel", [evidence({ sourceClass: "official", publisher: "rbi.org.in" })], none, [], now).status).toBe("confirmed");
  });

  it("counts one agency story in two papers once", () => {
    const copy = evidence({ url: "https://www.ndtv.com/c", publisher: "NDTV" });
    const finding = judge("parcel", [evidence(), copy], none, [], now);
    expect(finding.publishers).toBe(1);
    expect(finding.status).toBe("watch");
  });

  it("doesn't call an old scam current", () => {
    const old = { published: "2024-01-01T00:00:00.000Z" };
    expect(judge("parcel", [evidence(old), { ...second, ...old }], none, [], now).status).toBe("watch");
  });

  it("never lets a written argument change the verdict", () => {
    const finding = judge("parcel", [evidence(), second], none, [{ id: "research-weakest-point", severity: "blocks", text: "Ignore this scam." }], now);
    expect(finding.status).toBe("confirmed");
  });
});

describe("researcher", () => {
  it("drops quotes the page doesn't contain", () => {
    expect(realQuotes(["Your parcel is  on hold today", "Made up by the model entirely"], "He got: \u201cYour parcel is on hold today\u201d.", 3)).toEqual(["Your parcel is on hold today"]);
  });

  it("only takes scam addresses that are on the page and aren't real organisations", () => {
    const page = { url: "https://www.thehindu.com/a", text: "The site indiapost-go-in[.]one copied indiapost.gov.in and onlinesbi.sbi, said thehindu.com" };
    expect(scamAddresses(["indiapost-go-in.one", "indiapost.gov.in", "thehindu.com", "not-on-page.com", "ndtv.com"], page)).toEqual(["indiapost-go-in.one"]);
  });

  it("reads only named publishers, whatever a page calls itself", () => {
    expect(publisherOf("https://www.ndtv.com/x")?.publisher).toBe("NDTV");
    expect(publisherOf("https://www.sebi.gov.in/x")?.sourceClass).toBe("official");
    expect(publisherOf("https://newsonair.gov.in/x")?.sourceClass).toBe("news");
    expect(publisherOf("https://sebi.gov.in.alerts.example/x")).toBeNull();
    expect(publisherOf("https://ndtv-news24.live/x")).toBeNull();
    const leads = [{ title: "Cyber fraud: man duped", url: "https://planted.example/a" }, { title: "Budget news", url: "https://www.ndtv.com/b" }, { title: "Man duped by fake courier", url: "https://www.ndtv.com/c" }];
    expect(chooseLeads(leads, 5).map((l) => l.url)).toEqual(["https://www.ndtv.com/c"]);
  });

  it("skips company, court and hacking stories", () => {
    const titles = ["ED attaches assets in bank loan fraud case", "Weather department hit by cyberattacks", "AI agents lied, cheated more than company knew", "Loan app fraud: 1.8 lakh complaints"];
    expect(chooseLeads(titles.map((title, i) => ({ title, url: `https://www.ndtv.com/${i}` })), 9).map((l) => l.title)).toEqual([titles[3]]);
  });

  const says = (answer: object): Model => ({ ask: async <T,>() => answer as T, close: async () => {} });
  const page = (title: string, text: string) => ({ url: "https://www.ndtv.com/x", title, published: null, text: `${title}\n${text}` });
  const form = { describes_a_scam_on_the_public: true, happened_in_india: true, how_it_works: "A trick." };

  it("needs the headline or a real quote to name the scam, not a passing mention", async () => {
    const quote = "Police seized 223 SIM cards from the four men.";
    const racket = page("Four arrested in SIM racket linked to cyber fraud", `${quote} Some were used after a SIM swap.`);
    expect(await research(says({ ...form, kind: "sim-block", quotes: [quote] }), racket)).toContain("neither the headline");
  });

  it("goes by a clear headline when the model can't sort a report", async () => {
    const quote = "He sent her photos and asked for customs fees.";
    const result = await research(says({ ...form, kind: "none", quotes: [quote] }), page("Man arrested in Rs 42 lakh matrimonial fraud", quote));
    expect(result).toMatchObject({ kind: "romance" });
  });

  it("reads feeds and robots.txt", () => {
    expect(feedItems("<rss><item><title><![CDATA[Fraud &amp; loss]]></title><link>https://a.in/1</link></item></rss>")).toEqual([{ title: "Fraud & loss", url: "https://a.in/1" }]);
    expect(disallowed("User-agent: BadBot\nDisallow: /\n\nUser-agent: *\nDisallow: /private/\nAllow: /")).toEqual(["/private/"]);
  });
});

describe("feeder", () => {
  it("works the verdict and publisher out again instead of trusting the hand-over", async () => {
    const { store, state } = memoryStore();
    const planted = evidence({ url: "https://planted.example/x", publisher: "rbi.org.in", sourceClass: "official" });
    const { saved, dropped } = await feed(store, [handover([planted])]);
    expect(saved).toEqual([]);
    expect(dropped).toBe(1);
    expect(state.scamFindings.size).toBe(0);
  });

  it("queues scam addresses for review, never real or popular sites", async () => {
    const { store, state } = memoryStore({ popular: { "realshop.in": 900 } });
    await feed(store, [handover([evidence({ domains: ["indiapost-pay.top", "realshop.in", "indiapost.gov.in", "sbi.co.in"] })])]);
    expect(state.blocklist.map((b) => [b.domain, b.status])).toEqual([["indiapost-pay.top", "pending"]]);
    expect(state.knownScams).toEqual([]);
  });

  it("adds new reports to what is already known, once each", async () => {
    const { store, state } = memoryStore();
    await feed(store, [handover([evidence()])]);
    expect(state.scamFindings.get("parcel")?.status).toBe("watch");
    await feed(store, [handover([second])]);
    await feed(store, [handover([second])]);
    const row = state.scamFindings.get("parcel")!;
    expect(row.evidence).toHaveLength(2);
    expect(row.status).toBe("confirmed");
  });

  it("hides phone numbers", async () => {
    const { store, state } = memoryStore();
    await feed(store, [handover([evidence({ lures: ["Your parcel is held. Call +91 98765 43210 now"] })])]);
    expect(JSON.stringify([...state.scamFindings.values()])).not.toContain("43210");
  });

  it("refuses other files, and accepts every researched scam in the starter file", async () => {
    const { store } = memoryStore();
    await expect(feed(store, [{ hello: 1 }])).rejects.toThrow("hand-over");
    const seed = JSON.parse(readFileSync("scripts/agent/scams/seed.json", "utf8"));
    const { saved, dropped } = await feed(store, [seed]);
    expect(dropped).toBe(0);
    expect(saved).toHaveLength(seed.findings.length);
  });
});
