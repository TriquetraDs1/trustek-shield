# How each check works

The short version is in the [README](../README.md).

## Website check

The scan engine lives in `supabase/functions/_shared/scan/` and runs in three places with the same code: the Supabase Edge Function `scan-url` (production), the Vite dev/preview server at `/api/scan-url` (local), and the tests.

What it checks, in parallel, each with its own timeout:

- **Threat lists:** Google Safe Browsing (skipped with a note until the key is set)
- **The address:** lookalike brand domains (faked letters, brand in subdomain, brand + "login/kyc/verify"), raw IPs, hidden `@` destinations, punycode, deep subdomains, risky TLDs, shorteners, http, odd ports
- **Domain:** age and registrar via RDAP, DNS, mail setup (MX/SPF/DMARC)
- **Connection:** redirect chain (followed hop by hop with private-network protection), HTTPS, certificate history from CT logs
- **Page:** fake login pages for known brands, forms that send passwords/cards/OTPs to another site, scrambled code, hidden frames, in-browser redirects, scam wording

- **The rest of the site** (`scan/deep.ts`, only when a person checks one site): up to 8 more pages (front, contact, sign-in, payment, application, app, about and policy pages) and 5 of the site's own scripts. Each page goes through the page checks above. It also looks for menus copied from a brand's real site, code that sends what you type to a Telegram or Discord chat, GST and company numbers that can't be real, contact details reported to Trustek, an empty front page around a login page, missing pages and leftover template text

Results combine into Dangerous / Suspicious / No red flags found / Couldn't fully check, with a 0-100 risk score and every piece of evidence. Reports can be printed or saved as PDF, or downloaded as JSON.

**Screenshot check** reads the text in an image on the user's device (Tesseract.js), then gives that text the full Message check, links included.

Also: a page wording model trained on about 19,000 saved scam and real pages (`scripts/train/page/`), an address model trained on about 358,000 scam and 1.15 million real addresses (`scripts/train/address/`), a copied brand site icon (favicon matching), pages that look like a real bank or brand login page (sandboxed screenshot, optional), Trustek's own blocklist with community reports and the names our lookalike watch finds (`scripts/watch/name-watch.ts` tries likely copies of known brands on .in through DNS, then asks the .in registry when they were registered), Hindi scam wording, and a trained scoring model that runs in shadow mode until switched on.

## News check

Engine in `supabase/functions/_shared/news/`, function `check-news`. The full read runs in its own function, `news-worker`, so a check that runs out of processor time still gets a shorter answer. It checks the publisher (established outlet, fact-checker, satire, imitation), searches published fact-checks (Google Fact Check Tools, plus Trustek's own archive matched by meaning with gte-small embeddings and by the words they share), looks for the story on other news sites (an index of the last two weeks of headlines that a job builds every 2 hours from GDELT's open files, with GDELT's search as a backup; two headlines count as one story only if they share enough uncommon words and don't name different places or sums), flags clickbait, chain-message wording, unnamed sources, old stories and missing bylines, and compares uploaded pictures against fingerprints of images fact-checkers have debunked. English and Hindi.

With the full read (`news/deep.ts`), it looks up as many as six claims from the story, opens up to four other outlets' articles and two fact-checks, and reports claim by claim who says the same, whose numbers differ, and which quotes appear elsewhere. Differences are only shown, because honest reports of one event often differ. A listed article that turns out to be about something else stops counting as coverage.

Claim matching is tested on real fact-checks by `scripts/eval/news-match-eval.ts`: claims that two fact-checkers checked in different words should match each other, and unrelated claims shouldn't. The archive is filled from the Data Commons ClaimReview feed (CC BY) by `scripts/sync/claimreview-import.ts`.

## Review check

Engine in `supabase/functions/_shared/reviews/`, function `check-reviews`. Paste reviews copied from Amazon, Flipkart or any shop, upload up to 10 screenshots (read on the device), or use the browser extension in `extension/`. It looks at the batch as a whole: copied or reworded reviews, phrases repeated across reviewers, bursts of 5-star reviews on the same days, an unusual star shape, short 5-star reviews, unverified buyers, one-review accounts. Each review is also checked for free-product or reward mentions, contact details, links and promo codes, competitor plugs, wording that fits any product, and reviews about a different product. A model trained on about 65,000 AI-written and 16,000 human reviews (`scripts/train/reviews/`) warns when many reviews read like AI wrote them. The report gives a verdict (Signs of coordinated reviews / Some warning signs / No unusual patterns / Too few reviews), the rating with flagged reviews left out, a timeline, the flagged reviews with reasons, and what real buyers praise and complain about. A pasted "earn money by posting reviews" message gets its own job-scam verdict, and a shop's own site is run through Website check. An optional AI summary uses Gemini when `GEMINI_API_KEY` is set.

Accuracy: `npx tsx scripts/eval/review-eval.ts` (saved batches in `fixtures/reviews/`, plus `--data` for a labelled file). Training: `scripts/train/train-review-model.ts` (users' answers), run monthly by `.github/workflows/training.yml`. What hand labels say: `scripts/eval/review-labels-eval.ts`.

## The site

- **Hindi:** the checks write their reports in English. `src/lib/report/hindi/` holds the Hindi for every sentence, and the site swaps them in when it shows a report. `src/test/hindi.test.tsx` reads the source of the checks and fails when a sentence has no Hindi.
- **Recent checks:** the last 20 full reports are kept in the visitor's own browser (`saveActivity` in `src/lib/scan/client.ts`) and open at `/saved/<id>`.
- **Page files:** the build writes one HTML file for each address (`scripts/site/pages.ts`), with its own title and link preview. Any other address gets a real "404 not found". A new route needs a line there.
