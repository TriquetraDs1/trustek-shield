import { visibleText } from "../scan/checks/page.ts";

export interface Article {
  title: string;
  description: string | null;
  siteName: string | null;
  author: string | null;
  published: string | null;
  modified: string | null;
  body: string;
  /** Links in the article body that point to other sites (sources cited). */
  externalLinks: number;
}

const decode = (text: string) =>
  text.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));

const meta = (html: string, names: string[]): string | null => {
  for (const name of names) {
    const escaped = name.replace(/[.:]/g, "\\$&");
    const a = html.match(new RegExp(`<meta[^>]+(?:property|name|itemprop)\\s*=\\s*["']${escaped}["'][^>]*content\\s*=\\s*["']([^"']*)["']`, "i"));
    const b = html.match(new RegExp(`<meta[^>]+content\\s*=\\s*["']([^"']*)["'][^>]*(?:property|name|itemprop)\\s*=\\s*["']${escaped}["']`, "i"));
    const value = (a ?? b)?.[1]?.trim();
    if (value) return decode(value);
  }
  return null;
};

interface JsonLdArticle {
  "@type"?: string | string[];
  headline?: string;
  datePublished?: string;
  dateModified?: string;
  articleBody?: string;
  author?: { name?: string } | Array<{ name?: string }> | string;
  publisher?: { name?: string };
}

function jsonLdArticle(html: string): JsonLdArticle | null {
  const blocks = [...html.matchAll(/<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  for (const [, raw] of blocks) {
    try {
      const parsed = JSON.parse(raw.trim());
      const items: JsonLdArticle[] = (Array.isArray(parsed) ? parsed : parsed["@graph"] ?? [parsed]).flat();
      const article = items.find((item) => {
        const type = item?.["@type"];
        return (Array.isArray(type) ? type : [type]).some((t) => typeof t === "string" && /Article|NewsArticle|Report|BlogPosting/.test(t));
      });
      if (article) return article;
    } catch {
      // Ignore broken JSON-LD; many sites have it.
    }
  }
  return null;
}

const authorName = (author: JsonLdArticle["author"]): string | null => {
  if (!author) return null;
  if (typeof author === "string") return author;
  const list = Array.isArray(author) ? author : [author];
  const names = list.map((a) => a?.name).filter(Boolean);
  return names.length ? names.join(", ") : null;
};

/** Pull the main article out of a news page, without a browser. */
export function extractArticle(html: string, pageUrl: string): Article {
  const ld = jsonLdArticle(html);
  const title =
    meta(html, ["og:title", "twitter:title"]) ?? ld?.headline ?? decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").trim();

  // Prefer the <article> element, then all paragraphs.
  const articleHtml = html.match(/<article[\s\S]*?<\/article>/i)?.[0] ?? html;
  const paragraphs = [...articleHtml.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
    .map(([, p]) => visibleText(p))
    .filter((p) => p.length > 40);
  const body = (ld?.articleBody && ld.articleBody.length > 200 ? ld.articleBody : paragraphs.join("\n\n")).slice(0, 20000);

  const host = new URL(pageUrl).hostname.replace(/^www\./, "");
  const externalLinks = [...articleHtml.matchAll(/<a[^>]+href\s*=\s*["'](https?:\/\/[^"']+)["']/gi)]
    .map(([, href]) => {
      try {
        return new URL(href).hostname.replace(/^www\./, "");
      } catch {
        return host;
      }
    })
    .filter((h) => h !== host && !h.endsWith(`.${host}`)).length;

  return {
    title: title.replace(/\s+/g, " ").trim(),
    description: meta(html, ["og:description", "description", "twitter:description"]),
    siteName: meta(html, ["og:site_name", "application-name"]) ?? ld?.publisher?.name ?? null,
    author: meta(html, ["author", "article:author", "byl"]) ?? authorName(ld?.author),
    published: meta(html, ["article:published_time", "datePublished", "pubdate", "publish-date", "date"]) ?? ld?.datePublished ??
      html.match(/<time[^>]+datetime\s*=\s*["']([^"']+)["']/i)?.[1] ?? null,
    modified: meta(html, ["article:modified_time", "dateModified"]) ?? ld?.dateModified ?? null,
    body,
    externalLinks,
  };
}
