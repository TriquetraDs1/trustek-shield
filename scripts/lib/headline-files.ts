/** GDELT's article files: one small file for most minutes, listing the articles it saw with their titles. */
import { gunzipSync } from "node:zlib";
import { toHeadline, type FeedArticle, type Headline } from "../../supabase/functions/_shared/news/headlines.ts";

const FILES = "https://storage.googleapis.com/data.gdeltproject.org/gdeltv3/gal";
export const MINUTE = 60e3;

/** The headlines worth keeping from one minute's file. Most minutes have no file. */
export async function readMinute(time: number): Promise<Headline[]> {
  const stamp = new Date(time).toISOString().slice(0, 16).replace(/\D/g, "");
  const response = await fetch(`${FILES}/${stamp}00.gal.json.gz`, { signal: AbortSignal.timeout(60000) });
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${stamp}`);
  const lines = gunzipSync(Buffer.from(await response.arrayBuffer())).toString("utf8").split("\n");
  return lines.flatMap((line) => {
    try {
      const row = toHeadline(JSON.parse(line) as FeedArticle);
      // A few articles carry a date in the future, which would make the next run think it is up to date.
      return row ? { ...row, seen: new Date(Math.min(time, new Date(row.seen).getTime() || time)).toISOString() } : [];
    } catch {
      return []; // blank or cut-off line
    }
  });
}

/** Every minute of the last `days` days, oldest first. */
export function minutesBack(days: number): number[] {
  const now = Math.floor(Date.now() / MINUTE) * MINUTE;
  return Array.from({ length: days * 1440 }, (_, i) => now - (days * 1440 - i) * MINUTE);
}
