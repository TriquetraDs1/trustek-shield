// @vitest-environment node
import { describe, expect, it } from "vitest";
import { importSites, summary } from "../../scripts/agent/india/import.ts";
import { pick } from "../../scripts/agent/india/plan.ts";
import { politeRegistry, scanSite } from "../../scripts/agent/india/scan.ts";
import { classify, indianScam, looksIndian, QUOTAS, type Candidate } from "../../scripts/agent/india/sites.ts";
import { memoryStore, type SiteScan } from "../../supabase/functions/_shared/store.ts";

const notOnlyIndia = () => false;
const onlyIndia = () => true;

describe("choosing Indian sites", () => {
  it("sorts addresses into kinds", () => {
    const kind = (origin: string) => classify(origin, notOnlyIndia)?.kind;
    expect(kind("https://sbi.bank.in")).toBe("bank");
    expect(kind("https://www.up.gov.in")).toBe("government");
    expect(kind("https://pune.nic.in")).toBe("government");
    expect(kind("https://www.iitb.ac.in")).toBe("education");
    expect(kind("https://apnakhabar.in")).toBe("news");
    expect(kind("https://aikkastore.in")).toBe("shop");
    expect(kind("https://ramplumbing.co.in")).toBe("general");
  });

  it("wants proof from the page when the address isn't Indian", () => {
    expect(classify("https://sharmatravels.com", notOnlyIndia)).toBeNull();
    expect(classify("https://sharmatravels.com", onlyIndia)?.needsProof).toBe(true);
    expect(classify("https://sharmatravels.in", notOnlyIndia)?.needsProof).toBe(false);
    expect(classify("https://myclass.vercel.app", onlyIndia)).toMatchObject({ kind: "free_hosted", needsProof: true });
  });

  it("doesn't take a country menu as proof", () => {
    expect(looksIndian("<select><option>India</option><option>Iran</option></select>")).toBe(false);
    expect(looksIndian("<p>Call us: +91 98765 43210</p>")).toBe(true);
    expect(looksIndian('<html lang="en-IN">')).toBe(true);
    expect(looksIndian("<p>यह एक हिंदी वेबसाइट है जो भारत में बनी है</p>")).toBe(true);
  });

  it("picks out scams aimed at India", () => {
    expect(indianScam("indiapostes.icu")?.kind).toBe("scam_list");
    expect(indianScam("http://sbi-kyc.example.com/login")?.url).toBe("http://sbi-kyc.example.com/login");
    expect(indianScam("paypal-login.example.com")).toBeNull();
  });

  it("limits each kind and each domain", () => {
    const site = (host: string): Candidate => classify(`https://${host}`, notOnlyIndia)!;
    const many = ["a", "b", "c", "d", "e"].map((s) => site(`${s}.college.ac.in`));
    expect(pick(many, QUOTAS, 0)).toHaveLength(3);
    expect(pick(["x.co.in", "y.co.in", "z.co.in"].map(site), { ...QUOTAS, general: 2 }, 0)).toHaveLength(2);
  });
});

describe("scanning", () => {
  const dns = (url: string) => new Response(JSON.stringify({ Status: 0, Answer: url.includes("type=A") && !url.includes("AAAA") ? [{ name: "x", type: 1, data: "93.184.216.34" }] : [] }));
  const web = (html: string, asked: string[] = []) => async (url: string) => {
    asked.push(url);
    return url.startsWith("https://dns.google/") ? dns(url) : new Response(html, { headers: { "content-type": "text/html" } });
  };
  const site = (host: string, needsProof = false): Candidate => ({ host, url: `https://${host}/`, kind: "general", source: "chrome-india", needsProof });

  it("scans a site without asking Google, the registry or certificate logs", async () => {
    const asked: string[] = [];
    const outcome = await scanSite(site("ramplumbing.co.in"), web("<title>Ram Plumbing</title>", asked), web("{}", asked));
    expect(outcome).toMatchObject({ row: { host: "ramplumbing.co.in", country: "in", verdict: "no_red_flags", http_status: 200 } });
    expect(asked.filter((u) => /rdap|crt\.sh|certspotter|webrisk|safebrowsing/.test(u))).toEqual([]);
  });

  it("asks for the domain's age when something looks off", async () => {
    const asked: string[] = [];
    const registry = async (url: string) => {
      asked.push(url);
      return new Response(JSON.stringify({ events: [{ eventAction: "registration", eventDate: new Date(Date.now() - 5 * 864e5).toISOString() }] }));
    };
    const outcome = await scanSite(site("hdfc-bank-kyc.in"), web("<title>HDFC Bank login</title><input type=password>"), registry);
    expect(asked[0]).toContain("hdfc-bank-kyc.in");
    expect(outcome).toMatchObject({ row: { verdict: "dangerous", signals: { "domain-age": "danger" } } });
  });

  it("leaves out sites that don't answer or don't look Indian", async () => {
    const down = async (url: string) => {
      if (url.startsWith("https://dns.google/")) return dns(url);
      throw new TypeError("fetch failed");
    };
    expect(await scanSite(site("gone.co.in"), down, down)).toEqual({ skipped: "no answer" });
    expect(await scanSite(site("somewhere.com", true), web("<title>Hello</title>"), down)).toEqual({ skipped: "not shown to be Indian" });
  });

  it("stops asking a registry that keeps refusing", async () => {
    let calls = 0;
    const registry = politeRegistry(async () => (calls++, new Response("", { status: 429 })), 0);
    for (let i = 0; i < 10; i++) await registry(`https://rdap.example/domain/${i}.in`).catch(() => undefined);
    expect(calls).toBe(5);
  });
});

describe("loading into the database", () => {
  const row = (host: string, verdict = "no_red_flags"): SiteScan => ({ host, country: "in", kind: "shop", source: "chrome-india", verdict, risk_score: 0, http_status: 200, signals: {}, scanner_version: "1", scanned_at: "2026-12-23T00:00:00Z" });

  it("counts each site once, even when loaded twice", async () => {
    const { store } = memoryStore();
    await importSites(store, [row("a.in"), row("b.in")]);
    expect(await importSites(store, [row("a.in")])).toBe(2);
  });

  it("adds nothing when the free database is nearly full", async () => {
    const { store, state } = memoryStore();
    store.databaseSize = async () => 450_000_000;
    await expect(importSites(store, [row("a.in")])).rejects.toThrow("500 MB");
    expect(state.siteScans.size).toBe(0);
  });

  it("reports how many were flagged", () => {
    expect(summary({ tried: 3, skipped: { "shop: no answer": 1 }, rows: [row("a.in"), row("b.in", "suspicious")] })).toContain("| shop | 2 | 2 | 1 (50.0%) |");
  });
});
