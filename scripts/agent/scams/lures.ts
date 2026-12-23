import { runMessageCheck } from "../../../supabase/functions/_shared/message/index.ts";
import type { LureResult } from "./judge.ts";

/** Try quoted scam messages on Trustek's own Message check, offline: only the wording is judged. */
export async function tryLures(lures: string[]): Promise<LureResult> {
  const offline = () => Promise.reject(new Error("offline"));
  let caught = 0;
  for (const lure of lures) {
    const report = await runMessageCheck(lure, {}, { fetch: offline });
    if (report.verdict === "dangerous" || report.verdict === "suspicious") caught++;
  }
  return { tried: lures.length, caught };
}
