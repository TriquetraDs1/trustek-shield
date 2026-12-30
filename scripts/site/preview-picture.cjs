// Draws public/preview.png, the picture chat apps and social sites show next to a link to Trustek.
// Run after a design change: node scripts/site/preview-picture.cjs (needs Playwright, which isn't a dependency of the project).
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.join(__dirname, "../..");
const font = (file) => `data:font/woff2;base64,${fs.readFileSync(path.join(root, "node_modules", file)).toString("base64")}`;
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Anek; src: url(${font("@fontsource-variable/anek-latin/files/anek-latin-latin-wdth-normal.woff2")}); font-weight: 100 800; font-stretch: 75% 125%; }
@font-face { font-family: Mukta; src: url(${font("@fontsource/mukta/files/mukta-latin-400-normal.woff2")}); font-weight: 400; }
@font-face { font-family: Mukta; src: url(${font("@fontsource/mukta/files/mukta-latin-700-normal.woff2")}); font-weight: 700; }
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; background: #fcbe22; color: #111728; font: 400 30px/1.4 Mukta; padding: 64px; display: grid; grid-template-columns: 590px 1fr; gap: 54px; }
.left { display: flex; flex-direction: column; }
.name { font: 800 40px/1 Anek; }
h1 { font: 800 66px/1.04 Anek; margin: auto 0 22px; text-wrap: balance; }
.right { align-self: center; }
.name, h1, b { font-stretch: 104% !important; }
.message { background: #fff; border-radius: 26px 26px 26px 4px; padding: 26px 28px; font-size: 27px; line-height: 1.55; }
mark { background: #fcbe22; border-radius: 4px; color: inherit; padding: 0 5px; line-height: 1.2; }
.answer { background: #bb2a1c; color: #fff; border-radius: 26px; margin-top: 18px; padding: 22px 28px 24px; }
.answer b { display: block; font: 800 48px/1 Anek; margin-bottom: 8px; }
</style><div class="left"><p class="name">Trustek Shield</p><h1>Paste any suspicious link or message. Know in seconds if it's a scam.</h1><p>Built for India. Free, with no account.</p></div>
<div class="right"><p class="message">Dear customer, your bank KYC has expired. <mark>Your account will be blocked today.</mark> Update now at <mark>yourbank-kyc.example</mark></p>
<p class="answer"><b>Likely dangerous</b>Don't click, reply or pay.</p></div>`;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(root, "public/preview.png") });
  await browser.close();
})();
