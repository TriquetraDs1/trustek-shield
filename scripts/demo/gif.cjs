/**
 * Films the short, looping README demo (public/demo/demo.gif) from the running site.
 *
 *   npm run dev -- --port 5199            (in another terminal)
 *   node scripts/demo/gif.cjs
 *
 * Needs ffmpeg and Playwright with Chromium, like record.cjs, which makes the longer home page video.
 * Every frame is a screenshot of the real pages answering the real check. The message is made up.
 */
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const SITE = process.env.DEMO_SITE || "http://localhost:5199";
const TARGET = path.join(__dirname, "../../public/demo/demo.gif");
const FPS = 12.5; // GIF delays are whole hundredths of a second, so 0.08 s a frame plays evenly
/** The dev server answers at once. Opening the live link took 3.7 to 4.9 seconds (2026-12-29), so show a wait. */
const CHECK_SECONDS = 2.4;

const MESSAGE =
  "Dear consumer, your electricity will be disconnected tonight at 9.30 pm because your last month bill was not updated. Call our electricity officer immediately on 98XXXXXX10 and pay Rs 10 to update your bill. Thank you.";

const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trustek-gif-"));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 860, height: 540 }, deviceScaleFactor: 1.5, colorScheme: "light", locale: "en-IN", timezoneId: "Asia/Kolkata" });
    const stills = [];
    const shoot = async (seconds) => {
      const file = path.join(dir, `${String(stills.length).padStart(4, "0")}.png`);
      await page.screenshot({ path: file });
      stills.push({ file, seconds });
    };
    const animate = async (seconds, step) => {
      const frames = Math.round(seconds * FPS);
      for (let i = 1; i <= frames; i++) {
        await step(i / frames);
        await shoot(1 / FPS);
      }
    };

    let at = { x: 700, y: 470 };
    const point = (x, y, size = 1) =>
      page.evaluate(([x, y, size]) => {
        let el = document.getElementById("demo-pointer");
        if (!el) {
          el = document.createElement("div");
          el.id = "demo-pointer";
          Object.assign(el.style, { position: "fixed", left: "0", top: "0", zIndex: "99999", pointerEvents: "none" });
          el.innerHTML = '<svg width="24" height="30" viewBox="0 0 24 30" style="display:block"><path d="M2 2v22l6-5 4 9 4-2-4-9h8z" fill="#171b2b" stroke="#fff" stroke-width="2"/></svg>';
          document.documentElement.append(el);
        }
        el.style.transform = `translate(${x}px,${y}px) scale(${size})`;
      }, [x, y, size]);
    /** Glide to the target, press it, then take the pointer away so it never covers the text. */
    const press = async (target) => {
      const box = await target.boundingBox();
      const from = at;
      at = { x: box.x + Math.min(box.width * 0.5, 160), y: box.y + box.height * 0.6 };
      await animate(0.7, (t) => point(from.x + (at.x - from.x) * ease(t), from.y + (at.y - from.y) * ease(t)));
      await point(at.x, at.y, 0.75);
      await shoot(0.16);
      await page.evaluate(() => document.getElementById("demo-pointer").remove());
    };
    const scrollTo = async (target, gap, seconds) => {
      const [from, to] = await target.evaluate((el, gap) => {
        const max = document.documentElement.scrollHeight - innerHeight;
        return [scrollY, Math.max(0, Math.min(max, scrollY + el.getBoundingClientRect().top - gap))];
      }, gap);
      await animate(seconds, (t) => page.evaluate((y) => window.scrollTo(0, y), from + (to - from) * ease(t)));
    };
    const click = async (target) => {
      await target.click();
      await page.mouse.move(1, 1);
    };

    await page.goto(SITE, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    const box = page.locator("#home-input");
    const check = page.locator("form", { has: box }).getByRole("button", { name: "Check" });
    // Start where the box and its button are both in view, so nothing has to scroll before the paste.
    await check.evaluate((el) => window.scrollTo(0, Math.max(0, scrollY + el.getBoundingClientRect().bottom + 24 - innerHeight)));
    await shoot(1.2);
    await press(box);
    await box.fill(MESSAGE);
    await shoot(2.2);
    await press(check);

    let release;
    const waited = new Promise((resolve) => (release = resolve));
    await page.route("**/check-message", async (route) => {
      const response = await route.fetch();
      await waited;
      await route.fulfill({ response });
    });
    await click(check);
    await page.locator(".working").waitFor();
    await page.evaluate(() => {
      const bottom = document.querySelector(".working").getBoundingClientRect().bottom + scrollY;
      window.scrollTo(0, Math.max(0, bottom + 30 - innerHeight));
    });
    await animate(CHECK_SECONDS, (t) =>
      page.evaluate((ms) => document.getAnimations().forEach((a) => (a.pause(), (a.currentTime = ms))), t * CHECK_SECONDS * 1000),
    );
    release();

    await page.getByRole("heading", { name: "Likely dangerous" }).first().waitFor();
    await page.evaluate(() => window.scrollTo(0, 0));
    // The marker pen goes over the giveaway words, moved along by the film's own clock.
    const pen = (seconds) =>
      page.evaluate((ms) => document.getAnimations().filter((a) => a.animationName === "pen").forEach((a) => (a.pause(), (a.currentTime = ms))), seconds * 1000);
    await pen(0);
    await shoot(0.6);
    await animate(2, (t) => pen(t * 2));
    await shoot(1.6);
    const details = page.getByRole("button", { name: "See the full report" });
    await scrollTo(details, 420, 0.6);
    await press(details);
    await click(details);
    const why = page.getByRole("heading", { name: "Why we think so" }).first();
    await why.waitFor();
    await page.waitForTimeout(400);
    await scrollTo(why, 20, 1);
    await shoot(5);

    const list = path.join(dir, "list.txt");
    // The last still is named twice because the concat reader ignores the final duration.
    fs.writeFileSync(list, `ffconcat version 1.0\n${stills.map((s) => `file '${s.file}'\nduration ${s.seconds.toFixed(3)}`).join("\n")}\nfile '${stills.at(-1).file}'\n`);
    execFileSync("ffmpeg", [
      "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list,
      "-filter_complex", `fps=${FPS},split[a][b];[a]palettegen=max_colors=96:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`,
      "-loop", "0", TARGET,
    ]);
    const seconds = stills.reduce((sum, s) => sum + s.seconds, 0);
    console.log(`${TARGET}: ${seconds.toFixed(1)}s, ${(fs.statSync(TARGET).size / 1e6).toFixed(2)} MB`);
  } finally {
    await browser.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
