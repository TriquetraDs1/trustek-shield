# Trustek Shield

Trustek Shield helps people spot digital deception: fake news, fraudulent websites and fake reviews.

The app is a React single-page app with a landing page, a dashboard and one page per tool:

| Tool | Route | Status |
| --- | --- | --- |
| News check | `/tools/fake-news` | Beta: published fact-checks, outlet and coverage evidence |
| Website check | `/tools/website-scanner` | Working: link scan with full evidence report, plus screenshot check |
| Review check | `/tools/review-analyzer` | Beta: finds copied, timed and rewarded reviews |

## Getting started

Requires Node.js 20.19+ or 22.12+ and npm.

```sh
npm ci
cp .env.example .env.local   # optional, see "Configuration"
npm run dev                  # http://localhost:8080
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server on localhost:8080 (add `-- --host` to reach it from other devices) |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | ESLint (app, scripts and the browser extension) |
| `npm run typecheck` | TypeScript in strict mode |
| `npm test` | Run the tests once (Vitest + Testing Library) |
| `npm run test:watch` | Run the tests in watch mode |

CI (`.github/workflows/ci.yml`) runs lint, typecheck, tests and build on every pull request and every push to `main`.

## Configuration

| Variable | Purpose |
| --- | --- |
| `VITE_FEEDBACK_ENDPOINT` | URL that receives the landing-page feedback form as a JSON POST (for example a Formspree form). If it is not set, the form tells the user feedback isn't connected instead of pretending to send it. |

## Website check

The scan engine lives in `supabase/functions/_shared/scan/` and runs in three places with the same code: the Supabase Edge Function `scan-url` (production), the Vite dev/preview server at `/api/scan-url` (local), and the tests.

What it checks, in parallel, each with its own timeout:

- **Threat lists:** Google Safe Browsing or Web Risk (skipped with a note until the key is set)
- **The address:** lookalike brand domains (faked letters, brand in subdomain, brand + "login/kyc/verify"), raw IPs, hidden `@` destinations, punycode, deep subdomains, risky TLDs, shorteners, http, odd ports
- **Domain:** age and registrar via RDAP, DNS, mail setup (MX/SPF/DMARC)
- **Connection:** redirect chain (followed hop by hop with private-network protection), HTTPS, certificate history from CT logs
- **Page:** fake login pages for known brands, forms that send passwords/cards/OTPs to another site, scrambled code, hidden frames, in-browser redirects, scam wording

- **The rest of the site** (`scan/deep.ts`, only when a person checks one site): up to 8 more pages (front, contact, sign-in, payment, application, app, about and policy pages) and 5 of the site's own scripts. Each page goes through the page checks above. It also looks for menus copied from a brand's real site, code that sends what you type to a Telegram or Discord chat, GST and company numbers that can't be real, contact details reported to Trustek, an empty front page around a login page, missing pages and leftover template text

Results combine into Dangerous / Suspicious / No red flags found / Couldn't fully check, with a 0-100 risk score and every piece of evidence. Reports can be printed or saved as PDF, or downloaded as JSON.

**Screenshot check** reads the text in an image on the user's device (Tesseract.js), then gives that text the full Message check, links included.

Also: a page wording model trained on about 19,000 saved scam and real pages (`scripts/train/page/`), an address model trained on about 358,000 scam and 1.15 million real addresses (`scripts/train/address/`), a copied brand site icon (favicon matching), pages that look like a real bank or brand login page (sandboxed screenshot, optional), Trustek's own blocklist with community reports and certificate-log finds, Hindi scam wording, and a trained scoring model that runs in shadow mode until switched on.

## News check

Engine in `supabase/functions/_shared/news/`, function `check-news`. It checks the publisher (established outlet, fact-checker, satire, imitation), searches published fact-checks (Google Fact Check Tools, plus Trustek's own archive matched by meaning with gte-small embeddings and by the words they share), looks for the story on other news sites (an index of the last two weeks of headlines that a background job builds from GDELT's open files, with GDELT's search as a backup; two headlines count as one story only if they share enough uncommon words and don't name different places or sums), flags clickbait, chain-message wording, unnamed sources, old stories and missing bylines, and compares uploaded pictures against fingerprints of images fact-checkers have debunked. English and Hindi.

With the full read (`news/deep.ts`), it looks up as many as six claims from the story, opens up to four other outlets' articles and two fact-checks, and reports claim by claim who says the same, whose numbers differ, and which quotes appear elsewhere. Differences are only shown, because honest reports of one event often differ. A listed article that turns out to be about something else stops counting as coverage.

Claim matching is tested on real fact-checks by `scripts/eval/news-match-eval.ts`: claims that two fact-checkers checked in different words should match each other, and unrelated claims shouldn't. The archive is filled from the Data Commons ClaimReview feed (CC BY) by `scripts/sync/claimreview-import.ts`.

## Review check

Engine in `supabase/functions/_shared/reviews/`, function `check-reviews`. Paste reviews copied from Amazon, Flipkart or any shop, upload up to 10 screenshots (read on the device), or use the browser extension in `extension/`. It looks at the batch as a whole: copied or reworded reviews, phrases repeated across reviewers, bursts of 5-star reviews on the same days, an unusual star shape, short 5-star reviews, unverified buyers, one-review accounts. Each review is also checked for free-product or reward mentions, contact details, links and promo codes, competitor plugs, wording that fits any product, and reviews about a different product. A model trained on about 65,000 AI-written and 16,000 human reviews (`scripts/train/reviews/`) warns when many reviews read like AI wrote them. The report gives a verdict (Signs of coordinated reviews / Some warning signs / No unusual patterns / Too few reviews), the rating with flagged reviews left out, a timeline, the flagged reviews with reasons, and what real buyers praise and complain about. A pasted "earn money by posting reviews" message gets its own job-scam verdict, and a shop's own site is run through Website check. An optional AI summary uses Gemini when `GEMINI_API_KEY` is set.

Accuracy: `npx tsx scripts/eval/review-eval.ts` (saved batches in `fixtures/reviews/`, plus `--data` for a labelled file). Training: `scripts/train/train-review-model.ts` (users' answers), run monthly by `.github/workflows/training.yml`. What hand labels say: `scripts/eval/review-labels-eval.ts`.

## Deploying

See [DEPLOY.md](DEPLOY.md). Everything runs on free plans (Cloudflare Pages, Supabase, Cloudflare Browser Run, GitHub Actions), and the Deploy workflow does the work once the secrets are set.

## Project layout

```
src/
  App.tsx                 Routes
  components/             Theme provider and toggle
  components/ui/          Button, inputs, labels, tabs and the progress line
  lib/tools.ts            The list of tools shown on the landing page and dashboard
  pages/                  Landing, Dashboard, NotFound
  pages/tools/ToolPage    Shared page for every tool
  test/                   Tests
```

To add a tool, add an entry to `src/lib/tools.ts`. Then add its component to `CHECKS` in `src/pages/tools/ToolPage.tsx`. The home page leads with links and messages; give anything else `extra: true`.

## No accounts

Every check works without signing in, and Trustek never asks for a password. An earlier version had a placeholder login that kept unhashed passwords in `localStorage`; `src/main.tsx` deletes that data on the next visit. If a feature needs accounts later, use a real provider such as Supabase Auth.

## Built with

Vite, React, TypeScript, React Router, Tailwind CSS and Radix UI (labels and tabs). Type is set in Mukta and Anek Latin by Ek Type. Results use words, not icons, so they don't depend on colour or a symbol being understood. The project was started in [Lovable](https://lovable.dev/projects/ae1e1a8d-f320-489e-891f-fd6af5b60121), and changes pushed here sync back to it.
