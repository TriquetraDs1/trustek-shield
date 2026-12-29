import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScanReportView } from "@/components/scan/ScanReportView";
import { LanguageProvider } from "@/lib/i18n";
import { hindi } from "@/lib/report/hindi";
import { clearActivity, loadActivity, loadReport, openableReports, saveActivity, type ScanReport } from "@/lib/scan/client";
import { SCAM_TYPES } from "../../supabase/functions/_shared/message/scamtypes.ts";

const SHARED = "supabase/functions/_shared";

/** Sentences in the checks that no visitor sees in a report: headlines the site rewrites, and instructions to models. */
const NOT_SHOWN = [
  /^(This is an address that 7|This site is very likely a scam or|If you already entered|Don't open it, log in|This site shows several|Don't enter passwords, OTPs or card details here|We didn't find signs of a scam\.|The page itself couldn't be read, so)/,
  /^(We couldn't read this page|The site didn't open for our server|We couldn't finish enough|Outside services didn't|Treat the link with care and)/,
  /^(Very likely a scam\. Don't reply|Suspicious\. This has|No red flags found\. This is|We couldn't check everything in this,|This is very likely a scam\.|This has warning signs|A link in it couldn't|No scam wording|New scams can slip|This is a job scam that)/,
  // Names of sources, which stay as they are, and Google's own words, which we may not change.
  /^(Public scam lists|The website itself|About unwanted|About harmful|Advisory provided|Sandboxed browser)/,
  // Written with an optional piece that this test can't fill in; checked below instead.
  /^This address is on a public list of|^If someone is rushing you, stop and call the company on a number you already know\. Never|^(A personal Indian mobile|An Indian landline) number$/,
  /^(GDELT|Answer with|Use only|Customer reviews|That image fingerprint|\(sorry, |A 1600 number, the series banks and government offices call from$|A 140 number, the series for telemarketing calls$|A number from outside India$)/,
];

/** Every sentence written in the source of the checks, with 7 wherever the code fills something in. */
function sentencesIn(file: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    let text: string | null = null;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) text = node.text;
    else if (ts.isTemplateExpression(node)) {
      text = node.head.text + node.templateSpans.map(({ expression, literal }) => {
        if (!ts.isConditionalExpression(expression)) return `7${literal.text}`;
        const branch = [expression.whenTrue, expression.whenFalse].find((b) => ts.isStringLiteral(b) && b.text !== "");
        return (branch ? (branch as ts.StringLiteral).text : "") + literal.text;
      }).join("");
    }
    if (text && /^[A-Z"(][^{}<>]*\s\S+\s\S+/.test(text) && /[.a-z)]$/.test(text) && !ts.isImportDeclaration(node.parent)) found.push(text);
    else if (text && ts.isPropertyAssignment(node.parent) && node.parent.name.getText() === "label" && /^[A-Z][a-z]+ [a-z]/.test(text)) found.push(text);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true));
  return found;
}

const inEnglish = (text: string) => /\b[a-z]{2,} [a-z]{2,}\b/.test(text.replace(/"[^"]*"/g, "").replace(/\b(login|verify|company master data|deliver\w*)\b/g, "")) && !/[ऀ-ॿ]/.test(text.split(/(?<=[।.!?])\s+/).find((part) => /^[^ऀ-ॿ]*[a-z]{2,} [a-z]{2,} [a-z][^ऀ-ॿ]*$/.test(part)) ?? "अ");

describe("reports in Hindi", () => {
  it("has Hindi for every sentence the checks can write", () => {
    const files = ["scan", "scan/checks", "news", "reviews", "message"]
      .flatMap((dir) => fs.readdirSync(path.join(SHARED, dir)).filter((f) => f.endsWith(".ts") && !/regional|demo|people/.test(f)).map((f) => path.join(SHARED, dir, f)))
      .filter((file) => !file.endsWith("message/scamtypes.ts"));
    const missing = files.flatMap((file) => sentencesIn(file).filter((s) => !NOT_SHOWN.some((n) => n.test(s)) && inEnglish(hindi(s))));
    expect([...new Set(missing)]).toEqual([]);
    const labels = files.flatMap((file) => [...fs.readFileSync(file, "utf8").matchAll(/\blabel: "((?:[^"\\]|\\.)+)"/g)].map((m) => JSON.parse(`"${m[1]}"`) as string)).filter((label) => !/^About |^phishing$/.test(label)); // Google's own words stay as they are.
    expect(labels.length).toBeGreaterThan(80);
    expect([...new Set(labels)].filter((label) => !/[ऀ-ॿ]/.test(hindi(label)))).toEqual([]);
  });

  it("has Hindi for every reason a message can match, and every kind of scam", () => {
    const rules = fs.readFileSync(`${SHARED}/message/rules.ts`, "utf8");
    const reasons = [...rules.matchAll(/"((?:[a-z]+ (?:[^"\\]|\\.){10,}))"/g)].map((m) => JSON.parse(`"${m[1]}"`) as string).filter((r) => /^(\w+s) /.test(r));
    expect(reasons.length).toBeGreaterThan(60);
    expect([...new Set(reasons)].filter((r) => inEnglish(hindi(`It ${r}.`)))).toEqual([]);
    expect(SCAM_TYPES.flatMap((t) => [t.label, t.advice]).filter((text) => !/[ऀ-ॿ]/.test(hindi(text)))).toEqual([]);
  });

  it("puts names, numbers and lists in their places", () => {
    expect(hindi("Registered on 21 Dec 2026.")).toBe("21 दिसंबर 2026 को रजिस्टर हुआ।");
    expect(hindi("Its page is titled \"Win a prize of Rs 5000. Call now\".")).toBe("उसके पेज का शीर्षक है \"Win a prize of Rs 5000. Call now\"।");
    expect(hindi("Asks for a password, card details and an OTP or PIN.")).toBe("पासवर्ड, कार्ड की जानकारी और OTP या PIN माँगता है।");
    expect(hindi("This address is on a public list of scam sites (OpenPhish).")).toBe("यह पता धोखे वाली साइटों की सार्वजनिक सूची में है (OpenPhish)।");
    expect(hindi("If someone is rushing you, stop and call the company on a number you already know. Never share an OTP or PIN, whoever asks.")).not.toMatch(/rushing|Never/);
    expect(hindi("Of the 10 checks that gave an answer, 1 found a serious problem, 4 raised warnings and 5 raised no concern.")).toBe("जिन 10 जाँचों से जवाब मिला, उनमें से 1 में गंभीर समस्या मिली, 4 में चेतावनी मिली और 5 में चिंता की कोई बात नहीं मिली।");
    expect(hindi("It asks for money and tells you to keep it quiet.")).toBe("यह पैसे माँगता है और किसी को न बताने को कहता है।");
  });

  it("leaves other people's words alone", () => {
    for (const text of ["Man held for cheating Uppal software professional of Rs 64 lakh", "Chief of staff", "Call Immediately. Power will be cut from officer", "indiapost.gov.in", ""]) {
      expect(hindi(text)).toBe(text);
    }
  });

  describe("on the page", () => {
    beforeEach(() => localStorage.setItem("trustek_lang", "hi"));
    afterEach(() => localStorage.clear());

    it("shows a website report in Hindi", async () => {
      const report: ScanReport = {
        version: "1.7.1", url: "http://sbi-kyc.top/", finalUrl: "http://sbi-kyc.top/", hostname: "sbi-kyc.top", registrableDomain: "sbi-kyc.top",
        verdict: "dangerous", riskScore: 96, headline: "Very likely a scam. Don't enter any details.", checkedAt: "2026-12-29T08:00:00Z", durationMs: 2100,
        signals: [{ id: "credential-form", category: "content", label: "Asks for sensitive details", status: "danger", weight: 80, summary: "The page asks for a password. Only enter it if you opened this site yourself, not from a message." }],
      } as unknown as ScanReport;
      render(<LanguageProvider><MemoryRouter><ScanReportView report={report} /></MemoryRouter></LanguageProvider>);
      expect(await screen.findByText("संभवतः ख़तरनाक")).toBeInTheDocument();
      expect(screen.getByText("क्या करें")).toBeInTheDocument();
      expect(screen.getAllByText(/पेज पासवर्ड माँगता है/).length).toBeGreaterThan(0);
      expect(screen.queryByText(/What to do|The page asks for/)).toBeNull();
    });
  });
});

