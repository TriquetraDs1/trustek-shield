import type { MessageReport } from "../message/types.ts";

// No green: finding nothing isn't a promise that something is safe.
const ICON = { dangerous: "🔴", suspicious: "🟠", no_red_flags: "🔵", incomplete: "⚪" } as const;
const LABEL = { dangerous: "Likely dangerous", suspicious: "Suspicious", no_red_flags: "No red flags found (not a guarantee)", incomplete: "Couldn't fully check" } as const;

/** The first message. It offers screenshots only when the bot can read them. */
export const welcome = (readsImages: boolean) => [
  `Hi! I'm Trustek Shield. Forward me any suspicious message, link, phone number${readsImages ? ", UPI ID or screenshot" : " or UPI ID"} and I'll check it for signs of a scam.`,
  "",
  "I explain what I found so you can decide. I never ask for OTPs, PINs or passwords.",
  "Lost money to a scam? Call 1930 or report at cybercrime.gov.in right away.",
].join("\n");

/** The bot's answer: verdict, three plain lines and a link to the full report. */
export function formatReply(report: MessageReport, reportUrl: string | null): string {
  const lines = [`${ICON[report.verdict]} *${LABEL[report.verdict]}*`, "", ...report.summary];
  if (report.links.length > 1) {
    lines.push("", "Links:", ...report.links.map((l) => `${ICON[l.verdict]} ${l.url.replace(/\./g, "[.]")}`));
  }
  const advisory = report.links.find((l) => l.advisory)?.advisory;
  if (advisory) lines.push("", `${advisory.text}: ${advisory.url}`);
  if (reportUrl) lines.push("", `Full report: ${reportUrl}`);
  if (report.verdict === "dangerous" || report.verdict === "suspicious") lines.push("", "Lost money? Call 1930 or report at cybercrime.gov.in.");
  return lines.join("\n").slice(0, 3900);
}
