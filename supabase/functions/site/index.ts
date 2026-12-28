// Supabase Edge Function for the site's smaller features. POST { action, ... }:
//   share            { tool, report }               -> { id }      (report must carry Trustek's signature)
//   shared           { id }                         -> { tool, report, createdAt }
//   appeal           { url, contact, note? }        -> { ok }      ("my site was flagged wrongly")
//   report-number    { value, category?, note? }    -> { ok }      (scam phone number or UPI ID)
//   alerts           {}                             -> AlertsPayload
//   scams            {}                             -> ScamsPayload (what the scam research agents saved)
//   totals           {}                             -> { totals, updatedAt } or null (what the site agents have scanned)
//   quick            { domain }                     -> QuickResult (browser extension live warnings)
//   brand-register   { domain, contact }            -> { record } (DNS TXT record to add)
//   brand-verify     { domain }                     -> { verified }
//   accuracy         {}                             -> AccuracyPayload (nightly test results, last 90 days)
//   health           {}                             -> { ok, database }
import { clientId, getStore, hashValue, json, overLimit, rateLimited, servePost, SIGNING_SECRET } from "../_shared/http.ts";
import { UserError } from "../_shared/errors.ts";
import { buildAlerts } from "../_shared/site/alerts.ts";
import { buildScams } from "../_shared/site/scams.ts";
import { computeAccuracy } from "../_shared/site/accuracy.ts";
import { brandDomain, hasVerificationRecord, verificationRecord } from "../_shared/site/brand.ts";
import { quickCheck } from "../_shared/site/quick.ts";
import { detectIdentifier } from "../_shared/message/identifiers.ts";
import { SCAM_TYPES } from "../_shared/message/scamtypes.ts";
import { reportKey } from "../_shared/scan/community-key.ts";
import { shareId, verifyReport } from "../_shared/sign.ts";

const store = getStore();
const TOOLS = new Set(["website", "news", "reviews", "message"]);
const str = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

let alertsCache: { at: number; body: unknown } | null = null;
let scamsCache: { at: number; body: unknown } | null = null;
let totalsCache: { at: number; body: unknown } | null = null;
let accuracyCache: { at: number; body: unknown } | null = null;

