/**
 * Agent 3, the feeder: checks what the researcher handed over, merges it with what is already known,
 * judges it again on all the evidence, and writes it to the database.
 *
 *   npx tsx scripts/agent/scams/feed.ts <handover.json>... [--dry-run]
 *
 * seed.json is the hand-researched starter file (December 2026). Feeding it again changes nothing.
 *
 * It never opens web pages and doesn't trust the hand-over: publishers are worked out again from the
 * addresses, and the verdict is recomputed. Scam addresses named in reports only join the review queue
 * (blocklist, "pending"), which changes nothing on the site until a person confirms them. So a false
 * report can't mark a real business as a scam.
 */
import { appendFileSync, readFileSync } from "node:fs";
import { isOfficial } from "../../../supabase/functions/_shared/scan/checks/lookalike.ts";
import { registrableDomainOf } from "../../../supabase/functions/_shared/scan/url.ts";
import { memoryStore, type ScamFindingRow, type Store } from "../../../supabase/functions/_shared/store.ts";
import { storeFromEnv } from "../../lib/env-store.ts";
import { independentPublishers, judge } from "./judge.ts";
import { tryLures } from "./lures.ts";
import { KIND_WORDS, publisherOf } from "./sources.ts";
import { isKind, KINDS, type Evidence, type Finding, type Handover, type Objection } from "./types.ts";

const MAX_EVIDENCE = 12;
/** Reports a person found under the wrong scam. They are taken out of the database at the next run. */
const WITHDRAWN = new Set([
  // A bank was hacked. It isn't about people renting out their accounts.
  "https://www.hindustantimes.com/cities/pune-news/bom-cyber-fraud-51-crore-withdrawn-through-mule-accounts-16-detained-101798052271455.html",
]);
const POPULAR_RANK = 100_000;

