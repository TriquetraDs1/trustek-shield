/**
 * Does comparing with known scam messages help Message check, and does it cause false alarms?
 *   npx tsx scripts/eval/examples-eval.ts [genuine.tsv ...]
 *
 * Half of the reported messages play the database and the other half are the test, so no test message is
 * ever compared with itself. The written examples are never used as test messages: nobody received them.
 * False alarms are counted on fixtures/messages/genuine.tsv plus any files named, against every example.
 */
import { readFileSync } from "node:fs";
import { runMessageCheck } from "../../supabase/functions/_shared/message/index.ts";
import { memoryStore, type ScamMessage } from "../../supabase/functions/_shared/store.ts";
import { allMessages, readMessages } from "../agent/examples.ts";

/** Put ordinary values back where the dataset has tags, as in a message someone would really paste. */
export const fillTags = (text: string) =>
  text
    .replace(/https?:\/\/\s*(?=<URL>)/g, "")
    // The dataset's tagger also hid "daily" before a salary, and pay such as "3000-10000", as if it were a phone number.
    .replace(/<DATE_TIME>(?= (salary|income|commission|wages|payment|earning))/gi, "daily")
    .replace(/<(PHONE_NUMBER|US_DRIVER_LICENSE|US_BANK_NUMBER)>(?= ?(rs|rupees|pesos?|taka|per day|a day)\b)/gi, "3000-10000")
    .replace(/((salary|earn|around|about|rs)\.?:? ?)<(PHONE_NUMBER|US_DRIVER_LICENSE|US_BANK_NUMBER)>(-<[A-Z_]+>|,000)?/gi, "$13000-10000")
    .replace(/<URL>/g, "https://bit.ly/3kXb2Zq")
    .replace(/<(PHONE_NUMBER|UK_NHS|US_BANK_NUMBER|US_DRIVER_LICENSE|US_SSN|US_PASSPORT)>/g, "9876501234")
    .replace(/<DATE_TIME>/g, "today")
    .replace(/<EMAIL_ADDRESS>/g, "claims@mail.example")
    .replace(/<[A-Z_]+>/g, "Ravi");

const offline = async () => {
  throw new TypeError("offline");
};

export async function warned(texts: string[], examples: ScamMessage[]) {
  const { store } = memoryStore();
  await store.replaceScamMessages(examples);
  const verdicts = await Promise.all(texts.map(async (text) => (await runMessageCheck(text, {}, { fetch: offline, store })).verdict));
  return verdicts.map((v) => v === "dangerous" || v === "suspicious");
}

/** The same split every time: a message's place in alphabetical order says nothing about its wording's neighbours, so hash it. */
export function halves(rows: ScamMessage[]) {
  const hash = (text: string) => [...text].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
  return { database: rows.filter((r) => hash(r.words) % 2 === 0), test: rows.filter((r) => hash(r.words) % 2 === 1) };
}

async function main() {
  const reported = readMessages("reported");
  const { database, test } = halves(reported);
  const texts = test.map((m) => fillTags(m.message));
  const rules = await warned(texts, []);
  const both = await warned(texts, database);
  const count = (flags: boolean[], keep = (_i: number) => true) => flags.filter((f, i) => f && keep(i)).length;
  const row = (name: string, of: number, a: number, b: number) => console.log(`${name.padEnd(18)} ${String(of).padStart(5)} messages   rules alone ${String(Math.round((100 * a) / of)).padStart(3)}%   with examples ${String(Math.round((100 * b) / of)).padStart(3)}%`);
  for (const kind of new Set(test.map((m) => m.kind))) {
    const keep = (i: number) => test[i].kind === kind;
    row(kind, test.filter((_, i) => keep(i)).length, count(rules, keep), count(both, keep));
  }
  row("ALL REPORTED", test.length, count(rules), count(both));

  const everything = allMessages();
  for (const file of [new URL("../../fixtures/messages/genuine.tsv", import.meta.url), ...process.argv.slice(2)]) {
    const genuine = readFileSync(file, "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split("\t").pop()!);
    const before = await warned(genuine, []);
    const after = await warned(genuine, everything);
    console.log(`Genuine (${String(file).split("/").pop()}): ${genuine.length} messages, false alarms ${count(before)} before, ${count(after)} with examples`);
    genuine.forEach((text, i) => after[i] && !before[i] && console.log(`  new: ${text}`));
  }
}

if (process.argv[1]?.endsWith("examples-eval.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
