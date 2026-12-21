import { parse } from "tldts";
import { ESTABLISHED_OUTLETS } from "../../../supabase/functions/_shared/news/sources.ts";

const NEWS_DOMAINS = new Set(ESTABLISHED_OUTLETS.flatMap((outlet) => outlet.domains));
const NEWS_WORDS = /(news|times|express|herald|tribune|post|chronicle|samachar|khabar|patrika|bhaskar|jagran|today|live)/i;

/** True when an address looks like a news article, so Website check can suggest News check. */
export function looksLikeNews(input: string): boolean {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    return false;
  }
  const domain = parse(url.hostname).domain ?? url.hostname;
  const articlePath = url.pathname.length > 20 && (/\/(news|article|story|india|world|politics|national|city)\//i.test(url.pathname) || /\/20\d\d\/\d{1,2}\//.test(url.pathname) || /-\d{6,}(\.html?|\.cms)?$/i.test(url.pathname) || /\.cms$/i.test(url.pathname));
  if (NEWS_DOMAINS.has(domain)) return url.pathname.length > 1;
  return articlePath && NEWS_WORDS.test(domain);
}
