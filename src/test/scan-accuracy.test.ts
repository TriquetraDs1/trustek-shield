// @vitest-environment node
/** Cases from the nightly accuracy runs of 19-22 December 2026 that Website check got wrong. */
import { describe, expect, it } from "vitest";
import { connectionFailure, runScan, score, softenForBrandRedirect, softenForEstablishedDomain, softenForVerifiedOwner } from "../../supabase/functions/_shared/scan/index.ts";
import { domainAgeSignal } from "../../supabase/functions/_shared/scan/checks/domain.ts";
import { destinationLookalikeSignal, findLookalike, lookalikeSignal } from "../../supabase/functions/_shared/scan/checks/lookalike.ts";
import { communitySignal } from "../../supabase/functions/_shared/scan/checks/community.ts";
import { cloakingSignal, contentSignals, phishingKitSignal, type FetchedPage } from "../../supabase/functions/_shared/scan/checks/page.ts";
import { addressSignal } from "../../supabase/functions/_shared/scan/address-model.ts";
import { knownScamSignal } from "../../supabase/functions/_shared/scan/checks/known-scams.ts";
import { memoryStore, restStore } from "../../supabase/functions/_shared/store.ts";
import { fit } from "../../scripts/train/train-website-model.ts";
import { parseTarget } from "../../supabase/functions/_shared/scan/url.ts";

const NOW = new Date("2026-12-22T00:00:00Z");
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const severity = (input: string) => findLookalike(parseTarget(input))?.severity ?? "none";
const dnsAnswer = () => json({ Status: 0, Answer: [{ name: "x", type: 1, data: "93.184.216.34" }] });

describe("lookalike addresses", () => {
  it("flags real addresses used as a prefix, and misspellings in subdomains", () => {
    expect(severity("www.office.com.go.example-host.com")).toBe("danger");
    expect(severity("www.roblox.com.pt")).toBe("danger");
    expect(severity("www.amazonn.com-verification-needed.example.site")).toBe("danger");
    expect(severity("support-ledger-login.vercel.app")).toBe("danger");
  });

  it("leaves brands' country sites, reserved endings and everyday words alone", () => {
    for (const real of ["google.de", "google.co.uk", "google.com.bh", "amazon.com.br", "amazon.fr", "www.hdfc.bank.in", "sbi.bank.in", "public-ledger.com", "ledger.org", "fedex.in", "fedex.co.uk", "apple.in", "facebook.in", "google.in", "linkedin.in", "fedexalertline.com"]) {
      expect(severity(real), real).toBe("none");
    }
  });

  it("judges where a link ends up", () => {
    expect(destinationLookalikeSignal(parseTarget("https://short.example.com/x"), "https://paypal-login.example.net/")?.status).toBe("danger");
    expect(destinationLookalikeSignal(parseTarget("https://hdfcbank.com"), "https://www.hdfc.bank.in/")).toBeNull();
    expect(destinationLookalikeSignal(parseTarget("https://example.com"), "https://localhost/")).toBeNull();
  });
});

describe("a page its own host has blocked", () => {
  const blocked = "<title>Suspected Phishing | Cloudflare</title><p>This website has been reported for potential phishing.</p>";
  const scan = (server: string) =>
    runScan("https://word-salad.pages.dev", {}, {
      now: () => NOW,
      model: null,
      fetch: async (url) => {
        if (url.startsWith("https://dns.google")) return dnsAnswer();
        if (url.startsWith("https://word-salad")) return new Response(blocked, { status: 403, headers: { "content-type": "text/html", server } });
        throw new TypeError("offline");
      },
    });

  it("is reported as dangerous, not clean", async () => {
    const report = await scan("cloudflare");
    expect(report.verdict).toBe("dangerous");
    expect(report.signals.find((s) => s.id === "host-warning")?.status).toBe("danger");
    expect(report.signals.some((s) => s.id === "page-content" && s.status === "ok")).toBe(false);
  });

  it("isn't triggered by a page that only copies the title", async () => {
    expect((await scan("nginx")).signals.some((s) => s.id === "host-warning")).toBe(false);
  });
});

