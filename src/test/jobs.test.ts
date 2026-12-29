/** The scheduled jobs: what they do when a source fails, and that a failure is never shown as success. */
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { restStore } from "../../supabase/functions/_shared/store.ts";
import { realLinks } from "../../scripts/agent/collect.ts";
import { pullAll, type SyncAnswer } from "../../scripts/sync/fact-checks.ts";
import { startingAt, watch } from "../../scripts/watch/ct-watch.ts";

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

describe("certificate-log watch", () => {
  const since = new Date("2026-12-27T00:00:00Z");
  const entry = (name: string) => [{ name_value: name, entry_timestamp: "2026-12-28T01:00:00", issuer_name: "O=Let's Encrypt" }];

  it("saves after each search, so a run cut short keeps what it found", async () => {
    const saved: string[] = [];
    let turns = 0;
    const result = await watch(["paypal", "netflix", "amazon"], since, async (word) => entry(`${word}-login-verify.xyz`), async (domain) => void saved.push(domain), () => turns++ < 2);
    expect(saved).toEqual(["paypal-login-verify.xyz", "netflix-login-verify.xyz"]);
    expect(result).toMatchObject({ searched: 2, answered: 2 });
  });

  it("counts searches that got no answer", async () => {
    const result = await watch(["paypal", "netflix"], since, async (word) => (word === "paypal" ? null : []), async () => undefined, () => true);
    expect(result).toMatchObject({ searched: 2, answered: 1 });
  });

  it("starts further along each run and still covers every word", () => {
    expect(startingAt(["a", "b", "c", "d", "e"], 1, 2)).toEqual(["c", "d", "e", "a", "b"]);
    expect(startingAt(["a", "b", "c"], 7, 2)).toHaveLength(3);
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
