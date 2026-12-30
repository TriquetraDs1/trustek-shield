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
| Scheduled jobs | GitHub Actions | Free for public repositories. If this repo goes private again the limit is 2,000 minutes a month: the other jobs use about 1,600, and nightly scam research about 600, so make that one weekly |
| Google Safe Browsing | Google | Free, for non-commercial use only. If Trustek ever earns money it has to move to Google Web Risk, which needs a billing account; Trustek doesn't support that now. Google sets a default daily quota, shown in the Google Cloud console |
| Fact Check Tools API, GDELT, crt.sh, RDAP | Google / public | Free |

Never paste keys into code, chat or issues. They go only into the GitHub and Supabase settings below.

## 1. Accounts (once)

1. **Supabase**: create a project at supabase.com (region: Mumbai, `ap-south-1`). Note the project
   ref (the `abcd…` part of the project URL) and the database password you chose.
2. **Cloudflare**: create a free account. Note your Account ID (Workers & Pages overview page).
3. **Google Cloud**: create a project. Enable **Safe Browsing API** and **Fact Check Tools API**, then
   create one API key restricted to those two APIs.

## 2. Backend (Supabase)

In GitHub: **Settings → Secrets and variables → Actions**.

| Name | Type | Value |
| --- | --- | --- |
| `SUPABASE_ACCESS_TOKEN` | Secret | supabase.com → Account → Access Tokens → new token. If you limit its permissions, include **Logs: Read**, or the weekly report can't count server errors |
| `SUPABASE_DB_PASSWORD` | Secret | The database password from step 1 |
| `SUPABASE_PROJECT_REF` | Variable | The project ref |
| `SAFE_BROWSING_API_KEY` | Secret | Google API key |
| `FACTCHECK_API_KEY` | Secret | Same Google API key |
| `CRON_SECRET` | Secret | Any long random string (e.g. from a password manager) |
| `HASH_SALT` | Secret | Another long random string (used to anonymise reporters) |
| `GEMINI_API_KEY` | Secret | Optional. Google AI Studio key for the AI summary in Review check (free tier) |

Then run **Actions → Deploy → Run workflow**. The backend job applies
`supabase/migrations`, copies the keys into Supabase secrets and deploys the functions
(`scan-url`, `check-news`, `check-reviews`, `report-site`, `feedback`, `sync`, and others).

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

## 5. Screenshot worker (pictures of suspicious sites)

Nothing to set up: Deploy puts the worker on Cloudflare, makes its key and gives both to the backend.
It uses Cloudflare Browser Run, which is in Workers Free with 10 browser-minutes a day (about 100 pictures).

- "Pictures of sites are off" in the deploy log means Cloudflare refused it. The token in step 4 has to come
  from the **Edit Cloudflare Workers** template, and Workers & Pages must have been opened once in Cloudflare,
  which gives the account its `workers.dev` address.
- For **Actions → Brand references** to fingerprint real login pages too (it always does brand icons), choose the
  key yourself: save a long random string as the secret `SCREENSHOT_WORKER_SECRET` and the worker's address from
  the deploy log as the variable `SCREENSHOT_WORKER_URL`. It opens a pull request; merge it. (Turn on Settings →
  Actions → General → "Allow GitHub Actions to create and approve pull requests" first.)

## 6. Background jobs and training

