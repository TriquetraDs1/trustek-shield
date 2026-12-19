import { domainAgeSignal } from "../scan/checks/domain.ts";
import { findLookalike } from "../scan/checks/lookalike.ts";
import { fetchPage } from "../scan/checks/page.ts";
import { TimeoutError } from "../scan/net.ts";
import { extractLinks } from "../scan/text.ts";
import { parseTarget } from "../scan/url.ts";
import type { ScanDeps, Signal } from "../scan/types.ts";
import { findCoverage, type Coverage } from "./coverage.ts";
import { extractArticle, type Article } from "./extract.ts";
import { searchFactChecks, type FactCheck } from "./factcheck.ts";
import { ESTABLISHED_OUTLETS, establishedOutlet, factChecker, satireSite } from "./sources.ts";
import { checkWorthyClaims, keywords, sentences } from "./text.ts";
import type { NewsEnv, NewsReport, NewsVerdict } from "./types.ts";
import { writingSignals } from "./writing.ts";

export type { NewsReport, NewsVerdict } from "./types.ts";
export const NEWS_CHECKER_VERSION = "1.0.0";

/** A fact-check counts as being about this story when enough key words match. */
const RELEVANT = 0.5;

const failed = (id: string, label: string, error: unknown): Signal => ({
  id,
  category: "reputation",
  label,
  status: "error",
  summary: error instanceof TimeoutError ? "Couldn't check: the source took too long to answer." : `Couldn't check: ${error instanceof Error ? error.message : "unknown error"}`,
});

