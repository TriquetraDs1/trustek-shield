import { describe, expect, it } from "vitest";
import { exampleText, SAMPLES } from "@/lib/example";
import { isDemoMessage } from "../../supabase/functions/_shared/message/demo.ts";
import { runAutoCheck } from "../../supabase/functions/_shared/message/index.ts";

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
