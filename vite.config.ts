import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { createReadStream, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runScan } from "./supabase/functions/_shared/scan/index.ts";
import { runNewsCheck } from "./supabase/functions/_shared/news/index.ts";
import { runReviewCheck } from "./supabase/functions/_shared/reviews/index.ts";
import { reportKey } from "./supabase/functions/_shared/scan/community-key.ts";
import { takePicture } from "./supabase/functions/_shared/scan/checks/visual.ts";
import { parseTarget } from "./supabase/functions/_shared/scan/url.ts";
import { anonymize, memoryStore, restStore, type Store } from "./supabase/functions/_shared/store.ts";
import { runAutoCheck, runEmailCheck, runIdentifierCheck, runMessageCheck } from "./supabase/functions/_shared/message/index.ts";
import { detectIdentifier } from "./supabase/functions/_shared/message/identifiers.ts";
import { buildAlerts } from "./supabase/functions/_shared/site/alerts.ts";
import { buildScams } from "./supabase/functions/_shared/site/scams.ts";
import { computeAccuracy } from "./supabase/functions/_shared/site/accuracy.ts";
import { quickCheck } from "./supabase/functions/_shared/site/quick.ts";
import { pageFiles } from "./scripts/site/pages.ts";
import { shareId, signReport, verifyReport } from "./supabase/functions/_shared/sign.ts";

/**
 * Serves the /api/* endpoints from the same code as the Supabase functions, so the checks work
 * with plain `npm run dev` (and `npm run preview`) without deploying anything.
 * API keys come from .env.local and are never sent to the browser. Without SUPABASE_URL and
 * SUPABASE_SERVICE_ROLE_KEY there, reports and feedback live in memory until the server restarts.
 */
function localScanApi(env: Record<string, string>): Plugin {
  const store: Store =
    env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY ? restStore(fetch, env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY) : memoryStore().store;
  const secret = env.SHARE_SECRET || "local-dev-secret";
  const sign = <T extends object>(report: T) => signReport(report, secret);
  const hash = (value: string) => anonymize(value.toLowerCase(), "local-dev");
  const scanEnv = { SAFE_BROWSING_API_KEY: env.SAFE_BROWSING_API_KEY };
  const routes: Record<string, (body: Record<string, unknown>) => Promise<unknown>> = {
    "/api/check-message": async (body) => {
      if (typeof body.text !== "string") throw new Error("Send text.");
      const deps = { fetch, store, hash, background: true };
      const report =
        body.kind === "email" ? await runEmailCheck(body.text, scanEnv, deps)
        : body.kind === "identifier" ? await runIdentifierCheck(body.text, deps)
        : body.kind === "message" ? await runMessageCheck(body.text, scanEnv, deps)
        : await runAutoCheck(body.text, scanEnv, deps);
      if (report.scamTypes.length) await store.bumpScamStats(report.scamTypes);
      return sign(report);
    },
    "/api/site": async (body) => {
      switch (body.action) {
        case "share": {
          if (!(await verifyReport(body.report, secret))) throw new Error("Only reports made by Trustek can be shared.");
          const id = shareId();
          await store.saveShared({ id, tool: body.tool as "website", report: body.report });
          return { id };
        }
        case "shared": {
          const row = await store.getShared(String(body.id));
          if (!row) throw new Error("This shared report doesn't exist or has expired.");
          return { tool: row.tool, report: row.report, createdAt: row.created_at };
        }
        case "alerts":
          return buildAlerts(await store.scamStats(14), await store.recentBlocklist(14));
        case "scams":
          return buildScams(await store.scamFindings());
        case "accuracy":
          return computeAccuracy(await store.evalSamples(90), 90);
        case "quick":
          return quickCheck(String(body.domain ?? ""), scanEnv, { fetch, store });
        case "picture":
          return takePicture(fetch, { SCREENSHOT_WORKER_URL: env.SCREENSHOT_WORKER_URL, SCREENSHOT_WORKER_SECRET: env.SCREENSHOT_WORKER_SECRET }, parseTarget(String(body.url ?? "")).url.toString());
        case "appeal":
          await store.addAppeal({ domain: "", url: String(body.url ?? ""), contact: String(body.contact ?? ""), note: null, reporter: "local" });
          return { ok: true };
        case "report-number": {
          const found = detectIdentifier(String(body.value ?? ""));
          if (!found) throw new Error("Enter a phone number or UPI ID.");
          const value = found.kind === "phone" ? found.phone.e164 : found.upi;
          await store.addIdentifierReport({ kind: found.kind, value_hash: await hash(`${found.kind}:${value}`), category: null, note: null, reporter: `local-${Date.now()}` });
          return { ok: true };
        }
        case "brand-register":
          return { domain: String(body.domain), record: "trustek-verify=local-dev-token" };
        case "brand-verify":
          return { verified: false, record: "trustek-verify=local-dev-token" };
        default:
          throw new Error("Unknown action.");
      }
    },
    "/api/scan-url": async (body) => {
      if (typeof body.url !== "string") throw new Error("Missing url.");
      return sign(await runScan(
        body.url,
        {
          ...scanEnv,
          SCREENSHOT_WORKER_URL: env.SCREENSHOT_WORKER_URL,
          SCREENSHOT_WORKER_SECRET: env.SCREENSHOT_WORKER_SECRET,
          USE_MODEL: env.USE_MODEL,
        },
        { fetch, store, hash, background: true, deep: true },
      ));
    },
    "/api/check-news": async (body) => {
      const str = (v: unknown) => (typeof v === "string" ? v : undefined);
      return sign(await runNewsCheck({ url: str(body.url), text: str(body.text), imageHash: str(body.imageHash) }, { FACTCHECK_API_KEY: env.FACTCHECK_API_KEY, GEMINI_API_KEY: env.GEMINI_API_KEY, GEMINI_MODEL: env.GEMINI_MODEL }, { fetch, store, deep: true }));
    },
    "/api/check-reviews": async (body) => {
      const str = (v: unknown) => (typeof v === "string" ? v : undefined);
      return sign(await runReviewCheck(
        { text: str(body.text), reviews: Array.isArray(body.reviews) ? body.reviews : undefined, productTitle: str(body.productTitle), pageUrl: str(body.pageUrl), source: body.source === "screenshot" ? "screenshot" : body.source === "extension" ? "extension" : "paste" },
        { GEMINI_API_KEY: env.GEMINI_API_KEY, GEMINI_MODEL: env.GEMINI_MODEL, ...scanEnv },
        { fetch, store, checkShop: true },
      ));
    },
    "/api/report-site": async (body) => {
      if (typeof body.url !== "string" || (body.kind !== "scam" && body.kind !== "safe")) throw new Error("Send url and kind.");
      const key = reportKey(body.url);
      if ("error" in key) throw new Error(key.error);
      await store.addReport({ url: key.url, domain: key.domain, kind: body.kind, note: typeof body.note === "string" ? body.note.slice(0, 500) : null, reporter: "local" });
      return { ok: true };
    },
    "/api/feedback": async (body) => {
      if ((body.tool !== "website" && body.tool !== "news" && body.tool !== "reviews") || typeof body.verdict !== "string" || typeof body.correct !== "boolean") throw new Error("Send tool, verdict and correct.");
      await store.addFeedback({ tool: body.tool, subject: String(body.subject ?? ""), verdict: body.verdict, correct: body.correct, comment: typeof body.comment === "string" ? body.comment.slice(0, 500) : null, signals: (body.signals ?? {}) as Record<string, string>, version: String(body.version ?? ""), reporter: "local" });
      return { ok: true };
    },
  };

  const handler = async (req: import("http").IncomingMessage, res: import("http").ServerResponse, next: () => void) => {
    const route = req.url ? routes[req.url] : undefined;
    if (!route) return next();
    const send = (status: number, body: unknown) => {
      res.statusCode = status;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(body));
    };
    if (req.method !== "POST") return send(405, { error: "Use POST." });
    let raw = "";
    for await (const chunk of req) raw += chunk;
    try {
      send(200, await route(JSON.parse(raw || "{}")));
    } catch (error) {
      send(400, { error: error instanceof Error ? error.message : "Request failed." });
    }
  };
  return {
    name: "trustek-local-scan-api",
    configureServer: (server) => void server.middlewares.use(handler),
    configurePreviewServer: (server) => void server.middlewares.use(handler),
  };
}

