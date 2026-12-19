import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { runScan } from "./supabase/functions/_shared/scan/index.ts";
import { runNewsCheck } from "./supabase/functions/_shared/news/index.ts";

/**
 * Serves POST /api/scan-url and /api/check-news from the same code as the Supabase functions, so the
 * Website check works with plain `npm run dev` (and `npm run preview`) without deploying anything.
 * API keys come from .env.local and are never sent to the browser.
 */
function localScanApi(env: Record<string, string>): Plugin {
  const handler = async (req: import("http").IncomingMessage, res: import("http").ServerResponse, next: () => void) => {
    if (req.url !== "/api/scan-url" && req.url !== "/api/check-news") return next();
    const send = (status: number, body: unknown) => {
      res.statusCode = status;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(body));
    };
    if (req.method !== "POST") return send(405, { error: "Use POST." });
    let raw = "";
    for await (const chunk of req) raw += chunk;
    try {
      const { url, text } = JSON.parse(raw || "{}");
      if (req.url === "/api/check-news") {
        return send(200, await runNewsCheck({ url, text }, { FACTCHECK_API_KEY: env.FACTCHECK_API_KEY }, { fetch }));
      }
      if (typeof url !== "string") return send(400, { error: "Missing url." });
      const report = await runScan(
        url,
        { WEB_RISK_API_KEY: env.WEB_RISK_API_KEY, SAFE_BROWSING_API_KEY: env.SAFE_BROWSING_API_KEY, URLHAUS_AUTH_KEY: env.URLHAUS_AUTH_KEY },
        { fetch },
      );
      send(200, report);
    } catch (error) {
      send(400, { error: error instanceof Error ? error.message : "Scan failed." });
    }
  };
  return {
    name: "trustek-local-scan-api",
    configureServer: (server) => void server.middlewares.use(handler),
    configurePreviewServer: (server) => void server.middlewares.use(handler),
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
    plugins: [react(), localScanApi(env)],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
  };
});
