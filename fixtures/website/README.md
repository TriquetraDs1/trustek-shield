# Recorded Website check cases

Each `.json` file is a real scan saved by the nightly **Accuracy** workflow: every network
response the scanner saw (page, redirects, DNS, registry and threat-list answers). The tests
in `src/test/fixtures-replay.test.ts` replay them offline, so a phishing page keeps working as
a test long after the real site is taken down.

To add cases:

1. Open the latest **Accuracy** run in GitHub Actions and download the `website-accuracy` artifact.
2. Copy interesting files from `fixtures/` into this folder, especially missed phishing
   (`missedPhishing` in `website.json`) and false alarms (`falseAlarmCases`).
3. Run `npm test`. A file that fails shows exactly what to improve.

Case files contain only what public servers returned. Don't add cases scanned from a user's
private links.
