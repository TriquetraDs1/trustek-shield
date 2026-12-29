import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { tools } from "../../src/lib/tools.ts";

export interface Page {
  path: string;
  title: string;
  description?: string;
  /** Pages made for one person, which search engines shouldn't list. */
  hidden?: boolean;
}

/**
 * Every address the site has. The build writes a file for each, so that Cloudflare answers with the page's
 * own title, and with "404 not found" for any address that isn't here. A new route in App.tsx needs a line
 * here too: src/test/pages.test.ts checks that.
 */
export const PAGES: Page[] = [
  ...tools.map((tool) => ({ path: `/tools/${tool.slug}`, title: tool.title, description: tool.description })),
  { path: "/simple", title: "Is this a scam?", description: "Paste a link, a message, a phone number or a UPI ID and get one clear answer, in English or Hindi." },
  { path: "/check", title: "Website check", description: "Check a link before you log in or pay." },
  { path: "/alerts", title: "Scam alerts", description: "What people in India checked with Trustek this week, and new scam sites we found." },
  { path: "/scams", title: "Scams going around in India", description: "How each scam works and what to do, with the news reports and official warnings behind it." },
  { path: "/about", title: "About" },
  { path: "/how-we-check", title: "How we check", description: "What each check reads, where the evidence comes from, and what it can't tell you." },
  { path: "/accuracy", title: "Accuracy", description: "How often Trustek is right and wrong, measured on real sites and real scams." },
  { path: "/privacy", title: "Privacy policy" },
  { path: "/terms", title: "Terms of use" },
  { path: "/security", title: "Security" },
  { path: "/developers", title: "API and badge" },
  { path: "/appeal", title: "Appeal a result", description: "Was your site flagged wrongly? Ask us to look again." },
  { path: "/report-number", title: "Report a scam number", description: "Report a phone number or UPI ID used in a scam, to warn the next person who checks it." },
  { path: "/business", title: "For businesses", description: "Register your domain and get an email when somebody registers a copy of its name." },
  { path: "/dashboard", title: "What do you want to check?", hidden: true },
  { path: "/r", title: "Shared report", description: "Someone shared the result of a scam check with you.", hidden: true },
  { path: "/saved", title: "Your earlier check", hidden: true },
];

const NOT_FOUND: Page = { path: "/404", title: "Page not found", hidden: true };
const DEFAULT_SITE = "https://trustek-shield.pages.dev";

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** The home page's HTML with another page's title, description and address. Exported for tests. */
export function pageHtml(home: string, page: Page, site: string): string {
  const title = `${page.title} | Trustek Shield`;
  const set = (html: string, attribute: string, name: string, value: string) =>
    html.replace(new RegExp(`(<meta ${attribute}="${name}" content=")[^"]*(")`), (_, before: string, after: string) => before + escape(value) + after);
  let html = home.replace(/<title>.*?<\/title>/s, `<title>${escape(title)}</title>`);
  html = set(set(html, "property", "og:title", title), "name", "twitter:title", title);
  if (page.description) {
    for (const [attribute, name] of [["name", "description"], ["property", "og:description"], ["name", "twitter:description"]]) html = set(html, attribute, name, page.description);
  }
  // One address can't stand for every shared report, so those pages don't name one.
  return page.hidden
    ? html.replace(/\s*<meta property="og:url"[^>]*>/, "").replace("</title>", `</title>\n    <meta name="robots" content="noindex" />`)
    : set(html, "property", "og:url", site + page.path);
}

/** Writes the page files after a build. Cloudflare serves /about from about.html, and 404.html for anything unknown. */
export function pageFiles(siteUrl?: string): Plugin {
  const site = (siteUrl || DEFAULT_SITE).replace(/\/$/, "");
  let out = "dist";
  return {
    name: "trustek-pages",
    apply: "build",
    configResolved: (config) => void (out = path.resolve(config.root, config.build.outDir)),
    transformIndexHtml: (html) => html.split(DEFAULT_SITE).join(site),
    closeBundle() {
      const home = fs.readFileSync(path.join(out, "index.html"), "utf8");
      for (const page of [...PAGES, NOT_FOUND]) {
        const file = path.join(out, `${page.path.slice(1)}.html`);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, pageHtml(home, page, site));
      }
    },
  };
}
