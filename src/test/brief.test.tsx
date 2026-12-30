import { readFileSync } from "node:fs";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { MessageReportView } from "@/components/scan/MessageCheck";
import { ScanReportView } from "@/components/scan/ScanReportView";
import { fullLabel, VERDICT_STYLES } from "@/lib/report/verdict";
import { briefText, messageBrief, newsBrief, reviewBrief, websiteBrief } from "@/lib/report/brief";
import type { NewsReport, ScanReport } from "@/lib/scan/client";
import { runIdentifierCheck, runMessageCheck } from "../../supabase/functions/_shared/message/index.ts";
import { runReviewCheck } from "../../supabase/functions/_shared/reviews/index.ts";
import type { Signal } from "../../supabase/functions/_shared/scan/types.ts";

const offline = async () => {
  throw new TypeError("offline");
};
const signal = (id: string, status: Signal["status"], extra: Partial<Signal> = {}): Signal => ({ id, status, category: "domain", label: id, summary: `${id} summary.`, ...extra });

const scan = (over: Partial<ScanReport>): ScanReport => ({
  input: "x", url: "https://paypa1-login.xyz/", hostname: "paypa1-login.xyz", registrableDomain: "paypa1-login.xyz", finalUrl: null,
  verdict: "dangerous", riskScore: 97, headline: "", signals: [], checkedAt: "2026-12-23T10:00:00Z", durationMs: 900, version: "test", ...over,
});
const news = (over: Partial<NewsReport>): NewsReport => ({
  input: { url: null, text: "x" }, url: null, outlet: { domain: null, name: null, established: false, factChecker: false, satire: false },
  title: "A claim", author: null, published: null, claims: ["A claim"], verdict: "cant_tell", headline: "Not enough evidence either way.",
  factChecks: [], coverage: null, signals: [], checkedAt: "2026-12-23T10:00:00Z", durationMs: 1, version: "test", ...over,
});

