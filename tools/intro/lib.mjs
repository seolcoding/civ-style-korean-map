// Shared helpers for the intro kit (docs/launch/intro-kit.md): open the live site in Playwright the way a first-time
// visitor sees it, minus the two first-visit notes, and wait until the map and its topics are ready.
// Playwright comes from tests/node_modules (cd tests && npm ci && npx playwright install chromium).
import { createRequire } from "module";
import path from "path";
import { fileURLToPath } from "url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const OUT = path.join(ROOT, "docs", "media", "intro");
export const SITE = process.env.INTRO_URL || "https://kankan.seolcoding.com/";
const require = createRequire(path.join(ROOT, "tests", "package.json"));
export const { chromium } = require("playwright");

export const DESKTOP = { viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 };
export const MOBILE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

// The 장면 note (bottom) and the one-line hint (top) open on a first visit and cover the map. Marking them as seen
// is the same state as pressing their close buttons once; nothing else of the site is changed.
export async function newPage(browser, opts) {
  const ctx = await browser.newContext({ ...opts, locale: "ko-KR", timezoneId: "Asia/Seoul", colorScheme: "dark" });
  await ctx.addInitScript(() => { try { localStorage.setItem("civ.scenes.seen", "1"); localStorage.setItem("kan.hint.seen", "1"); } catch { /* ignore */ } });
  const page = await ctx.newPage();
  return page;
}

export async function open(page, hash = "") {
  await page.goto(SITE + (hash ? "#" + hash : ""), { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__app && !document.getElementById("loading"), null, { timeout: 90_000 });
  await page.waitForLoadState("networkidle").catch(() => {});
  // the topic list fills a few seconds after the map shows
  await page.waitForFunction(() => document.querySelectorAll("#lens-dock .lens-btn[data-id]").length > 50, null, { timeout: 60_000 });
  await page.waitForTimeout(800);
}

export const settle = (page, ms = 1500) => page.waitForTimeout(ms);
export const whole = (page) => page.evaluate(() => { window.__app.fit(); window.__app.draw(); });

// South Korea filling the screen: fit(), then on a narrow screen zoom in around the middle of the 230 cities
// (fit() also takes in the north, which leaves the south small on a phone). `lift` moves the land up above the legend.
export const southKorea = (page, k = 1.55, lift = 0.08) => page.evaluate(([k, lift]) => {
  const a = window.__app, m = document.getElementById("map");
  a.fit();
  if (m.clientWidth < 800) {
    const xs = a.cities.map((c) => a.G.cx[c.centre]), ys = a.cities.map((c) => a.G.cy[c.centre]);
    const mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
    a.cam.s *= k;
    a.cam.x = mx - m.clientWidth / a.cam.s / 2;
    a.cam.y = my - m.clientHeight / a.cam.s / 2 + (m.clientHeight * lift) / a.cam.s;
  }
  a.draw();
}, [k, lift]);