const installed = createRequire(import.meta.url);
const versionOf = (name: string) => (JSON.parse(readFileSync(path.join(__dirname, "node_modules", name, "package.json"), "utf8")) as { version: string }).version;
const OCR_VERSION = `${versionOf("tesseract.js")}-${versionOf("tesseract.js-core")}`;
const OCR_LANGUAGES = ["eng", "hin", "ben", "guj", "mar", "tam", "tel"];
/** The screenshot reader's code and language files, by the name they are served under. */
const OCR_FILES: Record<string, string> = {
  "worker.min.js": installed.resolve("tesseract.js/dist/worker.min.js"),
  // One for each level of processor support. The browser downloads only the one it needs.
  ...Object.fromEntries(["", "-simd", "-relaxedsimd"].map((kind) => [`tesseract-core${kind}-lstm.wasm.js`, path.join(__dirname, `node_modules/tesseract.js-core/tesseract-core${kind}-lstm.wasm.js`)])),
  ...Object.fromEntries(OCR_LANGUAGES.map((lang) => [`${lang}.traineddata.gz`, path.join(__dirname, `node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`)])),
};

/** Serves the screenshot reader from our own site instead of a public CDN. */
function selfHostedOcr(): Plugin {
  const prefix = `/ocr/${OCR_VERSION}/`;
  return {
    name: "trustek-self-hosted-ocr",
    config: () => ({ define: { __OCR_VERSION__: JSON.stringify(OCR_VERSION) } }),
    configureServer: (server) =>
      void server.middlewares.use((req, res, next) => {
        const file = req.url?.startsWith(prefix) ? OCR_FILES[req.url.slice(prefix.length)] : undefined;
        if (!file) return next();
        res.setHeader("content-type", file.endsWith(".js") ? "text/javascript" : "application/octet-stream");
        createReadStream(file).pipe(res);
      }),
    generateBundle() {
      for (const [name, file] of Object.entries(OCR_FILES)) this.emitFile({ type: "asset", fileName: `${prefix.slice(1)}${name}`, source: readFileSync(file) });
    },
  };
}

/** public/_headers lets the site talk to any Supabase project. The built site gets only its own. */
function ownBackendOnly(supabaseUrl: string | undefined): Plugin {
  let outDir = "dist";
  return {
    name: "trustek-own-backend-only",
    apply: "build",
    configResolved: (config) => void (outDir = path.resolve(config.root, config.build.outDir)),
    closeBundle() {
      if (!supabaseUrl) return;
      const file = path.join(outDir, "_headers");
      writeFileSync(file, readFileSync(file, "utf8").replace("https://*.supabase.co", new URL(supabaseUrl).origin));
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    server: {
      // Local only. Use `npm run dev -- --host` to test from another device on your network.
      host: "localhost",
      port: 8080,
    },
    plugins: [react(), localScanApi(env), pageFiles(env.VITE_SITE_URL), selfHostedOcr(), ownBackendOnly(env.VITE_SUPABASE_URL)],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
  };
});
