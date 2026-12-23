/**
 * Decide whether a retrained address model replaces the current one.
 *
 *   npx tsx scripts/agent/compare-address.ts <new weights.ts> <scam hosts.txt> <real hosts.txt>
 *
 * Both lists must be kept out of training. The new model wins only if it recognises more scams
 * without flagging more real sites. Exits 0 when it wins and 1 when it doesn't.
 */
import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { addressSignal, type AddressModel } from "../../supabase/functions/_shared/scan/address-model.ts";
import { ADDRESS_MODEL } from "../../supabase/functions/_shared/scan/address-weights.ts";
import { parseTarget } from "../../supabase/functions/_shared/scan/url.ts";

const [weights, scamFile, realFile] = process.argv.slice(2);
const hosts = (file: string) => readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean);
const strong = (model: AddressModel, list: string[]) =>
  list.filter((host) => {
    try {
      return addressSignal(parseTarget(host), model)?.weight === 35;
    } catch {
      return false;
    }
  }).length;

const { ADDRESS_MODEL: candidate } = (await import(pathToFileURL(resolve(weights)).href)) as { ADDRESS_MODEL: AddressModel };
const [scams, real] = [hosts(scamFile), hosts(realFile)];
const now = { caught: strong(ADDRESS_MODEL, scams), wrong: strong(ADDRESS_MODEL, real) };
const next = { caught: strong(candidate, scams), wrong: strong(candidate, real) };
const wins = scams.length >= 100 && real.length >= 1000 && next.caught > now.caught && next.wrong <= now.wrong;
const md = `## Address model\n\n**${wins ? "New model is better" : "Keeping the current model"}.**\n\n| On links kept out of training | Current | New |\n| --- | --- | --- |\n| Scams recognised by name, of ${scams.length} | ${now.caught} | ${next.caught} |\n| Real sites flagged, of ${real.length} | ${now.wrong} | ${next.wrong} |\n`;
console.log(md);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
process.exit(wins ? 0 : 1);
