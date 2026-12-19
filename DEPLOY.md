# Deploying Trustek

Everything here runs on free plans. Deployment is automatic once it's set up: every push to `main`
runs the **Deploy** workflow, which applies database changes, deploys the backend functions, the
website and the screenshot worker. Each part is skipped (with a note in the run) until its secrets
exist, so you can set things up one step at a time.

| Part | Runs on | Free plan limits that matter |
| --- | --- | --- |
| Website | Cloudflare Pages | 500 deploys a month; static traffic isn't metered |
| Backend functions and database | Supabase | 500,000 function calls a month, 500 MB database. Free projects pause after about a week with no activity; the Background jobs workflow keeps it active |
| Screenshot worker | Cloudflare Workers + Browser Run | 10 browser-minutes a day (roughly 100–200 page renders). When used up, that one check shows "couldn't check" |
| Scheduled jobs | GitHub Actions | This repo is private, so 2,000 Actions minutes a month. Nightly accuracy (~15 min) + background jobs every 8 hours (~10 min) use about 1,350 |
| Google Web Risk | Google Cloud | 100,000 lookups a month free. Needs a billing account on file, but isn't charged under that |
| Fact Check Tools API, URLhaus, GDELT, crt.sh, RDAP | Google / abuse.ch / public | Free |

Never paste keys into code, chat or issues. They go only into the GitHub and Supabase settings below.

## 1. Accounts (once)

1. **Supabase**: create a project at supabase.com (region: Mumbai, `ap-south-1`). Note the project
   ref (the `abcd…` part of the project URL) and the database password you chose.
2. **Cloudflare**: create a free account. Note your Account ID (Workers & Pages overview page).
3. **Google Cloud**: create a project. Enable **Web Risk API** and **Fact Check Tools API**, then
   create one API key restricted to those two APIs.
4. **abuse.ch**: sign up at auth.abuse.ch and copy your Auth-Key (for URLhaus).

## 2. Backend (Supabase)

In GitHub: **Settings → Secrets and variables → Actions**.

| Name | Type | Value |
| --- | --- | --- |
| `SUPABASE_ACCESS_TOKEN` | Secret | supabase.com → Account → Access Tokens → new token |
| `SUPABASE_DB_PASSWORD` | Secret | The database password from step 1 |
| `SUPABASE_PROJECT_REF` | Variable | The project ref |
| `WEB_RISK_API_KEY` | Secret | Google API key |
| `FACTCHECK_API_KEY` | Secret | Same Google API key |
| `URLHAUS_AUTH_KEY` | Secret | abuse.ch Auth-Key |
| `CRON_SECRET` | Secret | Any long random string (e.g. from a password manager) |
| `HASH_SALT` | Secret | Another long random string (used to anonymise reporters) |
| `GEMINI_API_KEY` | Secret | Optional. Google AI Studio key for the AI summary in Review check (free tier) |

Then run **Actions → Deploy → Run workflow**. The backend job applies
`supabase/migrations`, copies the keys into Supabase secrets and deploys the functions
(`scan-url`, `check-news`, `check-reviews`, `report-site`, `feedback`, `sync`).

## 3. Connect the website to the backend

Supabase → Project Settings → API. Add these as GitHub **variables** (they're public by design;
the database tables are closed to them):

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | Project URL, `https://<ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | The publishable key (`sb_publishable_…`; a legacy `anon` key also works) |

## 4. Website (Cloudflare Pages)

1. Cloudflare → My Profile → API Tokens → Create token → template **Edit Cloudflare Workers**
   (it covers Pages and Workers). Save it as the GitHub secret `CLOUDFLARE_API_TOKEN`.
2. Save your Account ID as the secret `CLOUDFLARE_ACCOUNT_ID`.
3. Run Deploy again. The site appears at `https://trustek-shield.pages.dev` (set the variable
   `CLOUDFLARE_PAGES_PROJECT` to use another name). Add your own domain in Cloudflare Pages →
   Custom domains.
4. Set the variable `ALLOWED_ORIGIN` to the site's address (e.g. `https://trustek-shield.pages.dev`)
   and run Deploy once more, so only your site can call the functions from a browser.
   Once the browser extension is published, add its origin too, comma-separated:
   `https://trustek-shield.pages.dev,chrome-extension://<extension id>`.

## 5. Screenshot worker (optional, for "Looks like a known login page")

1. In Cloudflare, Browser Run is included in Workers Free; nothing to switch on.
2. Add the secret `SCREENSHOT_WORKER_SECRET` (a long random string) and run Deploy.
3. The worker URL is shown in the deploy log (`https://trustek-screenshot.<you>.workers.dev`).
   Save it as the variable `SCREENSHOT_WORKER_URL` and run Deploy again.
