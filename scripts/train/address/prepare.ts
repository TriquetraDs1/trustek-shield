/**
 * Turn downloaded address lists into training rows. See README.md in this folder.
 *
 *   npx tsx scripts/train/address/prepare.ts <data folder> <rows.tsv>
 *
 * The folder holds scam/*.txt, real/*.txt or .csv (the last column that looks like an address is
 * used) and, optionally, held/*.txt: addresses to keep out of training because you test on them.
 */
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { addressText } from "../../../supabase/functions/_shared/scan/address-model.ts";
import { parseTarget, type ParsedTarget } from "../../../supabase/functions/_shared/scan/url.ts";

const [folder, output] = process.argv.slice(2);
if (!folder || !output) throw new Error("Usage: prepare.ts <data folder> <rows.tsv>");

function hostOf(line: string): string {
  const cell = line.trim().split(",").find((c) => /[a-z0-9-]\.[a-z0-9-]/i.test(c)) ?? "";
  try {
    return new URL(/^https?:/i.test(cell) ? cell : `http://${cell}`).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function load(name: string): Set<string> {
  const dir = join(folder, name);
  const hosts = new Set<string>();
  if (!existsSync(dir)) return hosts;
  for (const file of readdirSync(dir)) {
    for (const line of readFileSync(join(dir, file), "utf8").split(/\r?\n/)) {
      const host = /^[!#]/.test(line) ? "" : hostOf(line);
      if (host) hosts.add(host);
    }
  }
  return hosts;
}

const scam = load("scam");
const real = load("real");
const held = load("held");
/** Addresses on one domain (or one free-hosting site) belong together, so near-copies can't leak into training. */
const groupOf = (target: ParsedTarget, host: string) => (target.platform ? host : target.registrableDomain ?? host);
const heldGroups = new Set<string>();
for (const host of held) {
  try {
    heldGroups.add(groupOf(parseTarget(host), host));
  } catch {
    // Not a usable address.
  }
}
const out = createWriteStream(output);
const counts: Record<string, number> = {};

function write(label: 0 | 1, host: string) {
  if (scam.has(host) && real.has(host)) return; // The lists disagree, so it teaches nothing.
  let target: ParsedTarget;
  try {
    target = parseTarget(host);
  } catch {
    return;
  }
  const text = addressText(target);
  if (target.isIp || !/^[\x21-\x7e]+$/.test(text)) return;
  // About 10% is kept for testing.
  const group = groupOf(target, host);
  const split = heldGroups.has(group) ? "held" : createHash("md5").update(group).digest()[0] < 26 ? "test" : "train";
  const key = `${label ? "scam" : "real"} ${split}`;
  counts[key] = (counts[key] ?? 0) + 1;
  out.write(`${label}\t${split}\t${target.platform ? 1 : 0}\t${target.publicSuffix}\t${text}\n`);
}

for (const host of scam) write(1, host);
for (const host of real) write(0, host);
out.end(() => console.log(counts));
