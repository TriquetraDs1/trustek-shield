/**
 * Tells the owner when someone wrote in through the appeal form (which security reports and privacy
 * requests use too): keeps one GitHub issue open while any are waiting, and comments when more arrive.
 * GitHub emails the person it's assigned to.
 *
 *   npx tsx scripts/ops/appeals-alert.ts [--dry-run]
 *
 * The repository is public, so only how many are waiting and since when is posted, never who wrote or what.
 * An appeal stops waiting when its status in the appeals table is set to accepted or rejected.
 *
 * Runs from .github/workflows/appeals.yml. Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, and the
 * GITHUB_TOKEN, GITHUB_REPOSITORY and GITHUB_REPOSITORY_OWNER that GitHub gives each run.
 */
import type { WaitingAppeals } from "../../supabase/functions/_shared/store.ts";
import { storeFromEnv } from "../lib/env-store.ts";

const LABEL = "appeals";
const PROMISED_DAYS = 3;

export interface Issue {
  number: number;
  title: string;
  body: string | null;
}

export type Step = { do: "open" | "comment" | "close"; title: string; body: string; issue?: number } | null;

/** The newest appeal the issue already told the owner about, kept in a hidden line of its text. */
const SEEN = /<!-- newest: (\d+) -->/;

const number = (n: number) => `${n} ${n === 1 ? "message is" : "messages are"} waiting for a reply`;

/** What to post, if anything. */
export function nextStep(waiting: WaitingAppeals, issue: Issue | null, tableUrl: string, now = new Date()): Step {
  if (!waiting.count) return issue ? { do: "close", title: issue.title, body: "Everything has been answered.", issue: issue.number } : null;
  const days = Math.floor((now.getTime() - new Date(waiting.oldest!).getTime()) / 864e5);
  const title = `Appeal form: ${number(waiting.count)}`;
  const body = [
    `${number(waiting.count)[0].toUpperCase()}${number(waiting.count).slice(1)}. The oldest came in ${days === 0 ? "today" : `${days} day${days === 1 ? "" : "s"} ago`}, and the site promises an answer within ${PROMISED_DAYS} working days.`,
    "",
    `Read them in the [appeals table](${tableUrl}) (only you can open it). When one is dealt with, set its \`status\` to \`accepted\` or \`rejected\`. This issue closes itself once none are open.`,
    "",
    "Please don't paste anyone's message or contact here: this repository is public.",
    "",
    `<!-- newest: ${waiting.newestId} -->`,
  ].join("\n");
  if (!issue) return { do: "open", title, body };
  const told = Number(issue.body?.match(SEEN)?.[1] ?? 0);
  // Comment only when someone new wrote in; editing the issue alone sends no email.
  return waiting.newestId! > told ? { do: "comment", title, body, issue: issue.number } : null;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const store = storeFromEnv();
  if (!store) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo, GITHUB_REPOSITORY_OWNER: owner, SUPABASE_URL: url } = process.env;
  if (!dryRun && (!token || !repo)) throw new Error("Set GITHUB_TOKEN and GITHUB_REPOSITORY, or use --dry-run.");

  const github = async <T>(path: string, method = "GET", body?: unknown): Promise<T> => {
    const response = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`GitHub answered HTTP ${response.status} to ${method} ${path}`);
    return (await response.json()) as T;
  };

  const waiting = await store.waitingAppeals();
  console.log(`${waiting.count} waiting.`);
  const issue = dryRun ? null : ((await github<Issue[]>(`/issues?labels=${LABEL}&state=open&creator=${encodeURIComponent("github-actions[bot]")}`))[0] ?? null);
  const project = new URL(url!).hostname.split(".")[0];
  const step = nextStep(waiting, issue, `https://supabase.com/dashboard/project/${project}/editor`);
  if (!step) return console.log("Nothing new to tell.");
  console.log(`${step.do}: ${step.title}`);
  if (dryRun) return;
  if (step.do === "open") {
    await github("/issues", "POST", { title: step.title, body: step.body, labels: [LABEL], ...(owner ? { assignees: [owner] } : {}) });
  } else if (step.do === "comment") {
    await github(`/issues/${step.issue}/comments`, "POST", { body: `${step.title}.` });
    // Last, so a comment that failed is tried again next time.
    await github(`/issues/${step.issue}`, "PATCH", { title: step.title, body: step.body });
  } else {
    await github(`/issues/${step.issue}/comments`, "POST", { body: step.body });
    await github(`/issues/${step.issue}`, "PATCH", { state: "closed" });
  }
}

if (process.argv[1]?.endsWith("appeals-alert.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