4. Run **Actions → Brand references → Run workflow** to fingerprint real brand icons and login
   pages. It opens a pull request; merge it. (Turn on Settings → Actions → General → "Allow GitHub
   Actions to create and approve pull requests" first.) Favicon matching works without the worker.

## 6. Background jobs and training

Add the secret `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project Settings → API Keys → a **secret** key, `sb_secret_…`; a legacy `service_role` key also works).
This key can read and write everything: keep it only in GitHub secrets.

- **Background jobs** (every 8 hours): pulls new fact-checks from Indian and international
  fact-checkers into the archive (with meaning-based matching), fingerprints their images, and
  queues new lookalike domains found in certificate logs.
- **Accuracy** (nightly): tests Website check on fresh phishing links and real sites, saves the
  labelled results, retrains the scoring model, and opens a pull request only when the new model
  beats the rules on held-out sites without raising false alarms above 5%.
- The model runs in shadow mode (shown in reports, not changing verdicts). Once the pull requests
  show it consistently helping, set the variable `USE_MODEL` to `1` and run Deploy.

## 7. Review check browser extension (optional)

The extension in `extension/` reads the reviews on the product page you're looking at (Amazon in
detail, other shops as page text) and sends them to `check-reviews`.

- **Try it yourself:** Chrome → `chrome://extensions` → Developer mode → Load unpacked → pick the
  `extension` folder. In its Options, enter the Supabase project URL and anon key from step 3.
- **Publish:** zip the folder and upload it in the Chrome Web Store developer dashboard (one-time
  US$5 registration fee; the only paid step in this guide, and only if you publish). Then add its
  `chrome-extension://<id>` origin to `ALLOWED_ORIGIN` as in step 4.

**AI summary:** with `GEMINI_API_KEY` set, Review check adds a short plain-language summary
written by Gemini (default `gemini-3.5-flash-lite`; change it with the variable `GEMINI_MODEL`).
On the free tier Google may use the text to improve its products, so reviewer names are never sent.
Without the key the report simply has no summary.

**Training** (see "Training" below): Review check learns from users' answers and from your own labels.

## 8. Training (monthly, free)

Run **Actions → Training → Run workflow** once with "Load the whole archive" ticked; after that it
runs by itself on the 2nd of each month.

- **News check:** downloads the Data Commons ClaimReview feed (about 100,000 fact-checks, CC BY;
  credit "Data Commons" on your About page), tests claim matching on claims that two fact-checkers
  checked in different words, and adds up to 30,000 recent English fact-checks to the archive
  (about 100 MB of the 500 MB free database). The test result is in the run summary.
- **Review check:** retrains from users' "Was this result right?" answers once there are 200, and
  from your hand labels in `labels/reviews.jsonl`. To label a product page: paste its reviews into a
  text file, run `npx tsx scripts/label/reviews-to-label.ts --in page.txt --product <name> >> labels/reviews.jsonl`,
  then set each `"label"` to `"fake"` or `"genuine"` and commit. Label whole pages, and skip reviews
  you're unsure about. A new model arrives as a pull request only when it beats the rules on held-out
  products, and stays in shadow mode (a line in the report, never the verdict).
  It also tests Review check on two public research datasets of AI-written fake reviews. Those are
  downloaded at run time and never used to train what ships, because their licences don't allow it.

## Reviewing reports and lookalikes

Nothing is blocked for everyone until a person reviews it. In Supabase → Table Editor → `blocklist`:

- `status = pending`, `source = community`: people reported it. Three or more different reporters
  already show a warning on that site.
- `status = pending`, `source = ct_log`: found in certificate logs. Shows a mild warning.
- Set `status` to `confirmed` to block it (every scan then says "Known dangerous"), or `rejected`
  if it's fine. Fill `reviewed_by` and `reviewed_at`.

Wrong results that users flag are in the `feedback` table (`correct = false`), with their comments.
Add debunked images by hand with
`npx tsx scripts/sync/image-hashes.ts --add <image url> --label "…" --source <fact-check url>`.

## Before a public launch

- **Login**: the sign-in is still the temporary one that keeps accounts in the browser
  (kept on purpose for now). Replace it with Supabase Auth before inviting real users.
- Fill in the real contact, privacy policy and terms pages; the reports collect page addresses
  and optional notes, and India's DPDP Act applies.
- Check the first week of Accuracy runs. If real sites are wrongly flagged, fix that first.
