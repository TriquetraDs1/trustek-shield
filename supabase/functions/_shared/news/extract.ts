import { decodeEntities as decode, visibleText } from "../scan/checks/page.ts";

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

/**
 * Every <meta> tag's name and content, read in one pass. No pattern here may run on past the next "<":
 * a hostile page of unclosed tags would otherwise keep the check busy for minutes.
 */
function metaTags(html: string): Map<string, string> {
  const tags = new Map<string, string>();
  for (const [tag] of html.matchAll(/<meta\b[^<>]{1,3000}>/gi)) {
    const name = tag.match(/\b(?:property|name|itemprop)\s*=\s*["']([^"']{1,80})["']/i)?.[1].toLowerCase();
    const content = (tag.match(/\bcontent\s*=\s*"([^"]*)"/i) ?? tag.match(/\bcontent\s*=\s*'([^']*)'/i))?.[1].trim();
    if (name && content && !tags.has(name)) tags.set(name, decode(content));
  }
  return tags;
}

const meta = (tags: Map<string, string>, names: string[]): string | null => {
  const name = names.find((n) => tags.has(n.toLowerCase()));
  return name ? tags.get(name.toLowerCase())! : null;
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
  const blocks = html.split(/<script\b[^<>]{1,300}application\/ld\+json[^<>]{0,300}>/i).slice(1, 20);
  for (const block of blocks) {
    const raw = block.slice(0, Math.max(0, block.search(/<\/script>/i)));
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

const SECTION = /^(news|latest(-news)?|top-(news|stories)|india|national|world|international|states?|cities|city|business|economy|markets?|sports?|cricket|entertainment|bollywood|movies|technology|tech|science|health|education|lifestyle|politics|elections?|opinion|videos?|photos?|hindi|english|trending|viral|[a-z]+-news)$/i;

/** Whether a page is a site's front page or a section ("/news/national/"), which lists many stories and tells none. */
export function isFrontPage(article: Article, pageUrl: string): boolean {
  const parts = new URL(pageUrl).pathname.split("/").filter(Boolean);
  if (!parts.length || /^(index|home)(\.\w+)?$/i.test(parts[parts.length - 1])) return true;
  return !article.published && parts.every((part) => SECTION.test(part));
}

/** The headline as most outlets write it into the address: ".../man-arrested-for-fake-kyc-calls-7712345". */
export function headlineFromAddress(pageUrl: string): string | null {
  const parts = new URL(pageUrl).pathname.split("/").map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  });
  const words = parts
    .map((part) => part.replace(/\.\w{2,5}$/, "").split(/[-_]+/).filter((w) => w && !/^(\d{5,}|[a-z]*\d[a-z\d]{5,}|articleshow|amp|html?)$/i.test(w)))
    .sort((a, b) => b.length - a.length)[0];
  // Short ones are section names ("india-news"), not headlines.
  if (words.filter((w) => /\p{L}{3}/u.test(w)).length < 5) return null;
  const text = words.join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A headline of another story placed between the paragraphs: Most Words Capitalised, and no full stop. */
function otherHeadline(paragraph: string): boolean {
  if (paragraph.length > 250 || /[.!?।"”’')…]$/.test(paragraph)) return false;
  const words = paragraph.match(/[A-Za-z][\w'’-]*/g) ?? [];
  return words.length >= 6 && words.filter((w) => /^[A-Z]/.test(w)).length >= words.length * 0.7;
}

/** Article text a site published without its line breaks: "…Prithviraj SukumaranThe yatra was suspended." */
function spaced(text: string): string {
  return text
    .replace(/(\p{Ll}[.!?]["”]?)(?=["“]?\p{Lu})/gu, "$1 ")
    .replace(/(\p{Ll})(?=(The|A|An|In|On|At|It|He|She|They|This|As|After|While|Earlier|Meanwhile|According) )/gu, "$1\n")
    .split(/(?<=[.!?]["”]?) +|\n+/)
    .filter((part) => !otherHeadline(part.trim()))
    .join(" ");
}

/** The first <article> element, or the whole page without one. */
function articlePart(html: string): string {
  const start = html.search(/<article\b/i);
  const length = start < 0 ? -1 : html.slice(start).search(/<\/article>/i);
  return length < 0 ? html : html.slice(start, start + length);
}

/** Pull the main article out of a news page, without a browser. */
export function extractArticle(html: string, pageUrl: string): Article {
  const ld = jsonLdArticle(html);
  const tags = metaTags(html);
  const title =
    meta(tags, ["og:title", "twitter:title"]) ?? (ld?.headline && decode(ld.headline)) ?? decode(html.match(/<title[^<>]{0,200}>([^<]{0,1000})<\/title>/i)?.[1] ?? "").trim();

  // Prefer the <article> element, then all paragraphs.
  const articleHtml = articlePart(html);
  // Cut at each <p> instead of searching for its end, so a page of unclosed tags can't slow the check down.
  const paragraphs = articleHtml
    .split(/<p(?=[\s>])[^<>]{0,1000}>/i)
    .slice(1)
    .flatMap((part) => {
      const end = part.search(/<\/p>/i);
      return end < 0 ? [] : [visibleText(part.slice(0, end))];
    })
    .filter((p) => p.length > 40 && !otherHeadline(p));
  const body = (ld?.articleBody && ld.articleBody.length > 200 ? spaced(decode(ld.articleBody)) : paragraphs.join("\n\n")).slice(0, 20000);

  const host = new URL(pageUrl).hostname.replace(/^www\./, "");
  const externalLinks = [...articleHtml.matchAll(/<a\b[^<>]{1,500}?href\s*=\s*["'](https?:\/\/[^"'<>]{1,1000})["']/gi)]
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
    description: meta(tags, ["og:description", "description", "twitter:description"]),
    siteName: meta(tags, ["og:site_name", "application-name"]) ?? ld?.publisher?.name ?? null,
    author: meta(tags, ["author", "article:author", "byl"]) ?? authorName(ld?.author),
    published: meta(tags, ["article:published_time", "datePublished", "pubdate", "publish-date", "date"]) ?? ld?.datePublished ??
      html.match(/<time\b[^<>]{1,500}?datetime\s*=\s*["']([^"']{1,60})["']/i)?.[1] ?? null,
    modified: meta(tags, ["article:modified_time", "dateModified"]) ?? ld?.dateModified ?? null,
    body,
    externalLinks,
  };
}