describe("phone and computer versions", () => {
  const page = (finalUrl: string): FetchedPage => ({ hops: [], finalUrl, status: 200, contentType: "text/html", html: "<title>a</title>", headers: {} });
  const phoneGoesTo = (location: string) => async (url: string) => {
    if (url.startsWith("https://dns.google")) return dnsAnswer();
    if (url.startsWith("https://start.")) return new Response(null, { status: 302, headers: { location } });
    return new Response("<title>b</title>", { headers: { "content-type": "text/html" } });
  };

  it("is fine when both belong to the same company (SBI)", async () => {
    const signal = await cloakingSignal(phoneGoesTo("https://sbi.co.in/"), "https://start.example.com/", page("https://sbi.bank.in/"));
    expect(signal).toMatchObject({ status: "info", weight: 0 });
  });

  it("reads nothing into a computer visit that Google's robot check turned away", async () => {
    const refused = { ...page("https://www.google.com/sorry/index?continue=x"), status: 429 };
    expect(await cloakingSignal(phoneGoesTo("https://films.blogspot.com/?m=1"), "https://films.blogspot.com/", refused)).toBeNull();
  });

  it("knows ordinary names that are a letter away from a brand's", () => {
    const found = (host: string) => findLookalike(parseTarget(host))?.brand.name;
    expect(found("anytime.overdrive.com")).toBeUndefined();
    expect(found("accounts.cloud.sap")).toBeUndefined();
    expect(found("onedrlve.com")).toBe("OneDrive");
    expect(found("icloude.com")).toBe("iCloud");
  });

  it("allows a company portal that sends phones to the real Microsoft or Google sign-in", async () => {
    const portal = page("https://company.service-now.com/");
    expect(await cloakingSignal(phoneGoesTo("https://login.microsoftonline.com/common/oauth2"), "https://start.example.com/", portal)).toBeNull();
    expect((await cloakingSignal(phoneGoesTo("https://login.microsoftonline.com.example.net/"), "https://start.example.com/", portal))?.status).toBe("warning");
  });

  it("still warns when they belong to different owners", async () => {
    const signal = await cloakingSignal(phoneGoesTo("https://other.example.net/"), "https://start.example.com/", page("https://sbi.bank.in/"));
    expect(signal).toMatchObject({ status: "warning", weight: 40 });
  });
});

