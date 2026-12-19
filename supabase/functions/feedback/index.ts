// Supabase Edge Function: POST "Was this result right?" answers.
// { tool: "website" | "news", subject, verdict, correct, signals: { id: status }, version }
import { clientId, getStore, json, rateLimited, servePost } from "../_shared/http.ts";

const store = getStore();

servePost(async (body, request) => {
  if (!store) return json({ error: "Feedback isn't set up on this server yet." }, 503);
  const reporter = await clientId(request);
  if (await rateLimited(store, `feedback:${reporter}`, 30, 3600)) return json({ error: "Too much feedback at once. Try later." }, 429);
  if ((body.tool !== "website" && body.tool !== "news" && body.tool !== "reviews") || typeof body.verdict !== "string" || typeof body.correct !== "boolean") {
    return json({ error: "Send tool, verdict and correct." }, 400);
  }
  const signals: Record<string, string> = {};
  if (body.signals && typeof body.signals === "object") {
    for (const [id, status] of Object.entries(body.signals as Record<string, unknown>).slice(0, 40)) {
      if (typeof status === "string" && /^[a-z-]{1,40}$/.test(id) && /^[a-z]{1,10}$/.test(status)) signals[id] = status;
    }
  }
  await store.addFeedback({
    tool: body.tool,
    subject: typeof body.subject === "string" ? body.subject.slice(0, 300) : null,
    verdict: body.verdict.slice(0, 40),
    correct: body.correct,
    comment: typeof body.comment === "string" ? body.comment.trim().slice(0, 500) || null : null,
    signals,
    version: typeof body.version === "string" ? body.version.slice(0, 20) : "",
    reporter,
  });
  return json({ ok: true });
});
