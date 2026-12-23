import { SCAM_TYPES } from "../../../supabase/functions/_shared/message/scamtypes.ts";
import { KINDS, type Evidence, type Finding, type Kind, type Objection, type Status } from "./types.ts";

/**
 * The rules half of the devil's advocate. The model argues against each finding in words, but these
 * rules alone decide what is believed, so no wording in an article can talk its way into "confirmed".
 */
const MONTH = 30 * 864e5;
const titleWords = (title: string) => new Set(title.toLowerCase().match(/[a-z0-9]{4,}/g) ?? []);

/** The same agency story carried by two outlets is one source, not two. */
export function sameStory(a: Evidence, b: Evidence): boolean {
  const x = titleWords(a.title);
  const y = titleWords(b.title);
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared >= 4 && shared / Math.min(x.size, y.size) >= 0.7;
}

export function independentPublishers(evidence: Evidence[]): number {
  const kept: Evidence[] = [];
  for (const e of evidence) if (!kept.some((k) => k.publisher === e.publisher || sameStory(k, e))) kept.push(e);
  return kept.length;
}

export interface LureResult {
  tried: number;
  caught: number;
}

export function judge(kind: Kind, evidence: Evidence[], lures: LureResult, argued: Objection[] = [], now = new Date()): Finding {
  const objections: Objection[] = [];
  const object = (id: string, severity: Objection["severity"], text: string) => objections.push({ id, severity, text });
  const publishers = independentPublishers(evidence);
  const official = evidence.some((e) => e.sourceClass === "official");
  const dates = evidence.map((e) => Date.parse(e.published ?? "")).filter((d) => !Number.isNaN(d));
  const age = dates.length ? (now.getTime() - Math.max(...dates)) / MONTH : null;

  if (!evidence.length) object("no-evidence", "blocks", "No report survived checking.");
  if (evidence.length && !official && publishers < 2) object("one-source", "weakens", `Only ${evidence[0].publisher} reports this. One outlet can be wrong.`);
  if (evidence.length > 1 && publishers < new Set(evidence.map((e) => e.publisher)).size) object("syndicated", "note", "Some reports are the same agency story, so they count once.");
  if (evidence.length && age === null) object("undated", "weakens", "No report says when this happened, so it may be old.");
  if (age !== null && age > 18) object("old", "weakens", `The newest report is ${Math.round(age)} months old. It may no longer be going around.`);
  if (evidence.length && !evidence.some((e) => e.authority || e.sourceClass === "official")) object("no-authority", "note", "No regulator or police force is named as the origin.");
  if (evidence.length && !lures.tried) object("no-wording", "note", "No report quotes the scam message, so Trustek couldn't be tried on it.");
  if (lures.tried > lures.caught) object("trustek-misses", "note", `Message check missed ${lures.tried - lures.caught} of ${lures.tried} quoted scam messages.`);
  if (!SCAM_TYPES.some((type) => type.id === KINDS[kind].trustek)) object("no-rule", "note", "Message check has no rule for this kind of scam.");

  const status: Status = objections.some((o) => o.severity === "blocks") ? "rejected" : objections.some((o) => o.severity === "weakens") ? "watch" : "confirmed";
  const newest = [...evidence].sort((a, b) => (b.published ?? "").localeCompare(a.published ?? ""));
  return {
    kind,
    status,
    summary: newest[0]?.how ?? "",
    evidence: newest,
    // The model's arguments are kept for a person to read, and never change the status.
    objections: [...objections, ...argued.map((o) => ({ ...o, severity: "note" as const }))],
    publishers,
    official,
    luresTried: lures.tried,
    luresCaught: lures.caught,
  };
}