describe("website report", () => {
  const signals = [
    signal("domain-age", "warning", { weight: 30 }),
    signal("lookalike", "danger", { weight: 60 }),
    signal("offsite-form", "danger", { weight: 70 }),
    signal("https", "ok"),
    signal("google-threats", "error", { label: "Google threat lists" }),
  ];

  it("doesn't sound reassuring when the page never opened", () => {
    const brief = websiteBrief(scan({ verdict: "no_red_flags", signals: [signal("page", "error", { label: "Opening the page" })] }));
    expect(brief.answer).toMatch(/couldn't open the page/);
    expect(brief.answer).not.toMatch(/didn't find signs/);
  });

  it("puts the most serious finding first and counts only checks that answered", () => {
    const brief = websiteBrief(scan({ signals }));
    expect(brief.findings.map((f) => f.label)).toEqual(["offsite-form", "lookalike", "domain-age"]);
    expect(brief.summary).toBe("Of the 4 checks that gave an answer, 2 found serious problems, 1 raised a warning and 1 raised no concern.");
    expect(brief.notChecked).toEqual(["Google threat lists"]);
  });

  it("doesn't list good signs under a dangerous verdict, but does otherwise", () => {
    expect(websiteBrief(scan({ signals })).inFavour).toEqual([]);
    expect(websiteBrief(scan({ signals, verdict: "suspicious" })).inFavour.map((f) => f.label)).toEqual(["https"]);
  });

  it("says where the link really leads only when it's another site", () => {
    expect(websiteBrief(scan({ finalUrl: "https://collector.example.net/a" })).summary).toMatch(/ends up at collector\.example\.net/);
    expect(websiteBrief(scan({ finalUrl: "https://www.paypa1-login.xyz/" })).summary).not.toMatch(/ends up/);
  });

  it("gives the reason when only the model raised the verdict", () => {
    const brief = websiteBrief(scan({ verdict: "suspicious", signals: [signal("https", "ok")], model: { phishingProbability: 0.91, version: "m", usedForVerdict: true } }));
    expect(brief.findings[0].text).toMatch(/91%/);
  });

  it("shows the short report first and folds the evidence and the later parts away", () => {
    render(<MemoryRouter><ScanReportView report={scan({ signals: [...signals, signal("page", "ok", { category: "content" })] })} shared /></MemoryRouter>);
    const article = screen.getByRole("article", { name: "paypa1-login.xyz" });
    expect(within(article).getByText("Likely dangerous")).toBeInTheDocument();
    expect(within(article).getByRole("heading", { name: "What to do" })).toBeInTheDocument();
    expect(within(article).getByRole("heading", { name: "What to do" }).closest("details")).toBeNull();
    expect(within(article).getByText("How the score was worked out").closest("details")).not.toHaveAttribute("open");
    expect(screen.getByText("Domain and registration").closest("details")).not.toHaveAttribute("open");
    expect(screen.getByText("What's on the page").closest("details")).not.toHaveAttribute("open");
  });

  it("credits Google and never states its warning as certain", () => {
    const advisory = { text: "Advisory provided by Google", url: "https://developers.google.com/safe-browsing/v4/advisory", learnMore: [] };
    const brief = websiteBrief(scan({ signals: [signal("google-threats", "danger", { category: "reputation", weight: 100, advisory })] }));
    expect(brief.answer).toMatch(/suspected/);
    expect(brief.findings[0].advisory).toEqual(advisory);
    expect(briefText(brief, "Likely dangerous")).toContain(`(${advisory.text}: ${advisory.url})`);
  });

  it("copies as text without live links to the scam", () => {
    const text = briefText(websiteBrief(scan({ signals: [signal("offsite-form", "danger", { summary: "Sends to https://collector.example.net/p.php." })] })), "Dangerous");
    expect(text).toMatch(/Result: Dangerous/);
    expect(text).toContain("paypa1-login[.]xyz");
    expect(text).not.toMatch(/https:|example\.net/);
  });
});

describe("a result with no red flags", () => {
  const clean = scan({ verdict: "no_red_flags", riskScore: 0, signals: [signal("https", "ok"), signal("google-threats", "error", { label: "Google threat lists" })] });

  it("says it isn't a guarantee, and shows no score that could read as zero risk", () => {
    render(<MemoryRouter><ScanReportView report={clean} shared /></MemoryRouter>);
    expect(screen.getByText("This is not a guarantee that it's safe.")).toBeInTheDocument();
    expect(screen.queryByText(/out of 100/)).toBeNull();
  });

  it("keeps the caveat when the label is copied or shared, and says when Google's list was missing", () => {
    const text = briefText(websiteBrief(clean), fullLabel(VERDICT_STYLES.no_red_flags));
    expect(text).toContain("Result: No red flags found (not a guarantee)");
    expect(text).toMatch(/weaker than usual/);
  });

  it("doesn't treat an unreported number as a good sign", async () => {
    const report = await runIdentifierCheck("9876543210", { fetch: offline });
    if (report.verdict === "no_red_flags") expect(messageBrief(report).answer).toMatch(/tells you very little/);
    else throw new Error(`expected a clean number, got ${report.verdict}`);
  });
});

describe("message report", () => {
  it("names the scam and gives its advice once, under what to do", async () => {
    const report = await runMessageCheck("Dear customer, your SBI account will be blocked today. Update your KYC now by calling 9876543210 and share the OTP.", {}, { fetch: offline });
    const brief = messageBrief(report);
    const type = report.signals.find((s) => s.id.startsWith("type-"))!;
    expect(brief.summary).toContain(type.label);
    const advice = type.summary.replace("This matches a common scam in India. ", "");
    expect(brief.actions[0]).toBe(advice);
    expect(brief.findings.some((f) => f.text.includes(advice))).toBe(false);
    render(<MemoryRouter><MessageReportView report={report} shared /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "What to do" })).toBeInTheDocument();
  });

  it("stays calm about an ordinary message", async () => {
    const brief = messageBrief(await runMessageCheck("Are we still meeting for lunch tomorrow at 1?", {}, { fetch: offline }));
    expect(brief.answer).toMatch(/didn't find signs/);
    expect(brief.summary).toBe("It has no scam wording, risky links or reported numbers.");
    expect(brief.findings).toEqual([]);
  });
});

describe("review report", () => {
  const check = (file: string) => runReviewCheck({ text: readFileSync(`fixtures/reviews/${file}`, "utf8") }, {}, { fetch: offline });

  it("tells how the rating changes without the suspicious reviews", async () => {
    const report = await check("amazon-coordinated.txt");
    const brief = reviewBrief(report);
    expect(brief.summary).toContain(`We read ${report.counts.reviews} reviews from Amazon, and ${report.counts.flagged} look unreliable.`);
    expect(brief.summary).toContain(`${report.rating.adjusted}`);
    expect(brief.findings.length).toBeGreaterThan(0);
  });

  it("treats a job offer as a scam, not as reviews", async () => {
    const brief = reviewBrief(await check("job-scam.txt"));
    expect(brief.summary).not.toMatch(/We read/);
    expect(brief.actions.join(" ")).toMatch(/1930/);
  });
});

describe("news report", () => {
  it("doesn't claim there are no fact-checks when the search didn't run", () => {
    const brief = newsBrief(news({ signals: [signal("fact-checks", "skipped", { label: "Published fact-checks" })] }));
    expect(brief.summary).not.toMatch(/no published fact-check/);
    expect(brief.notChecked).toEqual(["Published fact-checks"]);
  });

  it("counts only fact-checks of the same claim", () => {
    const fact = { claim: "c", claimant: null, publisher: "PIB Fact Check", url: "https://pib.gov.in/1", ratingText: "Fake", rating: "false", reviewDate: null, relevance: 0.9 } as NewsReport["factChecks"][number];
    const brief = newsBrief(news({ verdict: "rated_false", factChecks: [fact, { ...fact, publisher: "Other", relevance: 0.2 }], signals: [signal("fact-checks", "danger")] }));
    expect(brief.summary).toBe("We found 1 published fact-check of this claim, from PIB Fact Check.");
  });

  it("points to a similar fact-check without calling it a match", () => {
    const fact = { claim: "c", claimant: null, publisher: "Alt News", url: "https://altnews.in/1", ratingText: "False", rating: "false", reviewDate: null, relevance: 0.2, close: true } as NewsReport["factChecks"][number];
    const brief = newsBrief(news({ verdict: "cant_tell", factChecks: [fact], signals: [signal("fact-checks", "info")] }));
    expect(brief.summary).toContain('Alt News looked into a similar one and rated it "False"');
    expect(brief.actions[0]).toContain("Alt News fact-check");
    expect(brief.actions).toContain("Don't share it as fact.");
  });
});
