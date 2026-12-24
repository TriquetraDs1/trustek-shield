// @vitest-environment node
import { describe, expect, it } from "vitest";
import { crossValidate, pagesReport, wordFeatures, writtenReport } from "../../scripts/eval/review-labels-eval.ts";
import { fromPages, fromWritten, readExport, type JudgedPage, type WrittenPair } from "../../scripts/label/from-page.ts";

const pair = (id: string, writer: string, real: string, fake: string): { id: string; data: WrittenPair } => ({
  id,
  data: { writer, at: "2026-12-23T00:00:00Z", real: { product: "kettle", stars: 4, text: real }, fake: { product: "lamp", stars: 5, text: fake } },
});

describe("labels from the labelling page", () => {
  it("turns a pair into one genuine and one fake review, in separate batches", () => {
    const out = fromWritten([pair("a", " Me ", "true text", "made-up text")]);
    expect(out.map((r) => [r.label, r.text, r.writer])).toEqual([["genuine", "true text", "me"], ["fake", "made-up text", "me"]]);
    expect(out[0].product).not.toBe(out[1].product);
  });

  it("rejects a broken export line", () => {
    expect(() => readExport('{"id":"a"}')).toThrow("line 1");
    expect(readExport('\n{"id":"a","data":{}}\n')).toHaveLength(1);
  });

  it("never scores unsure or unanswered reviews", () => {
    const review = (label: "fake" | "genuine" | "unsure" | null) => ({ text: "fine", label, why: null });
    const data: JudgedPage = { product: "p", platform: null, at: "", reviews: [review("unsure"), review("fake"), review(null), review("genuine")] };
    expect(fromPages([{ id: "p", data }])[0].judged).toEqual([{ index: 1, fake: true }, { index: 3, fake: false }]);
  });

  it("checks a judged review against its whole page, so copies count", async () => {
    const copy = "Superb sound and battery, the best earbuds I have ever bought in my life";
    const reviews = [copy, copy, "Left side stopped after two weeks and the seller refused a refund"].map((text, i) => ({ text, stars: i < 2 ? 5 : 1, label: i === 1 ? null : i ? ("genuine" as const) : ("fake" as const), why: null }));
    const text = (await pagesReport(fromPages([{ id: "p", data: { product: "p", platform: null, at: "", reviews } }]))).join("\n");
    expect(text).toContain("flagged 1 of 1 reviews marked fake, and 0 of 1 marked genuine");
  });

  it("learns wording that carries over to unseen pairs, and scores near chance when there is none", () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({ x: wordFeatures(`item ${i} ${i % 2 ? "truly life changing" : "lid is loose"}`), y: (i % 2) as 0 | 1, group: String(i >> 1) }));
    expect(crossValidate(rows)).toBe(1);
    expect(crossValidate(rows.map((r) => ({ ...r, x: new Map([["length", 0.1]]) })))).toBe(0.5);
  });

  it("reports without quoting any review", async () => {
    const pairs = Array.from({ length: 6 }, (_, i) => pair(String(i), `w${i}`, `secret true words number ${i} about my kettle`, `secret invented words number ${i} about a lamp`));
    const text = (await writtenReport(fromWritten(pairs))).join("\n");
    expect(text).toContain("12 from 6 people");
    expect(text).toContain("people it never saw");
    expect(text).not.toContain("secret");
  });
});
