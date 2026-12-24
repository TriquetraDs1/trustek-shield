/**
 * Health check for the live site and every function. Runs every 6 hours from
 * .github/workflows/health.yml; a failure opens a GitHub issue so you get an email.
 *
 *   SITE_URL=https://trustek-shield.pages.dev SUPABASE_URL=... SUPABASE_ANON_KEY=... npx tsx scripts/ops/health.ts
 */
import { appendFileSync } from "node:fs";

const SITE = (process.env.SITE_URL || "https://trustek-shield.pages.dev").replace(/\/$/, "");
const API = `${(process.env.SUPABASE_URL ?? "").replace(/\/$/, "")}/functions/v1`;
const KEY = process.env.SUPABASE_ANON_KEY ?? "";

interface Probe {
  name: string;
  run: () => Promise<string | null>;
}

const post = async (fn: string, body: unknown) => {
  const response = await fetch(`${API}/${fn}`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: KEY, ...(KEY.startsWith("eyJ") ? { authorization: `Bearer ${KEY}` } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45_000),
  });
  const json = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  return { status: response.status, json };
};

const probes: Probe[] = [
  {
    name: "Website loads",
    run: async () => {
      const r = await fetch(SITE, { signal: AbortSignal.timeout(20_000) });
      const html = await r.text();
      return r.ok && html.includes("Trustek") ? null : `HTTP ${r.status}`;
    },
  },
  {
    name: "Security headers",
    run: async () => {
      const r = await fetch(SITE, { signal: AbortSignal.timeout(20_000) });
      return r.headers.get("content-security-policy") ? null : "Content-Security-Policy header missing";
    },
  },
  { name: "Database", run: async () => ((await post("site", { action: "health" })).json?.ok ? null : "site health action did not return ok") },
  {
    name: "Accuracy page",
    run: async () => {
      const r = await post("site", { action: "accuracy" });
      return r.status === 200 && r.json?.phishing ? null : `HTTP ${r.status} ${String(r.json?.error ?? "")}`;
    },
  },
  {
    name: "Website check",
    run: async () => {
      const r = await post("scan-url", { url: "example.com" });
      return r.status === 200 && r.json?.verdict ? null : `HTTP ${r.status} ${String(r.json?.error ?? "")}`;
    },
  },
  {
    name: "Message check",
    run: async () => {
      const r = await post("check-message", { kind: "identifier", text: "+91 98765 43210" });
      return r.status === 200 && r.json?.verdict ? null : `HTTP ${r.status} ${String(r.json?.error ?? "")}`;
    },
  },
  {
    name: "News check",
    run: async () => {
      const r = await post("check-news", { text: "Health check: the city council approved the new budget for road repairs on Monday after a long debate." });
      return r.status === 200 && r.json?.verdict ? null : `HTTP ${r.status} ${String(r.json?.error ?? "")}`;
    },
  },
  {
    name: "Review check",
    run: async () => {
      const r = await post("check-reviews", { text: "★★★★★ Works well, battery lasts two days.\n★★☆☆☆ Stopped charging after a month.\n★★★★☆ Good value for the price." });
      return r.status === 200 && r.json?.verdict ? null : `HTTP ${r.status} ${String(r.json?.error ?? "")}`;
    },
  },
];

async function main() {
  if (!process.env.SUPABASE_URL) throw new Error("Set SUPABASE_URL and SUPABASE_ANON_KEY.");
  const results: Array<{ name: string; problem: string | null; ms: number }> = [];
  for (const probe of probes) {
    const started = Date.now();
    let problem: string | null;
    try {
      problem = await probe.run();
    } catch (error) {
      problem = (error as Error).message;
    }
    results.push({ name: probe.name, problem, ms: Date.now() - started });
  }
  const md = ["## Health check", "", "| Check | Result | Time |", "|---|---|---|", ...results.map((r) => `| ${r.name} | ${r.problem ? `❌ ${r.problem}` : "✅"} | ${(r.ms / 1000).toFixed(1)} s |`), ""].join("\n");
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  if (process.env.HEALTH_REPORT) appendFileSync(process.env.HEALTH_REPORT, md);
  if (results.some((r) => r.problem)) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