/** Plain text of a safe length, with phone numbers hidden: they may belong to a victim or a wrongly named person. */
const clean = (value: unknown, max: number) =>
  typeof value === "string"
    ? value.replace(/\p{Cc}/gu, " ").replace(/(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/g, "[number]").replace(/\s+/g, " ").trim().slice(0, max)
    : "";
const texts = (value: unknown, count: number, max: number) => (Array.isArray(value) ? value.map((v) => clean(v, max)).filter(Boolean).slice(0, count) : []);

/** Rebuild one piece of evidence from untrusted JSON, or drop it. */
export function checkedEvidence(raw: unknown): Evidence | null {
  const e = (raw ?? {}) as Record<string, unknown>;
  if (!isKind(e.kind) || typeof e.url !== "string" || e.url.length > 500 || WITHDRAWN.has(e.url)) return null;
  const source = publisherOf(e.url);
  const quotes = texts(e.quotes, 2, 300);
  const title = clean(e.title, 200);
  const how = clean(e.how, 600);
  if (!source || !quotes.length || !how || !KIND_WORDS[e.kind].test(`${title} ${how} ${quotes.join(" ")}`)) return null;
  const published = typeof e.published === "string" ? Date.parse(e.published) : NaN;
  return {
    kind: e.kind,
    url: e.url,
    ...source,
    authority: clean(e.authority, 80) || null,
    published: Number.isNaN(published) || published > Date.now() + 864e5 ? null : new Date(published).toISOString(),
    title,
    how,
    quotes,
    lures: texts(e.lures, 3, 300),
    domains: texts(e.domains, 5, 100).map((d) => d.toLowerCase()).filter((d) => /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(d)),
  };
}

export async function feed(store: Store, handovers: unknown[]): Promise<{ saved: Finding[]; dropped: number; queued: string[] }> {
  const incoming = new Map<Evidence["kind"], Evidence[]>();
  const argued = new Map<Evidence["kind"], Objection[]>();
  let dropped = 0;
  for (const handover of handovers as Handover[]) {
    if (handover?.version !== 1 || !Array.isArray(handover.findings)) throw new Error("This isn't a hand-over file from the scam researcher.");
    for (const finding of handover.findings) {
      for (const raw of Array.isArray(finding?.evidence) ? finding.evidence : []) {
        const evidence = checkedEvidence(raw);
        if (evidence) incoming.set(evidence.kind, [...(incoming.get(evidence.kind) ?? []), evidence]);
        else dropped++;
      }
      if (isKind(finding?.kind) && Array.isArray(finding.objections)) {
        const written = finding.objections.filter((o) => /^research-[a-z-]+$/.test(String(o?.id))).map((o): Objection => ({ id: String(o.id), severity: "note", text: clean(o.text, 400) }));
        if (written.length && !argued.has(finding.kind)) argued.set(finding.kind, written.slice(0, 4));
      }
    }
  }

  const known = new Map((await store.scamFindings()).map((row) => [row.kind, row]));
  const saved: Finding[] = [];
  const queued: string[] = [];
  for (const [kind, fresh] of incoming) {
    const before = known.get(kind);
    // Newest reading of a page wins; old evidence stays until newer reports push it out.
    const byUrl = new Map<string, Evidence>();
    for (const raw of [...((before?.evidence ?? []) as unknown[]).map(checkedEvidence), ...fresh]) if (raw) byUrl.set(raw.url, raw);
    const all = [...byUrl.values()].sort((a, b) => (b.published ?? "").localeCompare(a.published ?? "")).slice(0, MAX_EVIDENCE);
    const lures = [...new Set(all.flatMap((e) => e.lures))];
    const earlier = ((before?.objections ?? []) as Objection[]).filter((o) => /^research-/.test(o.id));
    const finding = judge(kind, all, await tryLures(lures), argued.get(kind) ?? earlier);
    if (finding.status === "rejected") continue;
    // The first description stays: the starter file's were written by hand, later ones by a small model.
    finding.summary = before?.summary || fresh[0].how;
    saved.push(finding);

    for (const evidence of fresh) {
      for (const host of evidence.domains) {
        const domain = registrableDomainOf(host);
        if (!domain || isOfficial(domain) || publisherOf(`https://${host}`) || ((await store.popularity(domain)) ?? Infinity) <= POPULAR_RANK) continue;
        const backing = independentPublishers(all.filter((e) => e.domains.includes(host)));
        await store.addBlockCandidate({ domain: host, source: "manual", reason: `Named as a scam (${KINDS[kind].title}) by ${evidence.publisher}${backing > 1 ? ` and ${backing - 1} more` : ""}. Check before confirming: ${evidence.url}`.slice(0, 400) });
        queued.push(host);
      }
    }
  }
  const now = new Date().toISOString();
  await store.saveScamFindings(
    saved.map((f): ScamFindingRow => ({
      kind: f.kind,
      title: KINDS[f.kind].title,
      status: f.status as ScamFindingRow["status"],
      summary: f.summary,
      publishers: f.publishers,
      official: f.official,
      evidence: f.evidence,
      objections: f.objections,
      trustek_type: KINDS[f.kind].trustek,
      lures_tried: f.luresTried,
      lures_caught: f.luresCaught,
      last_seen: f.evidence[0]?.published ?? null,
      updated_at: now,
    })),
  );
  return { saved, dropped, queued: [...new Set(queued)] };
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const files = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const live = storeFromEnv();
  if (!live && !dryRun) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or use --dry-run.");
  if (!files.length) throw new Error("Name at least one hand-over file.");
  const store = dryRun || !live ? memoryStore().store : live;
  const { saved, dropped, queued } = await feed(store, files.map((f) => JSON.parse(readFileSync(f, "utf8"))));
  const order = { confirmed: 0, watch: 1, rejected: 2 };
  const md = [
    `## Scam feeder${dryRun ? " (dry run, nothing saved)" : ""}`,
    "",
    `Saved ${saved.length} kinds of scam. Dropped ${dropped} pieces of evidence that failed checks. Queued ${queued.length} addresses for a person to review.`,
    "",
    "| Scam | Status | Publishers | Messages caught |",
    "| --- | --- | --- | --- |",
    ...saved.sort((a, b) => order[a.status] - order[b.status]).map((f) => `| ${KINDS[f.kind].title} | ${f.status} | ${f.publishers}${f.official ? ", official" : ""} | ${f.luresTried ? `${f.luresCaught} of ${f.luresTried}` : "none quoted"} |`),
    "",
  ].join("\n");
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
}

if (process.argv[1]?.endsWith("feed.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
