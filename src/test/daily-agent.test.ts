// @vitest-environment node
import { describe, expect, it } from "vitest";
import { choose, hostFromLine, type Candidate } from "../../scripts/agent/list-scams";
import { knownScamSignal } from "../../supabase/functions/_shared/scan/checks/known-scams.ts";
import { parseTarget } from "../../supabase/functions/_shared/scan/url.ts";
import { memoryStore } from "../../supabase/functions/_shared/store.ts";

describe("daily agent lists", () => {
  it("reads hosts from every list format", () => {
    expect(hostFromLine("0.0.0.0 bet-big.casino")).toBe("bet-big.casino");
    expect(hostFromLine("https://www.paypa1-login.com/secure?x=1")).toBe("paypa1-login.com");
    expect(hostFromLine("sbi-kyc-update.xyz")).toBe("sbi-kyc-update.xyz");
    expect(hostFromLine("# comment")).toBeNull();
    expect(hostFromLine("0.0.0.0 localhost")).toBeNull();
    expect(hostFromLine("")).toBeNull();
  });

  it("takes new addresses first and mixes the kinds", () => {
    const make = (n: number, category: Candidate["category"], isNew: boolean) =>
      Array.from({ length: n }, (_, i) => ({ host: `${category}${i}${isNew ? "n" : "o"}.example`, name: "x", source: "test", category, isNew }));
    const picked = choose([...make(100, "phishing", true), ...make(100, "betting", true), ...make(100, "phishing", false)], 150);
    expect(picked.every((c) => c.isNew)).toBe(true);
    expect(picked.filter((c) => c.category === "betting").length).toBeGreaterThan(40);
    expect(picked.filter((c) => c.category === "phishing").length).toBeGreaterThan(80);
  });
});

describe("betting listings", () => {
  it("say betting, not scam, and never match by similar name", async () => {
    const { store } = memoryStore();
    await store.listKnownScams([{ host: "royal-cricket-betting.com", name: "royal-cricket-betting", source: "Block List Project", category: "betting" }]);
    const exact = await knownScamSignal(store, parseTarget("royal-cricket-betting.com"));
    expect(exact[0].label).toBe("Listed as a betting or gambling site");
    expect(await knownScamSignal(store, parseTarget("royal-cricket-bettings.com"))).toEqual([]);
  });

  it("forgets addresses no list shows any more, and keeps the table under its limit", async () => {
    const { store } = memoryStore();
    await store.listKnownScams(Array.from({ length: 10 }, (_, i) => ({ host: `s${i}.example`, name: `s${i}`, source: "t", category: "phishing" as const })));
    expect(await store.pruneKnownScams(30, 4)).toBe(4);
  });
});