export async function runNewsCheck(input: { url?: string; text?: string }, env: NewsEnv, deps: ScanDeps): Promise<NewsReport> {
  const started = Date.now();
  const now = deps.now?.() ?? new Date();
  const fetchFn = deps.fetch;
  const signals: Signal[] = [];

  let article: Article;
  let pageUrl: string | null = null;
  let domain: string | null = null;

  if (input.url?.trim()) {
    const target = parseTarget(input.url);
    domain = target.registrableDomain;
    const page = await fetchPage(fetchFn, target.url.toString()).catch((error) => {
      throw new Error(`Couldn't open that article: ${error instanceof Error ? error.message : "unknown error"}`);
    });
    if (!page.html || page.status >= 400) throw new Error(`Couldn't read that article (HTTP ${page.status}). Paste its text instead.`);
    pageUrl = page.finalUrl;
    domain = parseTarget(page.finalUrl).registrableDomain;
    article = extractArticle(page.html, page.finalUrl);
    if (!article.title && article.body.length < 100) throw new Error("Couldn't find an article on that page. Paste its text instead.");

    // Who published it?
    const outlet = establishedOutlet(domain);
    const checker = factChecker(domain);
    const satire = satireSite(domain);
    const imitation = outlet || checker ? null : findLookalike(parseTarget(page.finalUrl), ESTABLISHED_OUTLETS);
    if (satire) {
      signals.push({ id: "source", category: "reputation", label: "Publisher", status: "info", summary: `${satire.name} publishes satire. Its stories are jokes, not news.` });
    } else if (checker) {
      signals.push({ id: "source", category: "reputation", label: "Publisher", status: "ok", summary: `${checker.name} is an independent fact-checker. This page is a fact-check, not a news report.` });
    } else if (outlet) {
      signals.push({ id: "source", category: "reputation", label: "Publisher", status: "ok", summary: `${outlet.name} is an established outlet that is publicly accountable and issues corrections.` });
    } else if (imitation) {
      signals.push({
        id: "source",
        category: "reputation",
        label: "Publisher",
        status: "danger",
        weight: 50,
        summary: `${domain} looks like an imitation of ${imitation.brand.name}, whose real site is ${imitation.brand.domains[0]}.`,
      });
    } else {
      signals.push({ id: "source", category: "reputation", label: "Publisher", status: "info", summary: `${domain} isn't on Trustek's list of established outlets. That doesn't make it false, but look for the story elsewhere too.` });
    }
    if (domain && !outlet && !checker && !satire) {
      try {
        const age = await domainAgeSignal(fetchFn, domain, now);
        signals.push({ ...age, label: "Site age", category: "reputation" });
      } catch (error) {
        signals.push(failed("domain-age", "Site age", error));
      }
    }
  } else if (input.text?.trim()) {
    const text = input.text.trim().slice(0, 20000);
    // Forwards usually put the "headline" on the first line, often a short shout like "SHOCKING!!".
    const firstLine = text.split("\n")[0].trim();
    const first = firstLine.length <= 200 ? firstLine : (sentences(text)[0] ?? text.slice(0, 200));
    article = { title: first.slice(0, 300), description: null, siteName: null, author: null, published: null, modified: null, body: text, externalLinks: 0 };
    const links = extractLinks(text);
    if (links.length) {
      signals.push({ id: "links-in-text", category: "content", label: "Links in the text", status: "info", summary: `Contains ${links.length} link${links.length === 1 ? "" : "s"}. Check them with Website check before opening.`, details: { links } });
    }
  } else {
    throw new Error("Paste an article link or its text.");
  }

  const claims = checkWorthyClaims(article.title, article.body);
  const outletInfo = establishedOutlet(domain);
  const satire = satireSite(domain);

  // Fact-checks and wider coverage run in parallel.
  const [factResult, coverageResult] = await Promise.all([
    env.FACTCHECK_API_KEY
      ? searchFactChecks(fetchFn, env.FACTCHECK_API_KEY, claims).then((r) => ({ ok: r }), (error) => ({ error }))
      : Promise.resolve({ skipped: true as const }),
    findCoverage(fetchFn, keywords(`${article.title} ${article.description ?? ""}`), domain).then((r) => ({ ok: r }), (error) => ({ error })),
  ]);

  let factChecks: FactCheck[] = [];
  if ("ok" in factResult) {
    factChecks = factResult.ok;
    const relevant = factChecks.filter((f) => f.relevance >= RELEVANT);
    const negative = relevant.filter((f) => f.rating === "false" || f.rating === "misleading");
    if (negative.length) {
      const f = negative[0];
      signals.push({
        id: "fact-checks",
        category: "reputation",
        label: "Published fact-checks",
        status: "danger",
        weight: 80,
        summary: `${f.publisher} rated a matching claim "${f.ratingText}".${negative.length > 1 ? ` ${negative.length - 1} more fact-check${negative.length > 2 ? "s" : ""} agree.` : ""}`,
        source: { name: f.publisher, url: f.url },
      });
    } else if (relevant.length) {
      signals.push({ id: "fact-checks", category: "reputation", label: "Published fact-checks", status: "ok", summary: `${relevant[0].publisher} checked a matching claim and rated it "${relevant[0].ratingText}".`, source: { name: relevant[0].publisher, url: relevant[0].url } });
    } else {
      signals.push({ id: "fact-checks", category: "reputation", label: "Published fact-checks", status: "info", summary: factChecks.length ? "Found fact-checks on related topics, but none about this exact claim." : "No published fact-check found for these claims yet.", source: { name: "Google Fact Check Tools", url: "https://toolbox.google.com/factcheck/explorer" } });
    }
  } else if ("error" in factResult) {
    signals.push(failed("fact-checks", "Published fact-checks", factResult.error));
  } else {
    signals.push({ id: "fact-checks", category: "reputation", label: "Published fact-checks", status: "skipped", summary: "Not set up yet: add a Google Fact Check Tools API key on the server." });
  }

  let coverage: Coverage | null = null;
  if ("ok" in coverageResult) {
    coverage = coverageResult.ok;
    const { independentSites: n, establishedSites: est } = coverage;
    signals.push({
      id: "coverage",
      category: "reputation",
      label: "Reported elsewhere",
      source: { name: "GDELT global news index", url: "https://www.gdeltproject.org/" },
      status: n >= 5 && est.length >= 2 ? "ok" : n <= 1 ? "warning" : "info",
      weight: n <= 1 ? 20 : 0,
      summary:
        n === 0
          ? "No other news site in the last three months reports a matching story."
          : `${n} other site${n === 1 ? "" : "s"} reported a matching story${est.length ? `, including ${est.slice(0, 4).join(", ")}` : ", none of them established outlets"}.`,
      details: { searchedFor: coverage.query, firstSeen: coverage.firstSeen },
    });
  } else {
    signals.push({ ...failed("coverage", "Reported elsewhere", coverageResult.error) });
  }

  signals.push(...writingSignals(article, now, Boolean(pageUrl)));

  // Verdict: published fact-checks first, then the publisher, then coverage.
  const relevant = factChecks.filter((f) => f.relevance >= RELEVANT);
  const imitation = signals.some((s) => s.id === "source" && s.status === "danger");
  let verdict: NewsVerdict;
  let headline: string;
  if (satire) {
    verdict = "satire";
    headline = `This is satire from ${satire.name}. It's meant as a joke, not as news.`;
  } else if (relevant.some((f) => f.rating === "false")) {
    verdict = "rated_false";
    headline = "Fact-checkers have rated this claim false.";
  } else if (relevant.some((f) => f.rating === "misleading" || f.rating === "mixed")) {
    verdict = "rated_misleading";
    headline = "Fact-checkers say this claim is misleading or missing context.";
  } else if (relevant.length && relevant.every((f) => f.rating === "true")) {
    verdict = "rated_true";
    headline = "Fact-checkers have confirmed this claim.";
  } else if (imitation) {
    verdict = "unverified";
    headline = "This site imitates a real news outlet. Don't trust or share it without checking the real outlet.";
  } else if (coverage && ((coverage.independentSites >= 5 && coverage.establishedSites.length >= 2) || (outletInfo && coverage.independentSites >= 2))) {
    verdict = "widely_reported";
    headline = outletInfo ? `Reported by ${outletInfo.name} and other outlets.` : "Several established outlets report this story.";
  } else if (coverage && coverage.independentSites <= 1 && !outletInfo) {
    verdict = "unverified";
    headline = "We couldn't find this story anywhere else. Treat it as unconfirmed.";
  } else {
    verdict = "cant_tell";
    headline = outletInfo ? `Published by ${outletInfo.name}, an established outlet. We found no fact-checks of it.` : "Not enough evidence either way. Look for the story on outlets you trust.";
  }

  return {
    input: { url: input.url?.trim() || null, text: input.text?.trim() ? input.text.trim().slice(0, 500) : null },
    url: pageUrl,
    outlet: { domain, name: outletInfo?.name ?? article.siteName ?? null, established: Boolean(outletInfo), factChecker: Boolean(factChecker(domain)), satire: Boolean(satire) },
    title: article.title,
    author: article.author,
    published: article.published,
    claims,
    verdict,
    headline,
    factChecks,
    coverage,
    signals,
    checkedAt: now.toISOString(),
    durationMs: Date.now() - started,
    version: NEWS_CHECKER_VERSION,
  };
}
