/**
 * Films the 60-second home page demo from the running site, so it can be redone after a design change.
 *
 *   npm run dev -- --port 5199            (in another terminal)
 *   node scripts/demo/record.cjs          (writes public/demo/demo-{wide,tall}.mp4 and their posters)
 *
 * Needs ffmpeg, and Playwright with Chromium (installed globally or with `npm i --no-save playwright`).
 * Every site frame is a screenshot of the real pages answering the real check. Only the opening phone
 * message, the captions and the end card are drawn here. The message is made up and the number is masked.
 */
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const SITE = process.env.DEMO_SITE || "http://localhost:5199";
const OUT = path.join(__dirname, "../../public/demo");
const FPS = 30;
const LENGTH = 60;
/** The dev server answers at once. The live check took 1.4 to 3.2 seconds (2026-12-23), so show a wait like that. */
const CHECK_SECONDS = 2;

const MESSAGE =
  "Dear consumer, your electricity will be disconnected tonight at 9.30 pm because your last month bill was not updated. Call our electricity officer immediately on 98XXXXXX10 and pay Rs 10 to update your bill. Thank you.";

// width/height: the site's viewport in CSS pixels. band: caption height in video pixels.
// Captions go on top, because browsers draw the play bar over the bottom of a video.
const CUTS = {
  wide: { width: 960, height: 440, scale: 2, band: 200, captionSize: 60, touch: false },
  tall: { width: 432, height: 656, scale: 2.5, band: 280, captionSize: 62, touch: true },
};

const FONTS = `
  <link rel="stylesheet" href="/node_modules/@fontsource/mukta/400.css">
  <link rel="stylesheet" href="/node_modules/@fontsource/mukta/600.css">
  <link rel="stylesheet" href="/node_modules/@fontsource-variable/anek-latin/wdth.css">
  <style>*{box-sizing:border-box;margin:0}body{font-family:Mukta;color:#111728;height:100vh;overflow:hidden}h1,b{font-family:"Anek Latin Variable";font-stretch:104%}</style>`;

const phoneScene = `${FONTS}<style>
  body{background:#eeeff5;display:flex;justify-content:center}
  main{width:100%;max-width:560px;background:#fff;height:100%;display:flex;flex-direction:column}
  header{padding:16px 20px;border-bottom:1px solid #cbcfdc;font-size:20px;font-weight:600}
  time{display:block;text-align:center;color:#4f566b;margin:18px 0 10px}
  #sms{position:relative;margin:0 20px;padding:14px 18px;background:#eeeff5;border-radius:16px 16px 16px 3px;font-size:20px;line-height:1.5;max-width:460px}
  #sms.held{background:#ccd5f3}
  #copy{visibility:hidden;margin:12px 20px;align-self:flex-start;background:#171b2b;color:#fff;border-radius:6px;padding:8px 24px;font-size:19px;font-weight:600}
  .held + #copy{visibility:visible}
</style><main><header>+91 98XXXXXX10</header><time>Today, 7:42 pm</time><div id="sms">${MESSAGE}</div><div id="copy">Copy</div></main>`;

const endScene = `${FONTS}<style>
  body{background:#fcbe22;color:#111728;display:flex;flex-direction:column;justify-content:center;padding:0 9%}
  h1{font-size:46px;line-height:1.1;font-weight:800;text-wrap:balance}
  #address{margin-top:26px;font-size:27px;font-weight:600}
  #limits{margin-top:26px;font-size:18px;max-width:34em}
</style><h1>Got a suspicious message? Paste it into Trustek first.</h1><p id="address">trustek-shield.pages.dev</p>
<p id="limits">Trustek can miss a scam. If it finds nothing, that isn't proof a message is safe.</p>`;

const captionScene = (cut) => `${FONTS}<style>
  body{background:#131b35;color:#fff;display:flex;flex-direction:column;justify-content:center;padding:0 ${cut.touch ? 50 : 70}px}
  b{font-size:${cut.captionSize}px;line-height:1.12;font-weight:700;text-wrap:balance}
  small{font-size:32px;color:#fbb013;margin-top:8px}
</style><b></b><small></small>`;

const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

