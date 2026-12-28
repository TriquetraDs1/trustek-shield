/**
 * The Data Commons ClaimReview feed: every fact-check published with ClaimReview markup
 * (about 100,000, from fact-checkers worldwide, many Indian). Licensed CC BY by Data Commons;
 * credit "Data Commons ClaimReview feed" wherever the archive's matches are shown.
 * https://datacommons.org/factcheck/download
 */
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync } from "node:fs";
import { dirname } from "node:path";
import { Readable } from "node:stream";
import { pipeline as pipe } from "node:stream/promises";
import { normalizeRating } from "../../supabase/functions/_shared/news/factcheck.ts";
import type { StoredFactCheck } from "../../supabase/functions/_shared/store.ts";

export const FEED_URL = "https://storage.googleapis.com/datacommons-feeds/claimreview/latest/data.json";

export interface FeedClaim extends StoredFactCheck {
  /** Where the claim was seen (the social post or page fact-checked). */
  appearances: string[];
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (Array.isArray(v) ? obj(v[0]) : v && typeof v === "object" ? (v as Json) : {});
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** "en", "hi" or "other". gte-small (used for matching) only understands English. */
const EN_WORDS = new Set("the a an of to in on is are was were and for with that this has have from by as it be not his her their after video shows claim".split(" "));

export function detectLanguage(text: string): "en" | "hi" | "other" {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (!letters.length) return "other";
  const devanagari = letters.filter((c) => /[\u0900-\u097F]/.test(c)).length;
  if (devanagari / letters.length > 0.3) return "hi";
  if (letters.filter((c) => /[a-z]/i.test(c)).length / letters.length < 0.9) return "other";
  // Latin script isn't enough (French, Somali, Indonesian...): look for common English words.
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  const english = words.filter((w) => EN_WORDS.has(w)).length;
  return english >= 1 && english / words.length >= 0.08 ? "en" : "other";
}

const date = (v: string) => (/^\d{4}-\d{2}-\d{2}/.test(v) && v.slice(0, 4) >= "2000" && v.slice(0, 4) <= String(new Date().getFullYear()) ? v.slice(0, 10) : null);

export function parseFeed(feed: unknown): FeedClaim[] {
  const out = new Map<string, FeedClaim>();
  for (const element of (obj(feed).dataFeedElement as unknown[]) ?? []) {
    for (const raw of (obj(element).item as unknown[]) ?? []) {
      const item = obj(raw);
      const url = str(item.url);
      const claim = str(item.claimReviewed).replace(/\s+/g, " ");
      if (!/^https?:\/\//.test(url) || claim.length < 15) continue;
      const author = obj(item.author);
      const rating = obj(item.reviewRating);
      const ratingText = str(rating.alternateName) || str(rating.name);
      const reviewed = obj(item.itemReviewed);
      const appearances = (Array.isArray(reviewed.appearance) ? reviewed.appearance : [reviewed.appearance])
        .map((a) => str(obj(a).url))
        .filter((u) => /^https?:\/\//.test(u));
      let site: string | null = null;
      try {
        site = new URL(str(author.url) || url).hostname.replace(/^www\./, "");
      } catch {
        // keep null
      }
      out.set(url, {
        claim: claim.slice(0, 1000),
        claimant: str(obj(reviewed.author).name) || null,
        publisher: str(author.name) || site || "Fact-checker",
        publisher_site: site,
        url,
        title: null,
        rating: normalizeRating(ratingText),
        rating_text: ratingText.slice(0, 200),
        review_date: date(str(item.datePublished)),
        language: detectLanguage(claim),
        appearances,
      });
    }
  }
  return [...out.values()];
}

/**
 * The objects inside the feed's one long list, one at a time. The whole file passed 512 MB in
 * December 2026, which is more than Node can hold as one string.
 */
export async function* feedElements(chunks: AsyncIterable<Buffer> | Iterable<Buffer>): AsyncGenerator<unknown> {
  const [QUOTE, BACKSLASH, OPEN, CLOSE] = [34, 92, 123, 125];
  let depth = 0;
  let inString = false;
  let escaped = false;
  let kept: Buffer[] = [];
  for await (const chunk of chunks) {
    // Depth 1 is the feed itself, so each object that opens at depth 1 is one element.
    let start = depth >= 2 ? 0 : -1;
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (c === BACKSLASH) escaped = true;
        else if (c === QUOTE) inString = false;
      } else if (c === QUOTE) inString = true;
      else if (c === OPEN) {
        if (++depth === 2) start = i;
      } else if (c === CLOSE && depth-- === 2) {
        kept.push(chunk.subarray(start, i + 1));
        yield JSON.parse(Buffer.concat(kept).toString("utf8"));
        kept = [];
        start = -1;
      }
    }
    if (start >= 0) kept.push(Buffer.from(chunk.subarray(start)));
  }
  if (depth !== 0) throw new Error("The ClaimReview feed is cut short.");
}

/** Reads the feed from a local copy, downloading it first if needed (1.5 GB in December 2026). */
export async function loadFeed(path = "eval-results/claimreview.json"): Promise<FeedClaim[]> {
  if (!existsSync(path)) {
    mkdirSync(dirname(path) || ".", { recursive: true });
    const response = await fetch(FEED_URL, { signal: AbortSignal.timeout(600_000) });
    if (!response.ok || !response.body) throw new Error(`ClaimReview feed: HTTP ${response.status}`);
    // Under another name until it's complete, so a broken download is never read as the feed.
    await pipe(Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(`${path}.part`));
    renameSync(`${path}.part`, path);
  }
  const claims = new Map<string, FeedClaim>();
  for await (const element of feedElements(createReadStream(path, { highWaterMark: 1 << 20 }))) {
    for (const claim of parseFeed({ dataFeedElement: [element] })) claims.set(claim.url, claim);
  }
  return [...claims.values()];
}

/**
 * gte-small embeddings in Node, the same model Supabase Edge Functions use, so vectors made here
 * match the ones News check makes at request time. Downloads the model (about 70 MB) on first use.
 */
export async function nodeEmbedder(): Promise<(texts: string[]) => Promise<number[][]>> {
  const name = "@huggingface/transformers";
  const { pipeline } = (await import(name)) as { pipeline: (task: string, model: string) => Promise<(t: string[], o: object) => Promise<{ tolist(): number[][] }>> };
  const extract = await pipeline("feature-extraction", "Supabase/gte-small");
  return async (texts) => (await extract(texts, { pooling: "mean", normalize: true })).tolist();
}
