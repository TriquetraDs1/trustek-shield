import { BRANDS } from "../scan/brands.ts";
import type { NamedOrganisation } from "./types.ts";

const GOVERNMENT = /\b(pm|prime minister|narendra) modi\b|\b(government|govt\.?) of india\b|\bpradhan mantri\b|\bbharat sarkar\b|प्रधानमंत्री|भारत सरकार/i;
/** Named in passing far more often than impersonated: "reply on WhatsApp", "like our YouTube videos". */
const PLATFORMS = new Set(["WhatsApp", "Telegram", "Google", "Facebook", "Instagram", "X / Twitter", "Snapchat", "LinkedIn", "Outlook"]);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/** The organisation a message names first, and where that organisation's real sites are. */
export function namedOrganisation(text: string): NamedOrganisation | null {
  // Its name inside a link says nothing about who is really writing.
  const plain = text.replace(/https?:\/\/\S+|\b[\w-]+(\.[\w-]+)+\S*/g, " ");
  const found = BRANDS.filter((b) => !b.commonWord && !PLATFORMS.has(b.name)).flatMap((brand) => {
    const at = plain.search(new RegExp(`\\b(${escape(brand.name)}|${escape(brand.keyword)})\\b`, "i"));
    return at < 0 ? [] : [{ at, name: brand.name, sites: brand.domains.slice(0, 3), all: brand.domains }];
  });
  const government = plain.search(GOVERNMENT);
  if (government >= 0) found.push({ at: government, name: "Government of India", sites: [".gov.in", ".nic.in"], all: [".gov.in", ".nic.in"] });
  const first = found.sort((a, b) => a.at - b.at || b.name.length - a.name.length)[0];
  return first ? { name: first.name, sites: first.sites, all: first.all } : null;
}

export const ownsHost = (organisation: NamedOrganisation, host: string) =>
  organisation.all.some((site) => (site.startsWith(".") ? host.endsWith(site) : host === site || host.endsWith(`.${site}`)));
