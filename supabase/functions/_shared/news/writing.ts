import type { Signal } from "../scan/types.ts";
import type { Article } from "./extract.ts";

const CLICKBAIT = /\b(you won'?t believe|shocking|shocked|jaw[- ]dropping|mind[- ]blowing|what happened next|exposed|the truth about|they don'?t want you to know|goes viral|must watch|must read|breaking!!|100% (true|proof)|share (this )?before (it'?s )?(deleted|removed))\b/i;
const EMOTIONAL = /\b(outrage|outrageous|disgusting|horrific|horrifying|terrifying|evil|traitor|anti-national|destroy(ed|s)?|slams|blasts|bombshell|catastroph\w*|scandal(ous)?|betray\w*|shame(ful)?|panic|miracle|cure[sd]?)\b/gi;
const CHAIN_MESSAGE = /\b(forwarded as received|forward(ed)? many times|share with (all|everyone|maximum)|send (this )?to (all|10|everyone)|please share|viral karo|share karein|sabko bhejo|must forward)\b/i;
const VAGUE_SOURCES = /\b(sources say|according to sources|reportedly|it is being said|people are saying|insiders claim|unnamed (official|source)s?|experts say)\b/gi;

// Hindi equivalents. JavaScript's \b doesn't work around Devanagari, so these match plain substrings.
const CLICKBAIT_HI = /(चौंकाने वाला|चौंक जाएंगे|बड़ा खुलासा|सच्चाई जानकर|देखकर हैरान|होश उड़ा|वायरल हो रहा|जरूर देखें|ज़रूर देखें|100% सच)/;
const EMOTIONAL_HI = /(देशद्रोही|गद्दार|शर्मनाक|भयानक|खौफनाक|साजिश|षड्यंत्र|तबाही|चमत्कार|घिनौना)/g;
const CHAIN_HI = /(आगे भेजें|आगे फॉरवर्ड करें|सबको भेजें|सभी को भेजें|शेयर करें|ज्यादा से ज्यादा शेयर|ग्रुप में भेजें|डिलीट होने से पहले)/;
const VAGUE_HI = /(सूत्रों के अनुसार|सूत्रों के मुताबिक|बताया जा रहा है|कहा जा रहा है)/g;

const DAY = 86400000;

/** Signals from how the story is written and dated. */
export function writingSignals(article: Article, now: Date, isWebPage: boolean): Signal[] {
  const signals: Signal[] = [];
  const add = (signal: Omit<Signal, "category">) => signals.push({ category: "content", ...signal });
  const all = `${article.title}\n${article.body}`;

  const letters = article.title.replace(/[^A-Za-z]/g, "");
  const capsRatio = letters.length > 15 ? letters.replace(/[^A-Z]/g, "").length / letters.length : 0;
  const clickbait = article.title.match(CLICKBAIT)?.[0] ?? article.title.match(CLICKBAIT_HI)?.[0] ?? (capsRatio > 0.6 ? "headline in capitals" : /[!?]{2,}/.test(article.title) ? "!!/?? in headline" : null);
  if (clickbait) {
    add({ id: "clickbait", label: "Clickbait headline", status: "warning", weight: 15, summary: `The headline uses clickbait ("${clickbait}"), which serious outlets avoid.` });
  }

  const emotional = [...new Set([...(all.match(EMOTIONAL) ?? []), ...(all.match(EMOTIONAL_HI) ?? [])].map((w) => w.toLowerCase()))];
  const words = all.split(/\s+/).length;
  if (emotional.length >= 3 || (words < 300 && emotional.length >= 2)) {
    add({ id: "emotional", label: "Emotional language", status: "info", weight: 8, summary: `Uses charged words (${emotional.slice(0, 5).join(", ")}). Stories written to make you angry or scared spread fastest, whether or not they're true.` });
  }

  const chain = all.match(CHAIN_MESSAGE)?.[0] ?? all.match(CHAIN_HI)?.[0];
  if (chain) {
    add({ id: "chain-message", label: "Chain-message wording", status: "warning", weight: 20, summary: `Asks to be forwarded ("${chain}"). Real news doesn't ask you to spread it.` });
  }

  const vague = [...(all.match(VAGUE_SOURCES) ?? []), ...(all.match(VAGUE_HI) ?? [])];
  if (vague.length >= 2) {
    add({ id: "vague-sources", label: "Unnamed sources", status: "info", weight: 5, summary: `Relies on unnamed sources ("${vague[0]}"${vague.length > 1 ? ` and ${vague.length - 1} more` : ""}).` });
  }

  if (isWebPage) {
    const missing = [!article.author && "author", !article.published && "publish date"].filter(Boolean) as string[];
    if (missing.length) {
      add({ id: "byline", label: "Author and date", status: missing.length === 2 ? "warning" : "info", weight: missing.length === 2 ? 10 : 3, summary: `No ${missing.join(" or ")} on the page. Accountable outlets say who wrote a story and when.` });
    } else {
      add({ id: "byline", label: "Author and date", status: "ok", summary: `By ${article.author}, published ${article.published!.slice(0, 10)}.` });
    }

    if (article.published) {
      const ageDays = Math.floor((now.getTime() - new Date(article.published).getTime()) / DAY);
      if (ageDays > 365) {
        add({ id: "old-story", label: "Old story", status: "warning", weight: 15, summary: `Published ${Math.floor(ageDays / 365)} year${ageDays >= 730 ? "s" : ""} ago (${article.published.slice(0, 10)}). Old stories are often shared again as if they were new.` });
      }
    }

    if (article.body.length > 1500 && article.externalLinks === 0) {
      add({ id: "no-sources", label: "Sources cited", status: "info", weight: 3, summary: "The article doesn't link to any outside source, document or data." });
    }
  }

  if (article.body.length < 200 && !isWebPage) {
    add({ id: "short-text", label: "Very little to check", status: "info", summary: "The text is short, so these checks have less to go on." });
  }
  return signals;
}
