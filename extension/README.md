# Trustek Shield (browser extension)

**Live site warnings** (off by default): turn them on in Settings. When you open a site, only its domain
is sent to Trustek's `site` function (`quick` action), which checks the blocklist, lookalike spellings and
Google's threat lists. Known scam sites get a red bar at the top of the page and a "!" on the icon. Answers are
cached for 12 hours. Chrome asks for permission to see the sites you visit when you turn this on.

**Review check**:

Reads the reviews already loaded on the product page you're viewing and sends them to Trustek's
`check-reviews` function. Amazon reviews are read field by field (stars, date, verified purchase,
free-product badge). On Flipkart and other sites it sends the visible review text, which the server
parses. It never reads cookies, accounts or anything outside the review area.

Try it: chrome://extensions → Developer mode → Load unpacked → pick this folder. Open Settings and
enter the Supabase project address and anon key (DEPLOY.md, step 3). Add the extension's origin
(`chrome-extension://<id>`, shown on chrome://extensions) to the `ALLOWED_ORIGIN` variable.

Publishing: zip this folder and upload it in the Chrome Web Store developer dashboard (one-time
USD 5 registration). Store listings need a privacy policy that says what is sent.

Page layouts change. If Amazon renames its `data-hook` attributes, update `extract.js`.
