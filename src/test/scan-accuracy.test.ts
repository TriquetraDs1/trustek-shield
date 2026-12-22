// @vitest-environment node
/** Cases from the nightly accuracy runs of 19-22 December 2026 that Website check got wrong. */
import { describe, expect, it } from "vitest";
import { runScan } from "../../supabase/functions/_shared/scan/index.ts";
import { domainAgeSignal } from "../../supabase/functions/_shared/scan/checks/domain.ts";
import { destinationLookalikeSignal, findLookalike } from "../../supabase/functions/_shared/scan/checks/lookalike.ts";
import { cloakingSignal, type FetchedPage } from "../../supabase/functions/_shared/scan/checks/page.ts";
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
