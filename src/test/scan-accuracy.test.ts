// @vitest-environment node
/** Cases from the nightly accuracy runs of 19-22 December 2026 that Website check got wrong. */
import { describe, expect, it } from "vitest";
import { runScan } from "../../supabase/functions/_shared/scan/index.ts";
import { domainAgeSignal } from "../../supabase/functions/_shared/scan/checks/domain.ts";
import { destinationLookalikeSignal, findLookalike } from "../../supabase/functions/_shared/scan/checks/lookalike.ts";
import { cloakingSignal, type FetchedPage } from "../../supabase/functions/_shared/scan/checks/page.ts";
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
    for (const real of ["google.de", "google.co.uk", "google.com.bh", "amazon.com.br", "amazon.fr", "www.hdfc.bank.in", "sbi.bank.in", "public-ledger.com", "ledger.org"]) {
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

  it("still warns when they belong to different owners", async () => {
    const signal = await cloakingSignal(phoneGoesTo("https://other.example.net/"), "https://start.example.com/", page("https://sbi.bank.in/"));
    expect(signal).toMatchObject({ status: "warning", weight: 40 });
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
