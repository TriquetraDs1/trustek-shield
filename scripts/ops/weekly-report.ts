/**
 * Weekly summary of function errors from Supabase's logs, plus housekeeping (expired shared reports,
 * old rate-limit rows). Runs from .github/workflows/weekly.yml and writes the summary to the run page;
 * the workflow opens an issue when there were server errors.
 *
 * Fails when the logs can't be read or a cleanup is refused, so "no errors" always means none were found.
 *
 * Needs SUPABASE_ACCESS_TOKEN (with the "Logs: Read" permission) + SUPABASE_PROJECT_REF for logs, SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY for housekeeping.
 */
import { appendFileSync, writeFileSync } from "node:fs";

const REF = process.env.SUPABASE_PROJECT_REF ?? "";
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN ?? "";

async function logs(sql: string, start: Date, end: Date): Promise<Array<Record<string, unknown>>> {
  const query = new URLSearchParams({ sql, iso_timestamp_start: start.toISOString(), iso_timestamp_end: end.toISOString() });
  const response = await fetch(`https://api.supabase.com/v1/projects/${REF}/analytics/endpoints/logs?${query}`, {
    headers: { authorization: `Bearer ${TOKEN}` },
    signal: AbortSignal.timeout(60_000),
  });
  if (response.status === 401 || response.status === 403) throw new Error(`Supabase refused (HTTP ${response.status}). The SUPABASE_ACCESS_TOKEN secret needs the "Logs: Read" permission.`);
  if (!response.ok) throw new Error(`Logs API: HTTP ${response.status}`);
  const body = (await response.json()) as { result?: Array<Record<string, unknown>>; error?: unknown };
  if (body.error) throw new Error(`Logs API: ${JSON.stringify(body.error).slice(0, 200)}`);
  return body.result ?? [];
}

// Supabase's logs are one ClickHouse table, and every value in log_attributes is text.
const STATUS_SQL = `select log_attributes['request.pathname'] as path, log_attributes['response.status_code'] as status, count(*) as n
from logs
where source = 'function_edge_logs'
group by path, status`;

const ERRORS_SQL = `select event_message as message, count(*) as n
from logs
where source = 'function_logs' and log_attributes['level'] = 'error'
group by message
order by n desc
limit 15`;

async function housekeeping(problems: string[]): Promise<string[]> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return ["Housekeeping skipped (no database settings)."];
  const headers = { apikey: key, ...(key.startsWith("eyJ") ? { authorization: `Bearer ${key}` } : {}) };
  const now = new Date().toISOString();
  const dayAgo = new Date(Date.now() - 2 * 864e5).toISOString();
  const notes: string[] = [];
  for (const [label, path] of [
    ["expired shared reports", `/rest/v1/shared_reports?expires_at=lt.${now}`],
    ["old rate-limit rows", `/rest/v1/rate_limits?window_start=lt.${dayAgo}`],
  ]) {
    const r = await fetch(`${url}${path}`, { method: "DELETE", headers });
    if (!r.ok) problems.push(`Couldn't remove ${label} (HTTP ${r.status}).`);
    notes.push(`Removed ${label}: ${r.ok ? "done" : `HTTP ${r.status}`}`);
  }
  return notes;
}

async function main() {
  const end = new Date();
  const lines = ["## Weekly function report", ""];
  const problems: string[] = [];
  let serverErrors: number | null = null; // Not known until the logs were read
  if (!REF || !TOKEN) {
    lines.push("Logs skipped: set SUPABASE_ACCESS_TOKEN and the SUPABASE_PROJECT_REF variable.");
  } else {
    const totals = new Map<string, { calls: number; e4: number; e5: number }>();
    const messages = new Map<string, number>();
    try {
      // The logs API answers one day at a time.
      for (let day = 7; day >= 1; day--) {
        const start = new Date(end.getTime() - day * 864e5);
        const stop = new Date(start.getTime() + 864e5);
        for (const row of await logs(STATUS_SQL, start, stop)) {
          const fn = String(row.path ?? "").split("/").filter(Boolean).at(-1) ?? "?";
          const t = totals.get(fn) ?? { calls: 0, e4: 0, e5: 0 };
          const n = Number(row.n ?? 0);
          const status = Number(row.status ?? 0);
          t.calls += n;
          if (status >= 500) t.e5 += n;
          else if (status >= 400) t.e4 += n;
          totals.set(fn, t);
        }
        for (const row of await logs(ERRORS_SQL, start, stop)) {
          const message = String(row.message ?? "").slice(0, 160);
          messages.set(message, (messages.get(message) ?? 0) + Number(row.n ?? 0));
        }
      }
      serverErrors = [...totals.values()].reduce((s, t) => s + t.e5, 0);
      lines.push("| Function | Calls | 4xx (bad input, limits) | 5xx (our errors) |", "|---|---|---|---|");
      for (const [fn, t] of [...totals].sort((a, b) => b[1].calls - a[1].calls)) lines.push(`| ${fn} | ${t.calls} | ${t.e4} | ${t.e5} |`);
      lines.push("", "### Most common error messages", "");
      if (!messages.size) lines.push("None.");
      for (const [message, n] of [...messages].sort((a, b) => b[1] - a[1]).slice(0, 15)) lines.push(`- ${n} × \`${message.replace(/`/g, "'")}\``);
    } catch (error) {
      problems.push(`Couldn't read the logs: ${(error as Error).message}`);
      lines.push("**Server errors this week: unknown.** The logs couldn't be read.");
    }
  }
  lines.push("", "### Housekeeping", "", ...(await housekeeping(problems)).map((n) => `- ${n}`), "");
  if (problems.length) lines.push("### Didn't work", "", ...problems.map((p) => `- ${p}`), "");
  const md = lines.join("\n");
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  writeFileSync("weekly-report.md", md);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `server_errors=${serverErrors ?? ""}\n`);
  for (const problem of problems) console.log(`::error::${problem}`);
  if (problems.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
