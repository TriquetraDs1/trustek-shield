// @vitest-environment node
/**
 * Replays real pages saved by the nightly accuracy test (see fixtures/website/README.md).
 * Each saved phishing case must still be flagged, and each real site must not be.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runScan } from "../../supabase/functions/_shared/scan/index.ts";
import { replayFetch, type Fixture } from "../../supabase/functions/_shared/scan/recording.ts";

const DIR = join(__dirname, "../../fixtures/website");
const files = readdirSync(DIR).filter((f) => f.endsWith(".json"));

describe("recorded real-world cases", () => {
  it.skipIf(files.length > 0)("has no recorded cases yet", () => undefined);

  for (const file of files) {
    const fixture = JSON.parse(readFileSync(join(DIR, file), "utf8")) as Fixture;
    it(`${fixture.label}: ${fixture.input}`, async () => {
      const report = await runScan(fixture.input, { WEB_RISK_API_KEY: "replay", URLHAUS_AUTH_KEY: "replay" }, {
        fetch: replayFetch(fixture.responses),
        now: () => new Date(fixture.recordedAt),
      });
      const flagged = report.verdict === "dangerous" || report.verdict === "suspicious";
      expect(flagged, `${report.verdict}: ${report.signals.filter((s) => s.status === "danger" || s.status === "warning").map((s) => s.id).join(", ")}`)
        .toBe(fixture.label === "phishing");
    });
  }
});
