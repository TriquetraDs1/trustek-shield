// Supabase Edge Function: Telegram and WhatsApp bots. People forward a message, link, number, UPI ID or
// screenshot and get a verdict back.
//   POST /functions/v1/bots/telegram   Telegram webhook. Secrets: TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET (deploy makes this one)
//   GET  /functions/v1/bots/whatsapp   Meta webhook verification. Secret: WHATSAPP_VERIFY_TOKEN
//   POST /functions/v1/bots/whatsapp   Meta webhook. Secrets: WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_APP_SECRET
// Screenshots are read with Gemini when GEMINI_API_KEY is set; otherwise the bot asks for the text.
import { sameSecret } from "../_shared/caller.ts";
import { getStore, hashValue, rateLimited, signed } from "../_shared/http.ts";
import { anonymize } from "../_shared/store.ts";
import { UserError } from "../_shared/errors.ts";
import { readImageText } from "../_shared/gemini.ts";
import { runAutoCheck } from "../_shared/message/index.ts";
import { formatReply, welcome } from "../_shared/bots/reply.ts";
import { isGreeting, telegramImage, telegramText, type TelegramMessage } from "../_shared/bots/telegram.ts";
import { shareId } from "../_shared/sign.ts";

const store = getStore();
const env = (name: string) => Deno.env.get(name) ?? "";
const SITE_URL = (env("SITE_URL") || env("ALLOWED_ORIGIN").split(",")[0] || "https://trustek-shield.pages.dev").replace(/\/$/, "");
const GRAPH = `https://graph.facebook.com/${env("WHATSAPP_API_VERSION") || "v23.0"}`;

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;
const background = (work: Promise<unknown>) => {
  const safe = work.catch((error) => console.error("bot:", error));
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(safe);
};

/** Run the check and build the reply. Shared by both bots. */
async function answer(text: string, sender: string): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed || isGreeting(trimmed)) return welcome(Boolean(env("GEMINI_API_KEY")));
  const who = await anonymize(sender, "bot");
  if (await rateLimited(store, `bot:${who}`, 20, 3600)) return "You've sent a lot of checks in the last hour. Please try again a bit later.";
  if (await rateLimited(store, "bot:all", Number(env("DAILY_CHECK_LIMIT")) || 3000, 86400)) return "Trustek has reached today's limit for free checks. Please try again tomorrow.";
  try {
    const report = await runAutoCheck(trimmed.slice(0, 20000), { WEB_RISK_API_KEY: env("WEB_RISK_API_KEY"), SAFE_BROWSING_API_KEY: env("SAFE_BROWSING_API_KEY") }, { fetch, store, hash: hashValue });
    if (store && report.scamTypes.length) await store.bumpScamStats(report.scamTypes).catch(() => undefined);
    let url: string | null = null;
    if (store) {
      const id = shareId();
      const tool = report.kind === "link" && report.website ? "website" : "message";
      await store.saveShared({ id, tool, report: tool === "website" ? await signed(report.website!) : await signed(report) }).then(() => (url = `${SITE_URL}/r/${id}`), () => undefined);
    }
    return formatReply(report, url);
  } catch (error) {
    if (error instanceof UserError) return error.message;
    console.error("bot check failed:", error);
    return "Sorry, something went wrong while checking. Please try again in a minute.";
  }
}

async function imageText(bytes: Uint8Array, mime: string): Promise<string | null> {
  const key = env("GEMINI_API_KEY");
  if (!key) return null;
  return readImageText(fetch, key, env("GEMINI_MODEL") || undefined, bytes, mime);
}

const NO_IMAGE_READING = "I can't read screenshots yet. Please copy and send the text of the message instead.";

// ---------- Telegram ----------

