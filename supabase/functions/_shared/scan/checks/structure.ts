import type { ParsedTarget } from "../url.ts";
import type { Signal } from "../types.ts";
import { isPrivateIp } from "../net.ts";

/** TLDs with unusually high abuse rates in public phishing and spam reports. */
const RISKY_TLDS = new Set([
  "zip", "mov", "xyz", "top", "icu", "click", "link", "live", "shop", "online", "site", "website", "buzz",
  "rest", "cfd", "sbs", "lol", "monster", "quest", "cyou", "bond", "tk", "ml", "ga", "cf", "gq", "work", "support",
]);

export const SHORTENERS = new Set([
  "bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "buff.ly", "cutt.ly", "rebrand.ly", "shorturl.at",
  "rb.gy", "tiny.cc", "s.id", "t.ly", "bit.do", "lnkd.in", "shorte.st",
]);

/** Checks you can make from the address alone, before contacting anything. */
export function structureSignals(target: ParsedTarget): Signal[] {
  const signals: Signal[] = [];
  const { url, hostname } = target;
  const add = (signal: Omit<Signal, "category">) => signals.push({ category: "address", ...signal });

  if (target.platform) {
    add({
      id: "shared-hosting",
      label: "Free hosting or form builder",
      status: "warning",
      weight: 15,
      summary: `This is a page on ${target.platform}, where anyone can publish for free. Scammers use these because the platform's good reputation rubs off on them.`,
      details: { platform: target.platform },
    });
    const word = target.siteLabel?.match(/log-?in|sign-?in|verif(y|ication)|account|recover|kyc|wallet|unlock|suspend/i)?.[0];
    if (word) {
      add({
        id: "hosted-account-page",
        label: "Account page on free hosting",
        status: "info",
        weight: 15,
        summary: `The page calls itself "${target.siteLabel}". Real companies don't ask you to log in or verify an account on free hosting.`,
      });
    }
  }
  if (target.isIp) {
    add({ id: "ip-address", label: "Raw IP address", status: "warning", weight: 20, summary: "The link uses a bare IP address instead of a domain name. Real businesses almost never do this." });
  }
  if (target.isIp && isPrivateIp(hostname.replace(/^\[|\]$/g, ""))) {
    add({
      id: "private-address",
      label: "Private or internal address",
      status: "danger",
      weight: 40,
      summary: "This link points to a private, internal or reserved network address. A real public website never uses one, and links like this are used to probe home routers and company networks.",
    });
  }
  if (url.username || url.password || url.href.includes("@")) {
    const atIndex = url.href.indexOf("@");
    if (url.username || (atIndex > -1 && atIndex < url.href.indexOf(hostname) + hostname.length)) {
      add({ id: "at-sign", label: "Hidden destination", status: "danger", weight: 40, summary: `The text before "@" is ignored by browsers; this link really goes to ${hostname}.` });
    }
  }
  if (hostname.split(".").some((label) => label.startsWith("xn--"))) {
    add({ id: "punycode", label: "International characters", status: "warning", weight: 20, summary: "The domain uses international characters (punycode), which can make a fake domain look identical to a real one." });
  }
  const depth = target.subdomain ? target.subdomain.split(".").length : 0;
  if (depth >= 3) {
    add({ id: "deep-subdomain", label: "Many subdomains", status: "warning", weight: 10, summary: `The address has ${depth} levels of subdomain, a trick to push the real domain (${target.registrableDomain}) out of view.` });
  }
  if (url.href.length > 200) {
    add({ id: "long-url", label: "Very long link", status: "info", weight: 3, summary: `The link is ${url.href.length} characters long, which can hide where it really goes.` });
  }
  if (target.publicSuffix && RISKY_TLDS.has(target.publicSuffix.split(".").pop()!)) {
    add({ id: "risky-tld", label: "Domain ending", status: "info", weight: 5, summary: `".${target.publicSuffix}" domains are cheap and often used for scams. Not a problem on its own.` });
  }
  if (target.registrableDomain && SHORTENERS.has(target.registrableDomain)) {
    add({ id: "shortener", label: "Link shortener", status: "info", summary: "This is a link shortener. The report follows it to the real destination." });
  }
  if (url.protocol === "http:") {
    add({ id: "no-https", label: "Not encrypted", status: "warning", weight: 10, summary: "The link uses http, so anything you type can be read by others on the network." });
  }
  if (url.port && !["80", "443"].includes(url.port)) {
    add({ id: "odd-port", label: "Unusual port", status: "warning", weight: 10, summary: `The link uses port ${url.port}, which normal websites don't use.` });
  }
  return signals;
}