Add the secret `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project Settings → API Keys → a **secret** key, `sb_secret_…`; a legacy `service_role` key also works).
This key can read and write everything: keep it only in GitHub secrets.

- **Scam examples** (part of Deploy, and daily): loads the example messages in `data/scam-messages` into `scam_messages`,
  which Message check compares messages with, and the addresses in `data/scam-links.tsv` into `known_scams`.
- **Daily agent** (02:10 India time): fills the 300,000-address table from public phishing, scam,
  fraud and betting lists into `known_scams` (pages aren't opened), opens about 4,000 pages to make
  training samples, retrains the Website check model and proposes it as a pull request only if it
  does better on sites kept out of training, and adds recent fact-checks to the News check archive.
  To stay inside the free 500 MB database it keeps at most 300,000 addresses, drops ones no list
  has shown for 30 days, and deletes agent training samples after 30 days. For more, run
  **Training burst** (about 21,000 pages in 15 minutes, roughly 100 of the 2,000 free minutes).
- **Site agents** (about every three hours): a finder picks about 3,000 addresses (listed scams, newly
  registered names that copy a brand, sites due for another look, Indian sites never scanned), three
  scanners open them, a judge sorts each site into scam, flagged, trusted, unproven or gone by the fixed
  rules in `scripts/agent/sites/standing.ts`, and a record keeper saves it in `site_scans` and updates
  the totals on the home page. The scanners have no keys. New sites stop at 250,000, or when the
  database passes 400 MB; known ones keep being checked. No site is named in the logs.
- **Scam research** (03:40 India time every night, about 20 min): reads the last two days' reports of
  scams in India, argues against each one, and saves what survives in the `scam_findings` table with
  its sources. It uses a free model that runs on the runner, so it needs no key. Scam addresses named
  in reports join `blocklist` as `pending` and change nothing until you confirm them.
  The `/scams` page shows the saved kinds, with links to the reports. It never shows headlines, quotes or
  anything the model wrote.
- **Background jobs** (every 12 hours): pulls new fact-checks from Indian and international
  fact-checkers into the archive (with meaning-based matching), fingerprints their images, and
  queues new .in names that copy a known brand. If one of them fails the others still run,
  and the run is then marked failed. The last step lists which one.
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
- **Review check:** retrains from users' "Was this result right?" answers once there are 200. A new
  model arrives as a pull request only when it beats the rules on held-out answers, and stays in
  shadow mode (a line in the report, never the verdict).
  Hand labels are kept out of the repo, because shops don't allow their reviews to be republished.
  Export the private labelling page to `labels/written.jsonl` and `labels/pages.jsonl` (ignored by
  git), then run `npx tsx scripts/eval/review-labels-eval.ts` to see what they say.
  It also tests Review check on two public research datasets of AI-written fake reviews. Those are
  downloaded at run time and never used to train what ships, because their licences don't allow it.

## Reviewing reports and lookalikes

Nothing is blocked for everyone until a person reviews it. In Supabase → Table Editor → `blocklist`:

- `status = pending`, `source = community`: people reported it. Three or more different reporters
  already show a warning on that site.
- `status = pending`, `source = ct_log`: a new name that copies a brand, found by the lookalike watch. Shows a mild warning.
- Set `status` to `confirmed` to block it (every scan then says "Known dangerous"), or `rejected`
  if it's fine. Fill `reviewed_by` and `reviewed_at`.

When someone uses the appeal form, the Appeals workflow opens a GitHub issue assigned to the repository's owner within a few
hours (only the number waiting, because the repo is public). The appeals are in the `appeals` table (`status = open`): look at the site, then set the
blocklist entry to `rejected` if they're right, and the appeal to `accepted` or `rejected`.
Reported phone numbers and UPI IDs are in `identifier_reports` (only scrambled codes, never the number).

Wrong results that users flag are in the `feedback` table (`correct = false`), with their comments.
Add debunked images by hand with
`npx tsx scripts/sync/image-hashes.ts --add <image url> --label "…" --source <fact-check url>`.

## 9. Optional extras (each one switches on when its setting exists)

Add these in GitHub → Settings → Secrets and variables → Actions, then run Actions → Deploy.

| What | Where | Name | Notes |
|---|---|---|---|
| Site address for share links | Variable | `SITE_URL` | e.g. `https://trustek-shield.pages.dev` (or your own domain) |
| Business details on About/footer | Variables | `OWNER_NAME`, `CONTACT_EMAIL`, `BUSINESS_ADDRESS`, `UDYAM_NUMBER`, `DPIIT_NUMBER`, `GRIEVANCE_OFFICER`, `GRIEVANCE_EMAIL` | Empty ones are hidden |
| News check v2, screenshot reading in bots | Secret | `GEMINI_API_KEY` | Free key from aistudio.google.com |
| Telegram bot | Secret | `TELEGRAM_BOT_TOKEN` | Token from @BotFather. Deploy does the rest: it makes the webhook secret, connects the bot, fills in its description and shows the button on the site |
| WhatsApp bot | Secrets `WHATSAPP_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`; variables `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_NUMBER` | Not fully free: since 1 October 2026 Meta charges for service messages beyond the first 1,000 a month per number. Meta for Developers → WhatsApp → API setup. Webhook URL: `<SUPABASE_URL>/functions/v1/bots/whatsapp`, verify token = `WHATSAPP_VERIFY_TOKEN`, subscribe to `messages` |
| Daily cap per tool | Variable | `DAILY_CHECK_LIMIT` | Default 3000. One caller can use a fifth of it |
| Visit counts without cookies | Variable | `CF_ANALYTICS_TOKEN` | Cloudflare → Web Analytics → add site |
| Status page link | Variable | `STATUS_PAGE_URL` | e.g. a free UptimeRobot status page |

The `Health check` workflow (every 6 hours) and `Weekly` workflow (Mondays) need nothing extra.
Weekly loads the Tranco top-sites list and summarises function errors from Supabase's logs.

## Before a public launch

- **Data licences**: Trustek doesn't use abuse.ch's URLhaus: it needs a paid licence for commercial
  use and bars AI training on its data. OpenPhish's free feed allows only limited commercial use and sells ML use. The model training scripts skip it (it still tests the
  scanner). Before charging money, get an OpenPhish licence or drop it from live checks too.
- **Accounts**: there are none, and every check works without one. If a feature needs them later, use
  Supabase Auth.
- Fill in the business details (step 9) so the About, Privacy and Security pages show a real
  contact and grievance officer; India's DPDP Act and IT Rules expect one.
- Check the first week of Accuracy runs. If real sites are wrongly flagged, fix that first.
