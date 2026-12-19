# Trustek Review Check (browser extension)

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
