/** The scheduled jobs: what they do when a source fails, and that a failure is never shown as success. */
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { restStore } from "../../supabase/functions/_shared/store.ts";
import { realLinks } from "../../scripts/agent/collect.ts";
import { pullAll, type SyncAnswer } from "../../scripts/sync/fact-checks.ts";
import { nextStep } from "../../scripts/ops/appeals-alert.ts";
import { candidates, watch } from "../../scripts/watch/name-watch.ts";

const answer = (saved: number, left: number, failures: string[] = []): SyncAnswer => ({ saved, left, sites: 12, failures });

describe("pulling new fact-checks", () => {
  it("calls until nothing is left", async () => {
    const call = vi.fn().mockResolvedValueOnce(answer(5, 7)).mockResolvedValueOnce(answer(5, 2)).mockResolvedValueOnce(answer(2, 0));
    expect(await pullAll(call)).toEqual({ saved: 12, failures: [] });
  });

  it("tries a refused call again, but fails after three in a row", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const once = vi.fn().mockRejectedValueOnce(new Error("HTTP 546")).mockResolvedValueOnce(answer(3, 0));
    expect((await pullAll(once, 0)).saved).toBe(3);
    await expect(pullAll(() => Promise.reject(new Error("HTTP 546")), 0)).rejects.toThrow("546");
  });

  it("fails when many sites can't be read or nothing gets saved", async () => {
    await expect(pullAll(async () => answer(1, 0, ["a", "b", "c", "d"]))).rejects.toThrow("4 of 12");
    await expect(pullAll(async () => answer(0, 4))).rejects.toThrow("none could be saved");
    expect(await pullAll(async () => answer(1, 0, ["a: HTTP 500"]))).toEqual({ saved: 1, failures: ["a: HTTP 500"] });
  });

  it("asks the database which ones it already has", async () => {
    const asked: string[] = [];
    const store = restStore(async (url) => {
      asked.push(decodeURIComponent(String(url)));
      return new Response(JSON.stringify([{ url: "https://a.in/1" }]));
    }, "https://db.example", "key");
    const urls = Array.from({ length: 25 }, (_, i) => `https://a.in/${i}`);
    expect([...(await store.savedFactChecks(urls))]).toEqual(["https://a.in/1"]);
    expect(asked).toHaveLength(2);
    expect(asked[0]).toContain('"https://a.in/1"');
  });
});

describe("the daily agent's real sites", () => {
  it("scans each address as Chrome lists it and leaves gambling sites out", () => {
    const links = realLinks(["https://www.example.edu", "https://ariestogel46.com", "https://slot88.example.org"], 8);
    expect(links.map((l) => [l.url, l.host])).toEqual([["https://www.example.edu", "example.edu"]]);
  });
});

describe("lookalike watch", () => {
  const fast = { between: 0, afterRefusal: 0 };
  const names = candidates([{ name: "Flipkart", keyword: "flipkart", domains: ["flipkart.com"] }]);

  it("tries slips of the finger and scam words, on .in names", () => {
    expect([...names.keys()]).toEqual(expect.arrayContaining(["flipkrat.in", "flipkart-kyc.in", "f1ipkart.co.in", "refundflipkart.in"]));
    expect(names.size).toBeLessThan(400);
  });

  it("reports new registrations, and asks the registry about each name once", async () => {
    const dates: Record<string, string> = { "flipkrat.in": "2026-12-20T00:00:00Z", "flipkart-kyc.in": "2019-01-01T00:00:00Z" };
    const registered = vi.fn(async (domain: string) => dates[domain] ?? null);
    const lookups = { exists: async (domain: string) => domain in dates, registered };
    const seen: Record<string, string> = {};
    const now = new Date("2026-12-29T00:00:00Z");
    const first = await watch(names, lookups, seen, 30, 10, now, fast);
    expect(first.fresh).toEqual([{ domain: "flipkrat.in", reason: expect.stringContaining("Registered on 2026-12-20") }]);
    expect((await watch(names, lookups, seen, 30, 10, now, fast)).fresh).toEqual([]);
    expect(registered).toHaveBeenCalledTimes(2);
  });

  it("stops asking a registry that keeps refusing, leaves the rest for next time, and fails when DNS doesn't answer", async () => {
    const seen: Record<string, string> = {};
    const all = await watch(names, { exists: async () => true, registered: async () => { throw new Error("HTTP 429"); } }, seen, 30, 5, undefined, fast);
    expect(all).toMatchObject({ unanswered: 4, waiting: names.size - 4 });
    expect(seen).toEqual({});
    await expect(watch(names, { exists: () => Promise.reject(new Error("timeout")), registered: async () => null }, seen, 30, 5, undefined, fast)).rejects.toThrow("DNS");
  });
});

describe("appeals alert", () => {
  const now = new Date("2026-12-29T10:00:00Z");
  const two = { count: 2, oldest: "2026-12-27T09:00:00Z", newestId: 8 };

  it("opens an issue without saying who wrote", () => {
    const step = nextStep(two, null, "https://supabase.com/x", now)!;
    expect(step).toMatchObject({ do: "open", title: "Appeal form: 2 messages are waiting for a reply" });
    expect(step.body).toContain("2 days ago");
  });

  it("comments only when someone new wrote in, and closes when all are answered", () => {
    const issue = { number: 5, title: "Appeal form", body: nextStep(two, null, "x", now)!.body };
    expect(nextStep(two, issue, "x", now)).toBeNull();
    expect(nextStep({ ...two, count: 3, newestId: 9 }, issue, "x", now)).toMatchObject({ do: "comment", issue: 5 });
    expect(nextStep({ count: 0, oldest: null, newestId: null }, issue, "x", now)).toMatchObject({ do: "close", issue: 5 });
    expect(nextStep({ count: 0, oldest: null, newestId: null }, null, "x", now)).toBeNull();
  });
});

describe("failures show as failures", () => {
  const results = (jobs: unknown) => execFileSync("bash", ["scripts/ops/job-results.sh"], { env: { ...process.env, JOBS: JSON.stringify(jobs), GITHUB_STEP_SUMMARY: "/dev/null" }, encoding: "utf8", stdio: "pipe" });

  it("fails the run when one job failed, and names it", () => {
    expect(results([{ name: "Headlines", outcome: "success" }, { name: "Images", outcome: "skipped" }])).toContain("| Images | not run |");
    expect(() => results([{ name: "Headlines", outcome: "failure" }])).toThrow();
  });

  it("every workflow step allowed to fail is looked at by a later step", () => {
    // whole-check's download is only an extra: the measurement after it stops without the file.
    const folder = ".github/workflows";
    for (const file of readdirSync(folder).filter((f) => f !== "whole-check.yml")) {
      const text = readFileSync(`${folder}/${file}`, "utf8");
      for (const step of text.split(/\n {6}- /).filter((s) => /^ {8}continue-on-error: true/m.test(s))) {
        const id = step.match(/^ {8}id: (\S+)/m)?.[1];
        expect(id, `${file}: ${step.split("\n")[0]}`).toBeTruthy();
        expect(text, `${file}: ${id}`).toContain(`steps.${id}.outcome`);
      }
    }
  });
});
