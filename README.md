# Trustek Shield

**Paste any suspicious link or message and know in seconds if it's a scam. Built for India.**

[![CI](https://github.com/TriquetraDs1/trustek-shield/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/TriquetraDs1/trustek-shield/actions/workflows/ci.yml)

### [▶ See it catch a scam, live](https://trustek-shield.pages.dev/simple?text=Dear%20consumer%2C%20your%20electricity%20will%20be%20disconnected%20tonight%20at%209.30%20pm%20because%20your%20last%20month%20bill%20was%20not%20updated.%20Call%20our%20electricity%20officer%20immediately%20on%2098XXXXXX10%20and%20pay%20Rs%2010%20to%20update%20your%20bill.%20Thank%20you.)

One click, no login. It runs a real check on a made-up electricity bill scam and usually answers in about five seconds. To try your own text, open **[trustek-shield.pages.dev](https://trustek-shield.pages.dev)**.

[![A fake electricity bill message is pasted into Trustek. It answers "Likely dangerous", says to call 1930 if money was lost, and lists the wording that gave the scam away.](public/demo/demo.gif)](https://trustek-shield.pages.dev/simple?text=Dear%20consumer%2C%20your%20electricity%20will%20be%20disconnected%20tonight%20at%209.30%20pm%20because%20your%20last%20month%20bill%20was%20not%20updated.%20Call%20our%20electricity%20officer%20immediately%20on%2098XXXXXX10%20and%20pay%20Rs%2010%20to%20update%20your%20bill.%20Thank%20you.)

## What it does

You get a plain answer, the reasons behind it, and what to do next, including India's 1930 cyber crime helpline.

- **Messages:** SMS, WhatsApp forwards, emails, phone numbers and UPI IDs. It knows the common Indian scams, such as fake KYC, UPI refunds, job offers, electricity threats and courier fees. English and Hindi, plus common scam wording in Tamil, Telugu, Bengali, Marathi and Gujarati.
- **Links:** lookalike bank and brand addresses, domain age, redirects, fake login pages, forms that send your password or OTP elsewhere, and known scam lists.

It also has a [news check](https://trustek-shield.pages.dev/tools/fake-news) and a [review check](https://trustek-shield.pages.dev/tools/review-analyzer).

## How accurate is it?

Website check is tested every night on newly reported phishing links and on real sites. The results are [published as they come out](https://trustek-shield.pages.dev/accuracy), good or bad. As of 29 December 2026, after 9 nightly runs:

| Test | Result |
| --- | --- |
| Reported phishing links caught | 225 of 360 (62.5%) |
| Real sites wrongly flagged | 9 of 540 (1.7%) |

So it does miss scams. That's why a clean result says "No red flags found" and never "safe".

## How it works

```mermaid
flowchart LR
  A[Message or link] --> B[Read the wording]
  A --> C[Open the link safely]
  A --> D[Look up numbers and UPI IDs]
  B --> E[Weigh the evidence]
  C --> E
  D --> E
  E --> F[Answer, reasons, next steps]
```

- **One engine, everywhere.** The same TypeScript code runs in production (Supabase Edge Functions), on your machine and in the tests.
- **Evidence, not a black box.** Every finding is shown with its weight in the score. Two small models trained for this project, one for addresses and one for page wording, add evidence of their own.
- **Safe to point at bad sites.** Redirects are followed one hop at a time, and private network addresses are blocked.
- **Private.** Pasted messages aren't stored.

More detail: [how each check works](docs/how-it-works.md).

## Run it yourself

Needs Node.js 22.12 or later. No keys or accounts.

```sh
git clone https://github.com/TriquetraDs1/trustek-shield.git && cd trustek-shield && npm ci && npm run dev
```

Then open http://localhost:8080. Google's scam list and Trustek's own database are only on the live site, so a local check uses fewer sources.

[Working on the code](docs/developing.md) · [Deploying your own](DEPLOY.md) · [Browser extension](extension)

## Built with

React, TypeScript, Vite and Tailwind CSS on Cloudflare Pages, with Supabase Edge Functions and Postgres behind it. GitHub Actions runs the tests, deploys and nightly accuracy checks.

Trustek is a non-commercial prototype.