describe("recent checks", () => {
  afterEach(() => localStorage.clear());
  const report = (url: string) => ({ url, verdict: "suspicious", signals: [], padding: "x".repeat(100) }) as unknown as ScanReport;
  const entry = (subject: string) => ({ tool: "website" as const, subject, verdict: "suspicious", verdictLabel: "Suspicious", checkedAt: "2026-12-29T08:00:00Z" });

  it("keeps the full report of the last 20, and clears them with the list", () => {
    for (let i = 0; i < 25; i++) saveActivity(entry(`https://site${i}.in/`), report(`https://site${i}.in/`));
    const list = loadActivity();
    expect(list).toHaveLength(25);
    expect(openableReports().size).toBe(20);
    expect((loadReport(list[0].id!)?.report as ScanReport).url).toBe("https://site24.in/");
    expect(loadReport(list[24].id!)).toBeNull();
    clearActivity();
    expect(openableReports().size).toBe(0);
  });

  it("lets the oldest reports go when the browser's storage is full", () => {
    const real = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === "trustek_reports" && value.length > 1500) throw new DOMException("full", "QuotaExceededError");
      real.call(this, key, value);
    });
    for (let i = 0; i < 12; i++) saveActivity(entry(`https://site${i}.in/`), report(`https://site${i}.in/`));
    spy.mockRestore();
    expect(loadActivity()).toHaveLength(12);
    expect(openableReports().has(loadActivity()[0].id!)).toBe(true);
    expect(openableReports().size).toBeLessThan(12);
  });
});
