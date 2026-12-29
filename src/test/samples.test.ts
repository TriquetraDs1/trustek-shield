import { describe, expect, it } from "vitest";
import { exampleText, SAMPLES } from "@/lib/example";
import { isDemoMessage } from "../../supabase/functions/_shared/message/demo.ts";
import { runAutoCheck } from "../../supabase/functions/_shared/message/index.ts";
import { hindi } from "@/lib/report/hindi";
import { SCAM_TYPES } from "../../supabase/functions/_shared/message/scamtypes.ts";

const offline = async () => {
  throw new TypeError("offline");
};

describe("the texts people can try on the home page", () => {
  const texts = (["en", "hi"] as const).flatMap((lang) => [exampleText(lang), ...SAMPLES[lang].map((s) => s.text)]);

  it.each(texts)("is caught, and left out of the public counts: %s", async (text) => {
    expect(isDemoMessage(text)).toBe(true);
    const report = await runAutoCheck(text, {}, { fetch: offline as unknown as typeof fetch });
    expect(["dangerous", "suspicious"]).toContain(report.verdict);
  });
});

it("has Hindi for what happens next in the five scams on the home page", () => {
  expect(SCAM_TYPES.slice(0, 5).filter((s) => !s.next || !/[ऀ-ॿ]/.test(hindi(s.next)))).toEqual([]);
});