/** False alarms found by scanning 60,944 Indian sites on 23 December 2026. */
describe("ordinary Indian sites", () => {
  const page = (html: string, finalUrl = "https://shop.example.in/"): FetchedPage => ({ hops: [], finalUrl, status: 200, contentType: "text/html", html, headers: {} });
  const phoneSees = (response: () => Response) => async (url: string) => (url.startsWith("https://dns.google") ? dnsAnswer() : response());
  const htmlPage = (body: string) => () => new Response(body, { headers: { "content-type": "text/html" } });
  const LOGIN = '<form action="/login"><input type="password"></form>';

  it("don't look disguised when the phone visit is turned away", async () => {
    const blog = page("<title>Village church</title>", "https://church.blogspot.com/");
    expect(await cloakingSignal(phoneSees(() => new Response("slow down", { status: 429 })), "https://church.blogspot.com/", blog)).toBeNull();
  });

  it("may show the sign-in box in one layout only", async () => {
    const bus = page(`<title>Online bus ticket booking : Raja Travels</title>${LOGIN}`);
    expect((await cloakingSignal(phoneSees(htmlPage("<title>Online bus ticket booking : Raja Travels</title>")), "https://shop.example.in/", bus))?.status).toBe("info");
    // A different page with a password box is what a disguise looks like.
    const shop = page("<title>Garden flowers and seeds</title>");
    expect((await cloakingSignal(phoneSees(htmlPage(`<title>Sign in to your bank</title>${LOGIN}`)), "https://shop.example.in/", shop))?.status).toBe("warning");
  });

  it("can have a newsletter box or a Shopify sign-in beside a password box", () => {
    const flagged = (html: string) => contentSignals(page(html)).some((s) => s.id === "offsite-form");
    expect(flagged(`${LOGIN}<form action="https://x.us1.list-manage.com/subscribe"><input type="email"></form>`)).toBe(false);
    expect(flagged('<form action="https://shopify.com/123/account"><input type="password"></form>')).toBe(false);
    expect(flagged('<form action="https://collector.example.net/p.php"><input type="email"><input type="password"></form>')).toBe(true);
  });

  it("aren't phishing kits for using a form service or the colour hotpink", () => {
    const contact = '<style>a{color:hotpink}</style><form action="https://formspree.io/f/x"><input name="name"></form>';
    expect(phishingKitSignal(page(contact))).toBeNull();
    expect(phishingKitSignal(page('<form action="https://formspree.io/f/x"><input type="password"></form>'))?.status).toBe("danger");
  });

  it("can't stall the scan with a page full of unclosed tags", () => {
    const started = Date.now();
    for (const tag of ["<script ", "<", "<form ", "<input ", "<iframe ", "<meta ", "<title"]) contentSignals(page(tag.repeat(1_400_000 / tag.length)));
    expect(Date.now() - started).toBeLessThan(10_000); // Used to take minutes
  }, 15_000); // Longer than the limit above, so a slow machine isn't stopped at Vitest's default 5 s

  it("aren't judged on guesses when the owner has been checked", () => {
    const signal = (id: string, status: "warning" | "danger", weight: number) => ({ id, category: "content" as const, label: id, summary: "", status, weight });
    const signals = [signal("page-wording", "warning", 35), signal("brand-login", "danger", 60)];
    softenForVerifiedOwner(signals, "webmail.example.gov.in");
    expect(signals.map((s) => s.weight)).toEqual([3, 60]);
    const copy = [signal("page-wording", "warning", 35)];
    softenForVerifiedOwner(copy, "example-gov.in");
    expect(copy[0].weight).toBe(35);
  });

  it("may name a service in their own subdomain, once the domain is old", () => {
    const soften = (host: string, registered: string) => {
      const signals = [lookalikeSignal(parseTarget(host)), { id: "domain-age", category: "domain" as const, label: "", summary: "", status: "ok" as const, details: { registered } }];
      softenForEstablishedDomain(signals, false, NOW);
      return signals[0].status;
    };
    expect(soften("whatsapp.example-news.in", "2010-01-01")).toBe("warning");
    expect(soften("whatsapp.example-news.in", "2026-11-01")).toBe("danger");
    expect(soften("whatsapp-login.example-news.in", "2010-01-01")).toBe("danger");
  });
});

describe("a brand's own sites", () => {
  it("trusts an unlisted address only if it is the brand's exact name, years old, and leads to the brand", () => {
    const status = (input: string, registered: string, finalUrl: string | null) => {
      const target = parseTarget(input);
      const watch = { id: "community", category: "reputation" as const, label: "", status: "warning" as const, weight: 25, summary: "", details: { foundBy: "certificate-log watch" } };
      const signals = [lookalikeSignal(target), { id: "domain-age", category: "domain" as const, label: "", status: "ok" as const, summary: "", details: { registered } }, watch];
      softenForBrandRedirect(signals, target, finalUrl, NOW);
      return [signals[0].status, signals[2].status].join(" ");
    };
    expect(status("delhivery.in", "2015-01-01", "https://www.delhivery.com/")).toBe("info info");
    expect(status("delhivery.in", "2026-11-01", "https://www.delhivery.com/")).toBe("danger warning");
    expect(status("delhivery.in", "2015-01-01", "https://delhivery.in/login")).toBe("danger warning");
    expect(status("delhivery.in", "2015-01-01", null)).toBe("danger warning");
    expect(status("delhivery-kyc.in", "2015-01-01", "https://www.delhivery.com/")).toBe("danger warning");
    expect(status("login.delhivery.in", "2015-01-01", "https://www.delhivery.com/")).toBe("danger warning");
  });

  it("ignores the certificate watch on a brand's own site, but not a reviewed entry", async () => {
    const entry = { domain: "fedex.in", source: "ct_log" as const, reason: "Uses the name", reporters: 0, first_seen: "2026-12-23T00:00:00Z" };
    const pending = memoryStore({ blocklist: [{ ...entry, status: "pending" }] }).store;
    expect((await communitySignal(pending, "fedex.in", "fedex.in")).status).toBe("ok");
    const confirmed = memoryStore({ blocklist: [{ ...entry, status: "confirmed" }] }).store;
    expect((await communitySignal(confirmed, "fedex.in", "fedex.in")).status).toBe("danger");
  });
});

