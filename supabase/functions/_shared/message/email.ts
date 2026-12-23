import { parse } from "tldts";
import { BRANDS } from "../scan/brands.ts";
import { findLookalike, isOfficial } from "../scan/checks/lookalike.ts";
import { parseTarget } from "../scan/url.ts";
import type { Signal } from "../scan/types.ts";

export interface ParsedEmail {
  headers: Map<string, string[]>;
  body: string;
  hasHeaders: boolean;
}

/** Split a pasted email ("Show original" in Gmail) into headers and body. Plain text without headers is all body. */
export function parseEmail(raw: string): ParsedEmail {
  const text = raw.replace(/\r\n/g, "\n");
  const headers = new Map<string, string[]>();
  const split = text.search(/\n\s*\n/);
  const head = split > 0 ? text.slice(0, split) : text;
  const looksLikeHeaders = /^(from|received|return-path|delivered-to|mime-version|message-id|date|to|subject|authentication-results):/im.test(head) && /^from:/im.test(head);
  if (!looksLikeHeaders) return { headers, body: text, hasHeaders: false };
  const unfolded = head.replace(/\n[ \t]+/g, " ");
  for (const line of unfolded.split("\n")) {
    const m = line.match(/^([A-Za-z0-9-]+):\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    headers.set(key, [...(headers.get(key) ?? []), m[2].trim()]);
  }
  return { headers, body: split > 0 ? text.slice(split).trim() : "", hasHeaders: true };
}

/** "Name <user@domain>" -> { name, address, domain } */
export function parseAddress(value: string | undefined): { name: string; address: string; domain: string } | null {
  if (!value) return null;
  const angle = value.match(/^(.*?)<([^>]+)>/);
  const address = (angle ? angle[2] : value).trim().toLowerCase();
  const at = address.lastIndexOf("@");
  if (at < 1) return null;
  const name = (angle ? angle[1] : "").replace(/["']/g, "").trim();
  return { name, address, domain: address.slice(at + 1) };
}

const FREE_MAIL = new Set(["gmail.com", "googlemail.com", "yahoo.com", "yahoo.in", "yahoo.co.in", "outlook.com", "hotmail.com", "live.com", "rediffmail.com", "protonmail.com", "proton.me", "aol.com", "icloud.com", "zoho.com", "yandex.com", "mail.com", "gmx.com"]);
const ORG_WORDS = /\b(bank|support|security|team|customer|care|service|helpdesk|official|department|govt|government|income tax|police|account|billing|hr|recruit\w*|payroll|refund|courier|delivery)\b/i;

const domainOf = (host: string) => parse(host).domain ?? host;

/** Sender checks from the email's headers. */
export function emailHeaderSignals(email: ParsedEmail): Signal[] {
  const base = { category: "address" as const };
  if (!email.hasHeaders) {
    return [{
      ...base,
      id: "email-headers",
      label: "Sender checks",
      status: "info",
      summary: "Only the email text was pasted, so the sender couldn't be checked. For a full check, paste the whole email with its headers (Gmail: ⋮ menu → Show original → Copy to clipboard).",
    }];
  }
  const signals: Signal[] = [];
  const from = parseAddress(email.headers.get("from")?.[0]);
  const replyTo = parseAddress(email.headers.get("reply-to")?.[0]);
  const returnPath = parseAddress(email.headers.get("return-path")?.[0]);
  const auth = (email.headers.get("authentication-results") ?? []).join(" ; ").toLowerCase();

  // SPF, DKIM and DMARC: did the sending server prove it is allowed to send for this domain?
  const result = (name: string) => auth.match(new RegExp(`\\b${name}=(\\w+)`))?.[1] ?? null;
  const spf = result("spf") ?? email.headers.get("received-spf")?.[0]?.split(/\s/)[0]?.toLowerCase() ?? null;
  const dkim = result("dkim");
  const dmarc = result("dmarc");
  const failed = [["SPF", spf], ["DKIM", dkim], ["DMARC", dmarc]].filter(([, v]) => v && /fail|softfail|permerror/.test(v)).map(([k]) => k as string);
  if (failed.length) {
    signals.push({ ...base, id: "email-auth", label: "Sender verification", status: "danger", weight: failed.includes("DMARC") ? 70 : 45, summary: `The email failed ${failed.join(" and ")}: the server that sent it isn't allowed to send for ${from?.domain ?? "that domain"}. The sender is probably forged.`, details: { spf, dkim, dmarc } });
  } else if (dmarc === "pass" || (spf === "pass" && dkim === "pass")) {
    signals.push({ ...base, id: "email-auth", label: "Sender verification", status: "ok", summary: `The email really came from ${from?.domain ?? "the sender's domain"} (it passed ${[spf === "pass" && "SPF", dkim === "pass" && "DKIM", dmarc === "pass" && "DMARC"].filter(Boolean).join(", ")}). That doesn't make the domain itself trustworthy.`, details: { spf, dkim, dmarc } });
  } else {
    signals.push({ ...base, id: "email-auth", label: "Sender verification", status: "info", summary: "No sender verification results in the headers. Paste the full original email to check them.", details: { spf, dkim, dmarc } });
  }

  if (from) {
    const fromDomain = domainOf(from.domain);
    const brand = BRANDS.find((b) => new RegExp(`\\b${b.keyword}\\b`, "i").test(from.name) || from.name.toLowerCase().includes(b.name.toLowerCase()));
    if (brand && !brand.domains.some((d) => fromDomain === d || from.domain.endsWith(`.${d}`))) {
      signals.push({ ...base, id: "email-brand-mismatch", label: "Name doesn't match the address", status: "danger", weight: 60, summary: `The sender's name says "${from.name}", but the address is ${from.address}. ${brand.name} sends email from ${brand.domains[0]}.`, details: { from: `${from.name} <${from.address}>` } });
    } else if (FREE_MAIL.has(fromDomain) && ORG_WORDS.test(from.name)) {
      signals.push({ ...base, id: "email-free-mail", label: "Company name on a free mailbox", status: "warning", weight: 35, summary: `"${from.name}" writes from a free ${fromDomain} address. Banks, government offices and real employers use their own domain.`, details: { from: from.address } });
    }
    try {
      const target = parseTarget(from.domain);
      const lookalike = findLookalike(target);
      if (lookalike && !isOfficial(target.registrableDomain)) {
        signals.push({ ...base, id: "email-lookalike", label: "Lookalike sender domain", status: lookalike.severity === "danger" ? "danger" : "warning", weight: lookalike.severity === "danger" ? 60 : 25, summary: `The sender's domain ${from.domain} imitates ${lookalike.brand.name}. ${lookalike.reason}` });
      }
    } catch {
      // Not a valid domain; the auth checks already cover this.
    }
    if (replyTo && domainOf(replyTo.domain) !== fromDomain) {
      signals.push({ ...base, id: "email-reply-to", label: "Replies go somewhere else", status: "warning", weight: 25, summary: `If you reply, it goes to ${replyTo.address}, not to ${from.address}. Scammers do this to receive answers at their own mailbox.`, details: { from: from.address, replyTo: replyTo.address } });
    }
    if (returnPath && domainOf(returnPath.domain) !== fromDomain && !signals.some((s) => s.id === "email-auth" && s.status === "ok")) {
      signals.push({ ...base, id: "email-return-path", label: "Sent through another domain", status: "info", summary: `The email was sent through ${returnPath.domain}. Mailing services do this legitimately, but it's worth knowing.`, details: { returnPath: returnPath.address } });
    }
  }
  return signals;
}