async function record(browser, name) {
  const cut = CUTS[name];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `trustek-demo-${name}-`));
  const context = await browser.newContext({ viewport: { width: cut.width, height: cut.height }, deviceScaleFactor: cut.scale, colorScheme: "light", locale: "en-IN", timezoneId: "Asia/Kolkata" });
  const site = await context.newPage();
  const drawn = await context.newPage();

  /* ---- timeline: a still lasts until the next one, so holds cost one frame ---- */
  const stills = [];
  const captions = [];
  let clock = 0; // in frames
  const shoot = async (page, frames = 1) => {
    const file = path.join(dir, `${String(stills.length).padStart(5, "0")}.jpg`);
    await page.screenshot({ path: file, type: "jpeg", quality: 95 });
    stills.push({ file, frames });
    clock += frames;
  };
  const hold = (page, seconds) => shoot(page, Math.round(seconds * FPS));
  const holdUntil = (page, second) => {
    const left = Math.round(second * FPS) - clock;
    if (left < 1) throw new Error(`Scene runs ${-left} frames past ${second}s`);
    return shoot(page, left);
  };
  const animate = async (page, seconds, step) => {
    const frames = Math.round(seconds * FPS);
    for (let i = 1; i <= frames; i++) {
      await step(i / frames);
      await shoot(page);
    }
  };
  const caption = (text, small = "") => captions.push({ text, small, from: clock });

  /* ---- pointer: an arrow on the wide cut, a fingertip on the tall one ---- */
  let at = { x: cut.width * 0.8, y: cut.height * 0.85 };
  const point = (page, x, y, press = 0) =>
    page.evaluate(
      ([x, y, press, touch]) => {
        let el = document.getElementById("demo-pointer");
        if (!el) {
          el = document.createElement("div");
          el.id = "demo-pointer";
          Object.assign(el.style, { position: "fixed", left: "0", top: "0", zIndex: "99999", pointerEvents: "none" });
          if (touch) Object.assign(el.style, { width: "38px", height: "38px", margin: "-19px", borderRadius: "50%", background: "rgba(23,27,43,.35)", border: "2px solid #fff" });
          else el.innerHTML = '<svg width="24" height="30" viewBox="0 0 24 30" style="display:block"><path d="M2 2v22l6-5 4 9 4-2-4-9h8z" fill="#171b2b" stroke="#fff" stroke-width="2"/></svg>';
          document.documentElement.append(el);
        }
        el.style.transform = `translate(${x}px,${y}px) scale(${1 - press * 0.25})`;
      },
      [x, y, press, cut.touch],
    );
  const moveTo = async (page, target, seconds = 0.9) => {
    const box = await target.boundingBox();
    const from = at;
    const to = { x: box.x + Math.min(box.width * 0.5, 160), y: box.y + box.height * 0.6 };
    await animate(page, seconds, (t) => point(page, from.x + (to.x - from.x) * ease(t), from.y + (to.y - from.y) * ease(t)));
    at = to;
  };
  /** Press, then take the pointer away so it never sits on text the viewer is reading. */
  const press = async (page) => {
    await animate(page, 0.3, (t) => point(page, at.x, at.y, Math.sin(t * Math.PI)));
    await page.evaluate(() => document.getElementById("demo-pointer").remove());
  };
  /** The real click, with the mouse moved off afterwards so nothing keeps its hover colour. */
  const click = async (target) => {
    await target.click();
    await site.mouse.move(1, 1);
  };
  /** Scroll so the element sits `gap` pixels below the top of the window. */
  const scrollTo = async (target, gap, seconds = 1.2) => {
    const [from, to] = await target.evaluate((el, gap) => {
      const max = document.documentElement.scrollHeight - innerHeight;
      return [scrollY, Math.max(0, Math.min(max, scrollY + el.getBoundingClientRect().top - gap))];
    }, gap);
    await animate(site, seconds, (t) => site.evaluate((y) => window.scrollTo(0, y), from + (to - from) * ease(t)));
  };
  const draw = async (html) => {
    await drawn.setContent(html, { waitUntil: "load" });
    await drawn.evaluate(() => document.fonts.ready);
  };

  await drawn.goto(`${SITE}/robots.txt`); // same origin, so the font links resolve
  await site.goto(SITE, { waitUntil: "networkidle" });
  await site.evaluate(() => document.fonts.ready);

  /* 0-13s: the message arrives */
  await draw(phoneScene);
  caption("7:42 pm. A text says your power will be cut tonight.", "Example message, made up for this demo");
  await holdUntil(drawn, 7);
  caption("Real warning, or a scam? Copy the message.", "Example message, made up for this demo");
  await hold(drawn, 1.5);
  await moveTo(drawn, drawn.locator("#sms"));
  await press(drawn);
  await drawn.evaluate(() => document.getElementById("sms").classList.add("held"));
  await hold(drawn, 0.7);
  await moveTo(drawn, drawn.locator("#copy"), 0.6);
  await press(drawn);
  await drawn.evaluate(() => (document.getElementById("copy").textContent = "Copied"));
  await holdUntil(drawn, 13);

  /* 13-26s: paste it on the home page */
  const box = site.locator("#home-input");
  const check = site.locator("form", { has: box }).getByRole("button", { name: "Check" });
  caption("Open Trustek. Free, no account.");
  await holdUntil(site, 17.5);
  caption("Paste the message and press Check.");
  await scrollTo(box, cut.touch ? 90 : 60);
  await moveTo(site, box);
  await press(site);
  await box.focus();
  await hold(site, 0.6);
  await box.fill(MESSAGE);
  await hold(site, 2.4);
  await moveTo(site, check);
  await press(site);

  /* the check: the real answer, let through after a wait like the live site's */
  let release;
  const waited = new Promise((resolve) => (release = resolve));
  await site.route("**/check-message", async (route) => {
    const response = await route.fetch();
    await waited;
    await route.fulfill({ response });
  });
  await click(check);
  const working = site.locator(".working");
  await working.waitFor();
  await site.evaluate(() => {
    const bottom = document.querySelector(".working").getBoundingClientRect().bottom + scrollY;
    window.scrollTo(0, Math.max(0, bottom + 30 - innerHeight));
  });
  caption("It checks the wording, links and numbers.");
  await animate(site, CHECK_SECONDS, (t) =>
    site.evaluate((ms) => document.getAnimations().forEach((a) => (a.pause(), (a.currentTime = ms))), t * CHECK_SECONDS * 1000),
  );
  release();

  /* 26-60s: the warning, the helpline, the reasons, what to do */
  const verdict = site.getByRole("heading", { name: "Likely dangerous" }).first();
  await verdict.waitFor();
  await site.evaluate(() => window.scrollTo(0, 0));
  caption("The answer: likely dangerous. Don't call. Don't pay.");
  // The marker pen goes over the giveaway words, moved along by the film's own clock.
  const pen = (seconds) =>
    site.evaluate((ms) => document.getAnimations().filter((a) => a.animationName === "pen").forEach((a) => (a.pause(), (a.currentTime = ms))), seconds * 1000);
  await pen(0);
  await hold(site, 0.8);
  await animate(site, 2.6, (t) => pen(t * 2.6));
  await holdUntil(site, 32.5);
  caption("Already paid? Call 1930 at once.", "National Cyber Crime Helpline");
  await scrollTo(site.getByText("Lost money or shared details?").first(), 16);
  await holdUntil(site, 38);

  const details = site.getByRole("button", { name: "See the full report" });
  caption("Want to know why? Open the full report.");
  await scrollTo(details, cut.height * 0.55, 0.9);
  await moveTo(site, details, 0.8);
  await press(site);
  await click(details);
  const why = site.getByRole("heading", { name: "Why we think so" }).first();
  await why.waitFor();
  await hold(site, 0.5);
  await scrollTo(why, 20, 1.3);
  await hold(site, 0.4);
  caption("It matches a known scam: the fake electricity bill threat.");
  await holdUntil(site, 48.5);
  caption("And it tells you what to do instead.");
  await scrollTo(site.getByRole("heading", { name: "What to do" }).first(), 20);
  await holdUntil(site, 54.5);

  await draw(endScene);
  caption("Check before you click, call or pay.");
  await holdUntil(drawn, LENGTH);

  /* ---- captions are drawn once each, then everything is encoded in one pass ---- */
  const videoWidth = cut.width * cut.scale;
  const videoHeight = cut.height * cut.scale + cut.band;
  const band = await browser.newPage({ viewport: { width: videoWidth, height: cut.band } });
  await band.goto(`${SITE}/robots.txt`);
  await band.setContent(captionScene(cut), { waitUntil: "load" });
  const bands = [];
  for (const [i, c] of captions.entries()) {
    await band.evaluate(async ([text, small]) => {
      document.querySelector("b").textContent = text;
      document.querySelector("small").textContent = small;
      await document.fonts.ready;
    }, [c.text, c.small]);
    const file = path.join(dir, `caption-${i}.jpg`);
    await band.screenshot({ path: file, type: "jpeg", quality: 95 });
    bands.push({ file, frames: (captions[i + 1]?.from ?? clock) - c.from });
  }
  const list = (items, file) => {
    // The last still is named twice because the concat reader ignores the final duration.
    const lines = items.map((s) => `file '${s.file}'\nduration ${(s.frames / FPS).toFixed(6)}`);
    fs.writeFileSync(file, `ffconcat version 1.0\n${lines.join("\n")}\nfile '${items.at(-1).file}'\n`);
    return file;
  };
  const target = path.join(OUT, `demo-${name}.mp4`);
  execFileSync("ffmpeg", [
    "-y", "-loglevel", "error",
    "-f", "concat", "-safe", "0", "-i", list(stills, path.join(dir, "site.txt")),
    "-f", "concat", "-safe", "0", "-i", list(bands, path.join(dir, "captions.txt")),
    "-filter_complex", `[0]fps=${FPS}[a];[1]fps=${FPS}[b];[b][a]vstack,scale=in_color_matrix=bt601:in_range=full:out_color_matrix=bt709:out_range=limited:flags=accurate_rnd+full_chroma_int+bicubic,format=yuv420p`,
    "-t", String(LENGTH), "-c:v", "libx264", "-crf", "21", "-preset", "slow", "-tune", "animation",
    "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", target,
  ]);
  // The poster is the warning itself, the moment the demo is about.
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", "31", "-i", target, "-frames:v", "1", "-q:v", "9", path.join(OUT, `demo-${name}.jpg`)]);
  fs.rmSync(dir, { recursive: true });
  await context.close();
  await band.close();
  console.log(`${target}: ${videoWidth}x${videoHeight}, ${(fs.statSync(target).size / 1e6).toFixed(1)} MB`);
  console.log(captions.map((c) => `  ${(c.from / FPS).toFixed(1)}s ${c.text}`).join("\n"));
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const name of process.argv[2] ? [process.argv[2]] : Object.keys(CUTS)) await record(browser, name);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