describe("accuracy page", () => {
  it("asks only for the nightly test's results, without the evidence", async () => {
    const asked: string[] = [];
    const store = restStore(async (url) => (asked.push(decodeURIComponent(String(url))), json([])), "https://db.example", "key");
    await store.nightlyResults(90);
    expect(asked[0]).toContain("select=label,verdict,run_date&");
    expect(asked[0]).toContain('source=in.("OpenPhish","curated list","Tranco top sites")');

    const memory = memoryStore().store;
    const sample = { input: "x", label: "phishing" as const, verdict: "dangerous", risk_score: 90, signals: {}, run_date: "2026-12-20" };
    await memory.addEvalSamples([{ ...sample, source: "OpenPhish" }, { ...sample, source: "agent: OpenPhish" }]);
    expect(await memory.nightlyResults(90)).toEqual([{ label: "phishing", verdict: "dangerous", run_date: "2026-12-20" }]);
  });
});

describe("domain age", () => {
  const events = { events: [{ eventAction: "registration", eventDate: "2026-12-20T00:00:00Z" }] };

  it("asks the registry directly", async () => {
    const asked: string[] = [];
    const signal = await domainAgeSignal(async (url) => (asked.push(url), json(events)), "new-shop.com", NOW);
    expect(asked).toEqual(["https://rdap.verisign.com/com/v1/domain/new-shop.com"]);
    expect(signal.status).toBe("danger");
  });

  it("falls back to rdap.org when the registry fails", async () => {
    const signal = await domainAgeSignal(async (url) => (url.includes("rdap.org") ? json(events) : json({}, 503)), "new-shop.com", NOW);
    expect(signal.status).toBe("danger");
  });
});

describe("address model", () => {
  const weight = (input: string) => addressSignal(parseTarget(input))?.weight ?? 0;

  it("recognises names built like known scam addresses", () => {
    expect(weight("reported-location-apple.center")).toBeGreaterThan(0);
    expect(weight("54830012-h1dtystnf-6639540672-vzk4a1z.pages.dev")).toBeGreaterThan(0);
  });

  it("stays quiet on ordinary sites, including small ones on free hosting", () => {
    for (const real of ["wikipedia.org", "srmist.edu.in", "bbc.com", "zomato.com", "relationshipcoachvandana.vercel.app", "cerberus-risk-engine.vercel.app", "trustek-shield.pages.dev"]) {
      expect(weight(real), real).toBeLessThan(35);
    }
  });

  it("doesn't raise the alarm by itself on a domain that has existed for years", async () => {
    const scan = (registered: string) =>
      runScan("https://reported-location-find.center", {}, {
        now: () => NOW,
        model: null,
        fetch: async (url) => {
          if (url.includes("rdap")) return json({ events: [{ eventAction: "registration", eventDate: registered }] });
          if (url.startsWith("https://dns.google")) return dnsAnswer();
          return new Response("<title>Hello</title>", { headers: { "content-type": "text/html" } });
        },
      });
    const pattern = async (registered: string) => (await scan(registered)).signals.find((s) => s.id === "address-pattern")?.weight ?? 0;
    expect(await pattern("2026-06-01T00:00:00Z")).toBeGreaterThan(5);
    expect(await pattern("2012-06-01T00:00:00Z")).toBe(5);
  });
});

