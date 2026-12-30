/**
 * Opens a page in Cloudflare's sandboxed headless browser and returns a 64-bit fingerprint of how
 * it looks, so Website check can tell when a page is a copy of a real bank or brand login page.
 * The page runs on Cloudflare's machines, never on Trustek's servers or the user's device.
 *
 * POST { "url": "https://..." } with header x-worker-secret: <SCREENSHOT_WORKER_SECRET>
 * -> { "hash": "16 hex digits", "finalUrl": "...", "title": "..." }
 *
 * With { "url": "...", "picture": true } it opens the page the way a phone does instead, and returns a
 * picture for a person to look at: { "picture": "<JPEG as base64>", "finalUrl": "...", "title": "..." }
 *
 * Free plan: 10 browser-minutes a day. When that runs out this returns 429 and the scan simply
 * shows the check as "couldn't check".
 */
import puppeteer, { type Browser } from "@cloudflare/puppeteer";

interface Env {
  BROWSER: Fetcher;
  SCREENSHOT_WORKER_SECRET: string;
}

const json = (body: unknown, status = 200) => Response.json(body, { status });

function allowedUrl(raw: unknown): URL | null {
  if (typeof raw !== "string" || raw.length > 2000) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    const host = url.hostname;
    // No IP literals or local names; Website check only sends public domains.
    if (/^[\d.]+$/.test(host) || host.includes(":") || !host.includes(".") || host.endsWith(".local") || host.endsWith(".internal")) return null;
    return url;
  } catch {
    return null;
  }
}

// Same algorithm as supabase/functions/_shared/news/dhash.ts: 256x256 grayscale, 9x8 average pool, compare neighbours.
const HASH_IN_PAGE = `async (dataUrl) => {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const size = 256, canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, size, size);
  const rgba = ctx.getImageData(0, 0, size, size).data;
  const gray = new Float64Array(size * size);
  for (let i = 0; i < gray.length; i++) gray[i] = Math.round(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]);
  const cols = 9, rows = 8, cells = [];
  for (let r = 0; r < rows; r++) {
    const y0 = Math.floor((r * size) / rows), y1 = Math.max(y0 + 1, Math.floor(((r + 1) * size) / rows));
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor((c * size) / cols), x1 = Math.max(x0 + 1, Math.floor(((c + 1) * size) / cols));
      let sum = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sum += gray[y * size + x];
      cells.push(sum / ((y1 - y0) * (x1 - x0)));
    }
  }
  let bits = 0n;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols - 1; c++) bits = (bits << 1n) | (cells[r * cols + c] > cells[r * cols + c + 1] ? 1n : 0n);
  return bits.toString(16).padStart(16, "0");
}`;

const PHONE_UA = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";

/** The first screen of a page as a phone shows it. Nothing on it is pressed or filled in. */
async function phonePicture(browser: Browser, url: string): Promise<Response> {
  const page = await browser.newPage();
  // A pop-up box would stop the page until someone answers it.
  page.on("dialog", (dialog) => void dialog.dismiss().catch(() => undefined));
  await page.setUserAgent(PHONE_UA);
  await page.setViewport({ width: 390, height: 780, isMobile: true, hasTouch: true });
  const opened = await page.goto(url, { waitUntil: "networkidle2", timeout: 12000 }).then(
    () => true,
    // A slow page that never goes quiet still has something to show.
    (error: unknown) => error instanceof Error && error.name === "TimeoutError" && page.url().startsWith("http"),
  );
  if (!opened) return json({ error: "The page didn't open." }, 422);
  const picture = (await page.screenshot({ type: "jpeg", quality: 60, encoding: "base64" })) as string;
  return json({ picture, finalUrl: page.url(), title: (await page.title().catch(() => "")).slice(0, 200) });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== "POST") return json({ error: "Use POST." }, 405);
    if (!env.SCREENSHOT_WORKER_SECRET || request.headers.get("x-worker-secret") !== env.SCREENSHOT_WORKER_SECRET) return json({ error: "Not allowed." }, 403);
    const body = (await request.json().catch(() => null)) as { url?: unknown; picture?: unknown } | null;
    const url = allowedUrl(body?.url);
    if (!url) return json({ error: "Send a public http(s) url." }, 400);

    let browser;
    try {
      browser = await puppeteer.launch(env.BROWSER);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return json({ error: `Browser unavailable: ${message}` }, /429|limit/i.test(message) ? 429 : 503);
    }
    try {
      if (body?.picture === true) return await phonePicture(browser, url.toString());
      const page = await browser.newPage();
      await page.setViewport({ width: 1280, height: 800 });
      // Block downloads and pop-ups; only the first screen matters.
      await page.goto(url.toString(), { waitUntil: "networkidle2", timeout: 15000 }).catch(() => undefined);
      const shot = (await page.screenshot({ type: "jpeg", quality: 70, encoding: "base64" })) as string;
      const finalUrl = page.url();
      const title = (await page.title().catch(() => "")).slice(0, 200);
      const blank = await browser.newPage();
      const hash = (await blank.evaluate(`(${HASH_IN_PAGE})("data:image/jpeg;base64,${shot}")`)) as string;
      return json({ hash, finalUrl, title });
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Render failed." }, 502);
    } finally {
      await browser.close().catch(() => undefined);
    }
  },
} satisfies ExportedHandler<Env>;
