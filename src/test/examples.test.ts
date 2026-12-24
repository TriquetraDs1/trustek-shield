// @vitest-environment node
import { describe, expect, it } from "vitest";
import { allMessages, readLinks, readMessages } from "../../scripts/agent/examples.ts";
import { fillTags, halves, warned } from "../../scripts/eval/examples-eval.ts";
import { readCases } from "../../scripts/eval/message-eval.ts";
import { exampleSignal, exampleWords } from "../../supabase/functions/_shared/message/examples.ts";
import { runMessageCheck } from "../../supabase/functions/_shared/message/index.ts";
import { memoryStore, type Store } from "../../supabase/functions/_shared/store.ts";

const offline = async () => {
  throw new TypeError("offline");
};
const reported = {
  kind: "reward-points",
  lang: "en",
  origin: "reported" as const,
  message: "Dear customer your credit card reward points worth INR 9870 expired by <DATE_TIME>. Kindly redeem your points in cash by click here <URL>",
};
const storeWith = async (...rows: Array<Omit<typeof reported, "origin"> & { origin: "reported" | "written" }>) => {
  const { store } = memoryStore();
  await store.replaceScamMessages(rows.map((r) => ({ ...r, words: exampleWords(r.message) })));
  return store;
};

describe("scam message examples", () => {
  it("keeps only the words", () => {
    expect(exampleWords("Dear SBI user, A/C blocked! Call 98765 43210 or https://bit.ly/x1 <URL>")).toBe("dear sbi user a c blocked call or");
    expect(exampleWords("आपका खाता 24 घंटे में बंद होगा")).toBe("आपका खाता घंटे में बंद होगा");
  });

  it("recognises a reported scam with another bank, amount and link", async () => {
    const text = "Dear customer your ICICI credit card reward points worth INR 4210 expired by tonight. Kindly redeem your points in cash by click here";
    const report = await runMessageCheck(text, {}, { fetch: offline, store: await storeWith(reported) });
    expect(report.verdict).toBe("dangerous");
    expect(report.signals.find((s) => s.id === "scam-example")?.summary).toMatch(/reported \(fake reward points\)/);
    expect(report.scamTypes).toContain("prize-refund");
  });

  it("is only a warning when we wrote the example ourselves", async () => {
    const found = await exampleSignal(reported.message, await storeWith({ ...reported, origin: "written" }));
    expect(found?.signal.status).toBe("warning");
    expect(found?.signal.summary).toMatch(/our examples/);
  });

  it("ignores very short messages, and carries on when the database fails", async () => {
    expect(await exampleSignal("redeem your points", await storeWith(reported))).toBeNull();
    const broken = { matchScamMessage: async () => Promise.reject(new Error("down")) } as unknown as Store;
    expect(await exampleSignal(reported.message, broken)).toBeNull();
  });

  it("removes examples that are no longer in the files", async () => {
    const store = await storeWith(reported);
    await store.replaceScamMessages([]);
    expect(await store.matchScamMessage(exampleWords(reported.message), 0.5)).toEqual([]);
  });
});

describe("job and loan scams", () => {
  const typesOf = async (text: string) => (await runMessageCheck(text, {}, { fetch: offline, store: memoryStore().store })).scamTypes;

  it("spots the ways a fake job takes money", async () => {
    for (const text of [
      "Now you can receive 3 tasks. 1. Recharge 200 to earn 100, withdraw 300",
      "Your balance is frozen because of a wrong order. Pay Rs 3,000 to unlock the withdrawal",
      "Customer payments come to your account and you transfer them to us, keeping 5% commission. Part time",
      "Bina interview seedhi bharti, sirf Rs 80,000 dena hai",
      "Amazon urgently recruits Part/Full-time, you can earn 3000-10000 Rs every day, add vvhatsapp",
    ]) expect(await typesOf(text), text).toContain("job-task");
  });

  it("spots loan fees, threats and fake schemes", async () => {
    for (const text of [
      "Your loan of Rs 2 lakh is passed. NOC charge Rs 750 is pending from your side",
      "Loan ka paisa bharo warna photo edit karke rishtedaron ko bhej denge, viral kar denge",
      "PM Mudra loan yojana: Rs 5 lakh approved. WhatsApp Aadhaar to 9876543210",
      "आपका लोन पास हो गया है। बीमा शुल्क ₹1,100 जमा करना जरूरी है।",
    ]) expect(await typesOf(text), text).toContain("loan");
  });

  it("doesn't mistake a lender saying there is no fee for one asking for it", async () => {
    expect(await typesOf("Kotak Bank: a pre-approved personal loan is available with zero processing fee. Visit your branch.")).toEqual([]);
    expect(await typesOf("Walk-in Drive at TCS, Pune. Carry a photo ID and resume. No registration fee.")).toEqual([]);
  });
});

describe("data files", () => {
  it("hold no phone numbers, live links or email addresses", () => {
    for (const { message } of allMessages()) {
      expect(message).not.toMatch(/\d{8,}|https?:\/\/\w|\S+@\S+\.\w/);
    }
  });

  it("load, with no brand's own site among the addresses", () => {
    expect(readMessages("reported").length).toBeGreaterThan(1900);
    expect(readLinks(new Date("2026-12-24")).length).toBeGreaterThan(500);
    // Names of closed scam sites get resold, so old checks stop counting.
    expect(readLinks(new Date("2027-12-24"))).toEqual([]);
  });

  it("catch more unseen reported scams than the rules alone, with no new false alarms", async () => {
    const { database, test } = halves(readMessages("reported"));
    const sample = test.filter((_, i) => i % 4 === 0).map((m) => fillTags(m.message));
    const count = (flags: boolean[]) => flags.filter(Boolean).length;
    expect(count(await warned(sample, database))).toBeGreaterThan(count(await warned(sample, [])) + sample.length * 0.05);
    const genuine = readCases("genuine").map((c) => c.text);
    expect(count(await warned(genuine, allMessages()))).toBe(count(await warned(genuine, [])));
  }, 30_000);
});