describe("shared addresses run by real organisations", () => {
  it("doesn't treat government sites as free hosting", () => {
    expect(parseTarget("get-document-legalised.service.gov.uk").platform).toBeNull();
  });

  it("knows Microsoft's and Google's newer addresses", () => {
    expect(destinationLookalikeSignal(parseTarget("https://forms.office.com"), "https://forms.cloud.microsoft/")).toBeNull();
    expect(severity("cloudonair.withgoogle.com")).toBe("none");
  });
});

describe("known scams collected by the training agent", () => {
  const { store } = memoryStore();
  const look = async (input: string) => (await knownScamSignal(store, parseTarget(input)))[0]?.weight ?? 0;

  it("recognises the same address and close copies, but not other sites", async () => {
    await store.saveKnownScams([{ host: "kermari-zuldavo-cu20.pages.dev", name: "kermari-zuldavo-cu20", source: "OpenPhish", reached: true }]);
    expect(await look("https://kermari-zuldavo-cu20.pages.dev/login")).toBe(60);
    expect(await look("kermari-zuldavo-cu21.pages.dev")).toBe(20);
    expect(await look("kermit-the-frog.pages.dev")).toBe(0);
    expect(await look("wikipedia.org")).toBe(0);
  });
});

describe("reading training data", () => {
  it("reads past the database's 1,000-row page limit", async () => {
    const rows = Array.from({ length: 2300 }, (_, i) => ({ input: `site${i}` }));
    const store = restStore(async (url) => {
      const query = new URL(url).searchParams;
      const offset = Number(query.get("offset"));
      return json(rows.slice(offset, offset + Math.min(1000, Number(query.get("limit")))));
    }, "https://db.example", "key");
    expect(await store.evalSamples(90)).toHaveLength(2300);
  });
});

describe("replacing the scoring model", () => {
  const rows = Array.from({ length: 400 }, (_, i) => ({
    key: `site${i}.example`,
    signals: (i % 2 ? { "no-https": "warning" } : { "page-content": "ok" }) as Record<string, string>,
    riskScore: i % 2 ? 25 : 0,
    ruleFlagged: false,
    y: (i % 2) as 0 | 1,
  }));

  it("keeps the current model unless the new one does better on links kept out of training", () => {
    const first = fit(rows, null);
    expect(first.ok).toBe(true);
    expect(fit(rows, first.model).ok).toBe(false);
  });
});

describe("sites whose secure connection fails from our server", () => {
  const failure = (reason: string, url = "https://uidai.gov.in/") => connectionFailure(new TypeError(`error sending request for url (${url}): client error (Connect): ${reason}`));

  it("doesn't call a certificate invalid when our server is the one that can't connect", () => {
    // What www.indianrail.gov.in and uidai.gov.in gave on 24 December 2026. Both certificates are valid.
    for (const reason of ["received fatal alert: HandshakeFailure", "invalid peer certificate: UnknownIssuer"]) {
      const signals = failure(reason);
      expect(signals.some((s) => s.status === "danger" || s.status === "warning"), reason).toBe(false);
      expect(signals.find((s) => s.id === "page")?.status, reason).toBe("error");
      expect(score(signals).verdict, reason).not.toBe("suspicious");
    }
  });

  it("still warns about a certificate that is really broken", () => {
    for (const reason of ["invalid peer certificate: Expired", "invalid peer certificate: NotValidForName", 'invalid peer certificate: certificate not valid for name "a.com"']) {
      expect(failure(reason)[0], reason).toMatchObject({ id: "https", status: "danger", weight: 35 });
    }
    // Newer versions of Deno put the reason in the cause.
    expect(connectionFailure(Object.assign(new TypeError("fetch failed"), { cause: "invalid peer certificate: Expired" }))[0].status).toBe("danger");
  });

  it("isn't fooled by words in the address", () => {
    expect(failure("Connection reset by peer", "https://expired-ssl-certificate.com/")).toMatchObject([{ id: "page", status: "error" }]);
  });
});