async function telegram(method: string, payload: unknown) {
  const response = await fetch(`https://api.telegram.org/bot${env("TELEGRAM_BOT_TOKEN")}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(`Telegram ${method}: HTTP ${response.status}`);
  return (await response.json()) as { result: Record<string, unknown> };
}

async function handleTelegram(message: TelegramMessage) {
  const chatId = message.chat.id;
  const send = (text: string) => telegram("sendMessage", { chat_id: chatId, text, link_preview_options: { is_disabled: true } });
  const image = telegramImage(message);
  let text = telegramText(message);
  await telegram("sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => undefined);
  if (image) {
    const read = await telegramImageText(image).catch((error) => (console.error("bot image:", error), null));
    if (!read && !text) return void (await send(NO_IMAGE_READING));
    text = [text, read].filter(Boolean).join("\n");
  }
  if (!text) return void (await send("I can only check text for now. Forward a message, or paste a link, phone number or UPI ID."));
  const reply = await answer(text, `tg:${message.from?.id ?? chatId}`);
  await send(reply.replace(/\*/g, ""));
}

async function telegramImageText(image: { fileId: string; size: number; mime: string }): Promise<string | null> {
  if (!env("GEMINI_API_KEY") || image.size > 8_000_000) return null;
  const file = await telegram("getFile", { file_id: image.fileId });
  const response = await fetch(`https://api.telegram.org/file/bot${env("TELEGRAM_BOT_TOKEN")}/${String(file.result.file_path ?? "")}`);
  return response.ok ? imageText(new Uint8Array(await response.arrayBuffer()), image.mime) : null;
}

// ---------- WhatsApp (Meta Cloud API) ----------

async function validMetaSignature(raw: string, header: string | null): Promise<boolean> {
  const secret = env("WHATSAPP_APP_SECRET");
  if (!secret || !header?.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const given = header.slice(7);
  if (given.length !== mac.length) return false;
  let diff = 0;
  for (let i = 0; i < mac.length; i++) diff |= mac.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

async function whatsappSend(to: string, body: string) {
  const response = await fetch(`${GRAPH}/${env("WHATSAPP_PHONE_NUMBER_ID")}/messages`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${env("WHATSAPP_TOKEN")}` },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body, preview_url: false } }),
  });
  if (!response.ok) throw new Error(`WhatsApp send: HTTP ${response.status}`);
}

interface WhatsAppMessage {
  from: string;
  type: string;
  text?: { body: string };
  image?: { id: string; mime_type?: string; caption?: string };
}

async function handleWhatsApp(message: WhatsAppMessage) {
  let text = message.text?.body ?? message.image?.caption ?? "";
  if (message.type === "image" && message.image) {
    const meta = await fetch(`${GRAPH}/${message.image.id}`, { headers: { authorization: `Bearer ${env("WHATSAPP_TOKEN")}` } });
    const info = meta.ok ? ((await meta.json()) as { url?: string; file_size?: number }) : {};
    let read: string | null = null;
    if (info.url && (info.file_size ?? 0) < 8_000_000) {
      const media = await fetch(info.url, { headers: { authorization: `Bearer ${env("WHATSAPP_TOKEN")}` } });
      if (media.ok) read = await imageText(new Uint8Array(await media.arrayBuffer()), message.image.mime_type ?? "image/jpeg");
    }
    if (!read && !text) return whatsappSend(message.from, NO_IMAGE_READING);
    text = [text, read].filter(Boolean).join("\n");
  } else if (message.type !== "text" && !text) {
    return whatsappSend(message.from, "Send me a message, link, phone number, UPI ID or screenshot to check.");
  }
  await whatsappSend(message.from, await answer(text, `wa:${message.from}`));
}

Deno.serve(async (request) => {
  const path = new URL(request.url).pathname;
  if (path.endsWith("/telegram")) {
    if (request.method !== "POST" || !env("TELEGRAM_BOT_TOKEN")) return new Response("Not found", { status: 404 });
    if (!(await sameSecret(request.headers.get("x-telegram-bot-api-secret-token"), env("TELEGRAM_WEBHOOK_SECRET")))) return new Response("Forbidden", { status: 403 });
    const update = (await request.json().catch(() => ({}))) as { message?: TelegramMessage };
    // One-to-one chats only: in a group it would answer messages nobody asked it to check.
    if (update.message && (update.message.chat.type ?? "private") === "private") background(handleTelegram(update.message));
    return new Response("ok");
  }
  if (path.endsWith("/whatsapp")) {
    if (!env("WHATSAPP_TOKEN")) return new Response("Not found", { status: 404 });
    if (request.method === "GET") {
      const params = new URL(request.url).searchParams;
      const ok = params.get("hub.mode") === "subscribe" && (await sameSecret(params.get("hub.verify_token"), env("WHATSAPP_VERIFY_TOKEN")));
      return ok ? new Response(params.get("hub.challenge") ?? "") : new Response("Forbidden", { status: 403 });
    }
    if (request.method !== "POST") return new Response("Use POST", { status: 405 });
    const raw = await request.text();
    if (raw.length > 1_000_000 || !(await validMetaSignature(raw, request.headers.get("x-hub-signature-256")))) return new Response("Forbidden", { status: 403 });
    const payload = JSON.parse(raw) as { entry?: Array<{ changes?: Array<{ value?: { messages?: WhatsAppMessage[] } }> }> };
    for (const entry of payload.entry ?? []) for (const change of entry.changes ?? []) for (const message of change.value?.messages ?? []) background(handleWhatsApp(message));
    return new Response("ok");
  }
  return new Response("Not found", { status: 404 });
});