servePost(async (body, request) => {
  const action = body.action;
  if (action === "health") {
    let database = "not set up";
    if (store) database = await store.popularity("google.com").then(() => "ok", () => "failing");
    return json({ ok: database !== "failing", database });
  }
  if (!store) return json({ error: "This feature isn't set up on this server yet." }, 503);
  const caller = await clientId(request);

  switch (action) {
    case "share": {
      if (await rateLimited(store, `share:${caller}`, 20, 3600)) return json({ error: "Too many shares. Try again later." }, 429);
      if (typeof body.tool !== "string" || !TOOLS.has(body.tool)) return json({ error: "Unknown tool." }, 400);
      if (JSON.stringify(body.report ?? null).length > 300_000) return json({ error: "That report is too large to share." }, 413);
      if (!(await verifyReport(body.report, SIGNING_SECRET))) return json({ error: "Only reports made by Trustek can be shared. Run the check again and share the new result." }, 400);
      const id = shareId();
      await store.saveShared({ id, tool: body.tool as "website", report: body.report });
      return json({ id });
    }
    case "shared": {
      if (await rateLimited(store, `shared:${caller}`, 60)) return json({ error: "Too many requests. Wait a minute." }, 429);
      const id = str(body.id, 20);
      if (!/^[A-Za-z0-9]{6,20}$/.test(id)) return json({ error: "That link isn't valid." }, 404);
      const row = await store.getShared(id);
      if (!row) return json({ error: "This shared report doesn't exist or has expired." }, 404);
      return json({ tool: row.tool, report: row.report, createdAt: row.created_at });
    }
    case "appeal": {
      if (await rateLimited(store, `appeal:${caller}`, 5, 3600)) return json({ error: "You've sent several requests. Try again in an hour." }, 429);
      const key = reportKey(str(body.url, 2048));
      if ("error" in key) return json({ error: key.error }, 400);
      const contact = str(body.contact, 200);
      if (!/^\S+@\S+\.\S+$/.test(contact) && !/^\+?\d[\d\s-]{7,}$/.test(contact)) return json({ error: "Add an email address or phone number so we can reply." }, 400);
      await store.addAppeal({ domain: key.domain, url: key.url, contact, note: str(body.note, 1000) || null, reporter: caller });
      return json({ ok: true });
    }
    case "report-number": {
      if (await rateLimited(store, `report-number:${caller}`, 10, 3600)) return json({ error: "You've sent several reports already. Try again in an hour." }, 429);
      const found = detectIdentifier(str(body.value, 300));
      if (!found) return json({ error: "Enter a phone number or UPI ID." }, 400);
      const value = found.kind === "phone" ? found.phone.e164 : found.upi;
      const category = SCAM_TYPES.some((t) => t.id === body.category) ? (body.category as string) : null;
      await store.addIdentifierReport({ kind: found.kind, value_hash: await hashValue(`${found.kind}:${value}`), category, note: str(body.note, 500) || null, reporter: caller });
      return json({ ok: true });
    }
    case "alerts": {
      if (await rateLimited(store, `alerts:${caller}`, 30)) return json({ error: "Too many requests. Wait a minute." }, 429);
      if (!alertsCache || Date.now() - alertsCache.at > 10 * 60_000) {
        const [stats, blocklist] = await Promise.all([store.scamStats(14), store.recentBlocklist(14)]);
        alertsCache = { at: Date.now(), body: buildAlerts(stats, blocklist) };
      }
      return json(alertsCache.body);
    }
    case "scams": {
      if (await rateLimited(store, `scams:${caller}`, 30)) return json({ error: "Too many requests. Wait a minute." }, 429);
      if (!scamsCache || Date.now() - scamsCache.at > 10 * 60_000) {
        scamsCache = { at: Date.now(), body: buildScams(await store.scamFindings()) };
      }
      return json(scamsCache.body);
    }
    case "totals": {
      if (await rateLimited(store, `totals:${caller}`, 30)) return json({ error: "Too many requests. Wait a minute." }, 429);
      if (!totalsCache || Date.now() - totalsCache.at > 10 * 60_000) {
        const saved = await store.scanTotals();
        totalsCache = { at: Date.now(), body: saved && { totals: saved.totals, updatedAt: saved.updated_at } };
      }
      return json(totalsCache.body);
    }
    case "accuracy": {
      if (await rateLimited(store, `accuracy:${caller}`, 30)) return json({ error: "Too many requests. Wait a minute." }, 429);
      if (!accuracyCache || Date.now() - accuracyCache.at > 60 * 60_000) {
        accuracyCache = { at: Date.now(), body: computeAccuracy(await store.nightlyResults(90), 90) };
      }
      return json(accuracyCache.body);
    }
    case "quick": {
      const limited = await overLimit(store, request, "quick", 120);
      if (limited) return json({ error: limited }, 429);
      return json(await quickCheck(str(body.domain, 300), { WEB_RISK_API_KEY: Deno.env.get("WEB_RISK_API_KEY"), SAFE_BROWSING_API_KEY: Deno.env.get("SAFE_BROWSING_API_KEY") }, { fetch, store }));
    }
    case "brand-register": {
      if (await rateLimited(store, `brand:${caller}`, 10, 3600)) return json({ error: "Too many requests. Try again in an hour." }, 429);
      const { domain, label } = brandDomain(str(body.domain, 300));
      const contact = str(body.contact, 200);
      if (!/^\S+@\S+\.\S+$/.test(contact)) throw new UserError("Add the email address where alerts should go.");
      const existing = await store.getBrand(domain);
      if (existing?.verified) return json({ error: "This domain is already protected. Contact us to change its alert address." }, 409);
      const token = existing?.token ?? crypto.randomUUID().replace(/-/g, "").slice(0, 24);
      await store.saveBrand({ domain, label, contact, token, verified: false });
      return json({ domain, record: verificationRecord(token) });
    }
    case "brand-verify": {
      if (await rateLimited(store, `brand:${caller}`, 10, 3600)) return json({ error: "Too many requests. Try again in an hour." }, 429);
      const { domain } = brandDomain(str(body.domain, 300));
      const brand = await store.getBrand(domain);
      if (!brand) return json({ error: "Register the domain first." }, 404);
      if (brand.verified) return json({ verified: true });
      const verified = await hasVerificationRecord(fetch, domain, brand.token);
      if (verified) await store.saveBrand({ ...brand, verified: true });
      return json({ verified, record: verificationRecord(brand.token) });
    }
    default:
      return json({ error: "Unknown action." }, 400);
  }
});
