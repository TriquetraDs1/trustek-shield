// Supabase Edge Function: POST { "url", "kind": "scam" | "safe", "note"? } -> { ok: true }
// Adds a community report. Scam reports put the site in the review queue (blocklist, status pending);
// nothing is blocked for everyone until someone reviews it. See DEPLOY.md, "Reviewing reports".
import { clientId, getStore, json, rateLimited, servePost } from "../_shared/http.ts";
import { reportKey } from "../_shared/scan/community-key.ts";

const store = getStore();

servePost(async (body, request) => {
  if (!store) return json({ error: "Reports aren't set up on this server yet." }, 503);
  const reporter = await clientId(request);
  if (await rateLimited(store, `report:${reporter}`, 5, 3600)) return json({ error: "You've sent several reports already. Try again in an hour." }, 429);
  if (typeof body.url !== "string" || (body.kind !== "scam" && body.kind !== "safe")) return json({ error: "Send url and kind (scam or safe)." }, 400);
  const key = reportKey(body.url);
  if ("error" in key) return json({ error: key.error }, 400);
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) || null : null;
  await store.addReport({ url: key.url, domain: key.domain, kind: body.kind, note, reporter });
  return json({ ok: true });
});
