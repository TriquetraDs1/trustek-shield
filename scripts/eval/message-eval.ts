/**
 * How well does Message check catch common Indian scams, and how often does it warn about genuine messages?
 *   npx tsx scripts/eval/message-eval.ts [file ...] [--misses]
 *
 * Links are not opened here (every request fails), so this measures the wording checks alone.
 * fixtures/messages/README.md explains where the messages come from.
 */
import { readFileSync } from "node:fs";
import { runMessageCheck } from "../../supabase/functions/_shared/message/index.ts";

export interface MessageCase {
  type: string;
  lang: string;
  text: string;
}

export function readCases(file: string): MessageCase[] {
  return readFileSync(new URL(`../../fixtures/messages/${file}.tsv`, import.meta.url), "utf8")
    .split("\n")
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => {
      const [type, lang, text] = line.split("\t");
      return { type, lang, text };
    });
}

const offline = {
  fetch: async () => {
    throw new TypeError("offline");
  },
};

export async function evaluate(cases: MessageCase[]) {
  return Promise.all(
    cases.map(async (c) => {
      const report = await runMessageCheck(c.text, {}, offline);
      return { ...c, verdict: report.verdict, risk: report.riskScore, found: report.scamTypes, flagged: report.verdict === "dangerous" || report.verdict === "suspicious" };
    }),
  );
}

async function main() {
  const percent = (n: number, of: number) => `${n}/${of} (${of ? Math.round((100 * n) / of) : 0}%)`;
  // Any other file in fixtures/messages, such as newly collected messages the rules have never seen.
  const extra = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const results = await evaluate((extra.length ? extra : ["scams", "genuine"]).flatMap(readCases));
  const scams = results.filter((r) => r.type !== "genuine");
  const genuine = results.filter((r) => r.type === "genuine");
  const row = (name: string, rows: typeof results) =>
    console.log(`${name.padEnd(18)} warned ${percent(rows.filter((r) => r.flagged).length, rows.length).padEnd(14)} "very likely a scam" ${percent(rows.filter((r) => r.verdict === "dangerous").length, rows.length).padEnd(14)} right type ${percent(rows.filter((r) => r.found.includes(r.type)).length, rows.length)}`);
  for (const type of new Set(scams.map((r) => r.type))) row(type, scams.filter((r) => r.type === type));
  for (const lang of new Set(scams.map((r) => r.lang))) row(`(${lang})`, scams.filter((r) => r.lang === lang));
  row("ALL SCAMS", scams);
  console.log(`${"GENUINE".padEnd(18)} warned ${percent(genuine.filter((r) => r.flagged).length, genuine.length)}`);
  if (process.argv.includes("--misses")) {
    for (const r of results.filter((r) => r.flagged === (r.type === "genuine"))) console.log(`  ${r.type} [${r.lang}] -> ${r.verdict} ${r.risk} ${r.found.join(",")}: ${r.text}`);
  }
}

if (process.argv[1]?.endsWith("message-eval.ts")) await main();
