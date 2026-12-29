// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { newsBrief } from "@/lib/report/brief";
import { runNewsCheck } from "../../supabase/functions/_shared/news/index.ts";
import { askWorker } from "../../supabase/functions/_shared/news/front.ts";
import { extractArticle, headlineFromAddress } from "../../supabase/functions/_shared/news/extract.ts";
import { normalizeRating } from "../../supabase/functions/_shared/news/factcheck.ts";
import { checkWorthyClaims, keywords } from "../../supabase/functions/_shared/news/text.ts";
import { headlineWords, sameStory, searchHeadlines, toHeadline } from "../../supabase/functions/_shared/news/headlines.ts";
import { memoryStore } from "../../supabase/functions/_shared/store.ts";

const NOW = new Date("2026-12-19T00:00:00Z");
type Route = (url: string) => Response;
const fakeFetch = (routes: Record<string, Route>) => async (url: string) => {
  const key = Object.keys(routes).find((p) => url.startsWith(p));
  if (!key) throw new TypeError(`fetch failed: ${url}`);
  return routes[key](url);
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
const html = (b: string, status = 200) => new Response(b, { status, headers: { "content-type": "text/html" } });
const dns = () => json({ Status: 0, Answer: [{ name: "x", type: 1, data: "203.0.113.9" }] });

const gdelt = (domains: string[]) => () =>
  json({ articles: domains.map((d, i) => ({ url: `https://www.${d}/story-${i}`, title: `Story ${i}`, seendate: "20261215T101500Z", domain: d, language: "English" })) });

const ARTICLE = `<html><head>
  <meta property="og:title" content="RBI announces new ₹2,000 coin from January 2027">
  <meta property="og:site_name" content="Daily Truth Now">
  <script type="application/ld+json">{"@type":"NewsArticle","datePublished":"2026-12-17T08:00:00Z","author":{"name":"Staff"}}</script>
  </head><body><article>
  <p>The Reserve Bank of India announced on Monday that a new ₹2,000 coin will enter circulation from January 2027, officials said.</p>
  <p>Governor Sanjay Malhotra said 50 crore coins will be minted at Mumbai and Hyderabad.</p>
  </article></body></html>`;

describe("article extraction", () => {
  it("reads title, date, author and body", () => {
    const a = extractArticle(ARTICLE, "https://dailytruthnow.com/rbi-coin");
    expect(a.title).toBe("RBI announces new ₹2,000 coin from January 2027");
    expect(a.published).toBe("2026-12-17T08:00:00Z");
    expect(a.author).toBe("Staff");
    expect(a.siteName).toBe("Daily Truth Now");
    expect(a.body).toMatch(/50 crore coins/);
  });

  it("picks names, numbers and claims to search for", () => {
    expect(keywords("RBI announces new ₹2,000 coin from January 2027")).toEqual(expect.arrayContaining(["RBI", "₹2,000", "January", "2027"]));
    const claims = checkWorthyClaims("RBI announces new coin", "Governor Sanjay Malhotra said 50 crore coins will be minted at Mumbai and Hyderabad. It was a sunny day in the city today.");
    expect(claims[1]).toMatch(/50 crore/);
  });

  it("groups fact-checkers' ratings", () => {
    expect(normalizeRating("Pants on Fire!")).toBe("false");
    expect(normalizeRating("Missing context")).toBe("misleading");
    expect(normalizeRating("Fake")).toBe("false");
    expect(normalizeRating("भ्रामक")).toBe("misleading");
    expect(normalizeRating("True")).toBe("true");
    expect(normalizeRating("Satire")).toBe("satire");
  });
});

describe("runNewsCheck", () => {
  it("reports a claim that fact-checkers rated false", async () => {
    const fetch = fakeFetch({
      "https://dns.google/resolve": dns,
      "https://dailytruthnow.com/": () => html(ARTICLE),
      "https://rdap.org/domain/": () => json({ events: [{ eventAction: "registration", eventDate: "2026-11-30T00:00:00Z" }] }),
      "https://factchecktools.googleapis.com/": () =>
        json({
          claims: [{
            text: "RBI will issue a new ₹2,000 coin from January 2027",
            claimant: "Social media posts",
            claimReview: [{ publisher: { name: "PIB Fact Check", site: "pib.gov.in" }, url: "https://pib.gov.in/factcheck/1", textualRating: "Fake", reviewDate: "2026-12-18T00:00:00Z" }],
          }],
        }),
      "https://api.gdeltproject.org/": gdelt([]),
    });
    const report = await runNewsCheck({ url: "dailytruthnow.com/rbi-coin" }, { FACTCHECK_API_KEY: "k" }, { fetch, now: () => NOW });
    expect(report.verdict).toBe("rated_false");
    expect(report.factChecks[0].publisher).toBe("PIB Fact Check");
    expect(report.signals.find((s) => s.id === "coverage")?.status).toBe("warning");
    expect(report.signals.find((s) => s.id === "domain-age")?.status).toBe("warning");
  });

  it("says a story is widely reported when established outlets carry it", async () => {
    const fetch = fakeFetch({
      "https://dns.google/resolve": dns,
      "https://www.thehindu.com/": () => html(ARTICLE.replace("Daily Truth Now", "The Hindu")),
      "https://factchecktools.googleapis.com/": () => json({}),
      "https://api.gdeltproject.org/": gdelt(["ndtv.com", "indianexpress.com", "reuters.com", "localnews.in", "another.in", "thehindu.com"]),
    });
    const report = await runNewsCheck({ url: "https://www.thehindu.com/news/rbi-coin" }, { FACTCHECK_API_KEY: "k" }, { fetch, now: () => NOW });
    expect(report.outlet.established).toBe(true);
    expect(report.verdict).toBe("widely_reported");
    expect(report.coverage?.independentSites).toBe(5);
  });

  it("spots imitation outlets, satire, and chain messages", async () => {
    const base = { "https://dns.google/resolve": dns, "https://factchecktools.googleapis.com/": () => json({}), "https://api.gdeltproject.org/": gdelt([]), "https://rdap.org/domain/": () => json({}, 404) };
    const fake = await runNewsCheck({ url: "ndtv-news24.live/x" }, { FACTCHECK_API_KEY: "k" }, { fetch: fakeFetch({ ...base, "https://ndtv-news24.live/": () => html(ARTICLE) }), now: () => NOW });
    expect(fake.signals.find((s) => s.id === "source")?.status).toBe("danger");
    expect(fake.verdict).toBe("unverified");

    const satire = await runNewsCheck({ url: "theonion.com/a" }, {}, { fetch: fakeFetch({ ...base, "https://theonion.com/": () => html(ARTICLE) }), now: () => NOW });
    expect(satire.verdict).toBe("satire");

    const chain = await runNewsCheck(
      { text: "SHOCKING!! Government will shut down all ATMs for 10 days from Monday. Forwarded as received, share with everyone before it's deleted." },
      {},
      { fetch: fakeFetch(base), now: () => NOW },
    );
    expect(chain.signals.map((s) => s.id)).toEqual(expect.arrayContaining(["chain-message", "clickbait"]));
    expect(chain.signals.find((s) => s.id === "fact-checks")?.status).toBe("skipped");
    expect(chain.verdict).toBe("unverified");
  });

  it("keeps working when the news index is down", async () => {
    const fetch = fakeFetch({ "https://factchecktools.googleapis.com/": () => json({}), "https://api.gdeltproject.org/": () => new Response("Please limit requests", { status: 429 }) });
    const report = await runNewsCheck({ text: "The city council approved a new metro line with 12 stations on Friday." }, { FACTCHECK_API_KEY: "k" }, { fetch, now: () => NOW });
    expect(report.signals.find((s) => s.id === "coverage")?.status).toBe("error");
    expect(report.verdict).toBe("cant_tell");
  });
});

describe("headline index", () => {
  const article = (url: string, title: string, lang = "en") => ({ url, title, lang, date: "2026-12-18T09:00:00Z" });
  const story = (a: string, b: string, from?: "trusted") => sameStory(headlineWords(a), headlineWords(b), from);

  it("keeps news from outlets Trustek counts, and skips standing pages", () => {
    expect(toHeadline(article("https://www.thehindu.com/a", "Kenya declares end of Ebola outbreak after 42-day countdown"))?.domain).toBe("thehindu.com");
    expect(toHeadline(article("https://somestation.iheart.com/a", "Kenya declares end of Ebola outbreak after 42-day countdown"))).toBeNull();
    expect(toHeadline(article("https://www.thehindu.com/a", "Kenia erklärt Ende des Ebola-Ausbruchs", "de"))).toBeNull();
    expect(toHeadline(article("https://www.moneycontrol.com/a", "IRFC Share Price Today, IRFC Stock Price Live NSE/BSE Updates"))).toBeNull();
  });

  it("recognises the same story in other words, not just the same topic", () => {
    expect(story("Ebola virus: Kenya declares outbreak over after 42 days with no new cases", "Kenya declares end of Ebola outbreak after 42-day countdown")).toBe(true);
    expect(story("Indian Bank restores internet banking services after a prolonged outage", "Indian Bank restores internet banking after days", "trusted")).toBe(true);
    expect(story("RBI to shut all ATMs for ten days from Monday", "RBI raises free ATM withdrawal limit for metro customers")).toBe(false);
    expect(story("Rahul Gandhi arrested at Chinakuri mine for carrying a gun", "'Miners were murdered': Rahul Gandhi demands action over Chinakuri mine tragedy")).toBe(false);
    // A famous name is in the news every day; the made-up part is what has to match.
    expect(story("Prime Minister Modi arrested today", "'Great Prime Minister of India': US envoy hails Modi's participation in Florida event")).toBe(false);
    expect(story("Supreme Court bans WhatsApp in India", "Supreme Court bans construction across 100-year floodplain zone of Ganga")).toBe(false);
    expect(story("Prime Minister Narendra Modi announces free laptops for students", "Prime Minister Narendra Modi announces new rail line")).toBe(false);
    expect(story("Rahul Gandhi's convoy stopped near Asansol", "Rahul Gandhi defamation case moved to Delhi")).toBe(false);
  });

  const headlines = ["ndtv.com", "thehindu.com", "bbc.com", "freepressjournal.in"].map((d) => toHeadline(article(`https://www.${d}/metro`, "City council approves new metro line with 12 stations"))!);
  const TEXT = "The city council approved a new metro line with 12 stations on Friday.";
  const routes = { "https://factchecktools.googleapis.com/": () => json({}), "https://api.gdeltproject.org/": () => new Response("", { status: 429 }) };

  it("finds other coverage without GDELT's search", async () => {
    const { store } = memoryStore();
    await store.saveHeadlines(headlines);
    const report = await runNewsCheck({ text: TEXT }, { FACTCHECK_API_KEY: "k" }, { fetch: fakeFetch(routes), now: () => NOW, store });
    expect(report.coverage).toMatchObject({ independentSites: 4, establishedSites: ["NDTV", "The Hindu", "BBC"] });
    expect(report.verdict).toBe("widely_reported");
  });

  it("doesn't call a story unconfirmed just because the index lacks it", async () => {
    const { store } = memoryStore();
    await store.saveHeadlines(headlines);
    const report = await runNewsCheck({ text: "The health ministry banned the sale of loose cigarettes near schools on Friday." }, { FACTCHECK_API_KEY: "k" }, { fetch: fakeFetch(routes), now: () => NOW, store });
    expect(report.signals.find((s) => s.id === "coverage")?.status).toBe("info");
    expect(report.verdict).toBe("cant_tell");
  });
});

describe("when an outlet turns our server away", () => {
  const routes = { "https://dns.google/resolve": dns, "https://www.ndtv.com/": () => html("<title>Access Denied</title>", 403), "https://factchecktools.googleapis.com/": () => json({}), "https://api.gdeltproject.org/": () => new Response("", { status: 429 }) };
  const URL = "https://www.ndtv.com/india-news/city-council-approves-new-metro-line-with-12-stations-7712345";

  it("reads the headline from the address", () => {
    expect(headlineFromAddress(URL)).toBe("City council approves new metro line with 12 stations");
    expect(headlineFromAddress("https://theprint.in/india/city-council-approves-new-metro-line/2301155/")).toBe("City council approves new metro line");
    expect(headlineFromAddress("https://timesofindia.indiatimes.com/india/articleshow/1234567.cms")).toBeNull();
    expect(headlineFromAddress("https://www.ndtv.com/india-news")).toBeNull();
  });

  it("checks the headline and says so", async () => {
    const { store } = memoryStore();
    await store.saveHeadlines(["thehindu.com", "bbc.com", "ndtv.com"].map((d) => toHeadline({ url: `https://www.${d}/metro`, title: "City council approves new metro line with 12 stations", lang: "en", date: "2026-12-18T09:00:00Z" })!));
    const report = await runNewsCheck({ url: URL }, { FACTCHECK_API_KEY: "k" }, { fetch: fakeFetch(routes), now: () => NOW, store });
    expect(report).toMatchObject({ headlineOnly: true, verdict: "widely_reported", outlet: { name: "NDTV" } });
    expect(report.headline).toMatch(/only its headline/);
    expect(report.signals.find((s) => s.id === "article-unread")?.status).toBe("error");
  });

  it("doesn't say the outlet published it when only the link's wording says so", async () => {
    const report = await runNewsCheck({ url: URL }, { FACTCHECK_API_KEY: "k" }, { fetch: fakeFetch(routes), now: () => NOW });
    expect(report).toMatchObject({ verdict: "cant_tell", addressOnly: true });
    expect(report.headline).toMatch(/couldn't confirm that NDTV published/);
    expect(JSON.stringify(newsBrief(report))).not.toMatch(/was published by/);
  });

  it("names the outlet when we collected that headline from it", async () => {
    const { store } = memoryStore();
    await store.saveHeadlines([toHeadline({ url: URL, title: "City council approves new metro line with 12 stations", lang: "en", date: "2026-12-18T09:00:00Z" })!]);
    const report = await runNewsCheck({ url: URL }, { FACTCHECK_API_KEY: "k" }, { fetch: fakeFetch(routes), now: () => NOW, store });
    expect(report.verdict).toBe("known_outlet");
    expect(report.addressOnly).toBeUndefined();
  });

  it("still gives an error for an article that is gone or has no headline in its address", async () => {
    const gone = { ...routes, "https://www.ndtv.com/": () => html("<title>Not found</title>", 404) };
    await expect(runNewsCheck({ url: URL }, {}, { fetch: fakeFetch(gone), now: () => NOW })).rejects.toThrow("HTTP 404");
    await expect(runNewsCheck({ url: "https://www.ndtv.com/x" }, {}, { fetch: fakeFetch(routes), now: () => NOW })).rejects.toThrow("HTTP 403");
  });
});

describe("how far back we say we looked", () => {
  it("isn't stretched by one article with a wrong date", async () => {
    const { store } = memoryStore();
    const row = (url: string, date: string) => toHeadline({ url, title: "City council approves new metro line with 12 stations", lang: "en", date })!;
    await store.saveHeadlines([row("https://www.thehindu.com/a", "2026-01-10T00:00:00Z"), row("https://www.bbc.com/a", "2026-12-18T00:00:00Z")]);
    expect((await searchHeadlines(store, ["City council approves new metro line"]))?.since.slice(0, 10)).toBe("2026-12-04");
  });
});

describe("asking the worker", () => {
  const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });
  const quietly = () => vi.spyOn(console, "error").mockImplementation(() => undefined);

  it("asks for the lighter check when the full one was stopped", async () => {
    quietly();
    const asked: boolean[] = [];
    const answer = await askWorker(async (quick) => (asked.push(quick), quick ? reply(200, { verdict: "unverified" }) : reply(546)), false, async () => undefined);
    expect(asked).toEqual([false, true]);
    expect(answer).toEqual({ status: 200, body: { verdict: "unverified" } });
  });

  it("passes a wrong link on at once, and says when the service is busy", async () => {
    quietly();
    expect(await askWorker(async () => reply(400, { error: "Bad link" }), false, async () => undefined)).toEqual({ status: 400, body: { error: "Bad link" } });
    expect((await askWorker(() => Promise.reject(new Error("timeout")), false, async () => undefined)).status).toBe(503);
  });
});
