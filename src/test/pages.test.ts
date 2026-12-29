import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { PAGES, pageHtml } from "../../scripts/site/pages.ts";
import { tools } from "../lib/tools.ts";

const home = fs.readFileSync("index.html", "utf8");

describe("page files", () => {
  it("has a file or a redirect for every route in the app, so none answers 404", () => {
    const routes = [...fs.readFileSync("src/App.tsx", "utf8").matchAll(/<Route path="([^"]+)"/g)].map((m) => m[1]).filter((r) => r !== "/" && r !== "*");
    const redirects = [...fs.readFileSync("public/_redirects", "utf8").matchAll(/^(\/\S+) (\/\S+) (\d+)/gm)];
    const served = new Set(PAGES.map((p) => p.path));
    expect(routes.length).toBeGreaterThan(15);
    for (const route of routes) {
      if (route === "/tools/:slug") expect(tools.every((t) => served.has(`/tools/${t.slug}`))).toBe(true);
      else if (route.includes(":")) expect(redirects.some(([, from, to, status]) => from === route.replace(/:.*/, "*") && served.has(to) && status === "200"), route).toBe(true);
      else expect(served.has(route) || redirects.some(([, from]) => from === route), route).toBe(true);
    }
  });

  it("gives each page its own title, description and address", () => {
    const html = pageHtml(home, { path: "/scams", title: "Scams \"here\"", description: "How <they> work" }, "https://example.org");
    expect(html).toContain("<title>Scams &quot;here&quot; | Trustek Shield</title>");
    expect(html).toContain('<meta name="description" content="How &lt;they> work"');
    expect(html).toContain('<meta property="og:url" content="https://example.org/scams"');
    expect(html).toContain("preview.png");
  });

  it("keeps shared reports out of search engines and names no single address for them", () => {
    const html = pageHtml(home, { path: "/r", title: "Shared report", hidden: true }, "https://example.org");
    expect(html).toContain('name="robots" content="noindex"');
    expect(html).not.toContain("og:url");
  });
});
