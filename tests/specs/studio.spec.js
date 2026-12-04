const { test, expect, openApp, badTokens } = require("./fixtures");
const crypto = require("crypto");

// 스튜디오 (js/studio.js): the owner's card-news and video maker. The real key is not in the repo; the tests swap
// site.json's hash for one of a test key.
const KEY = "test-studio-key";
const withKey = (page) => page.route("**/site.json", async (route) => {
  const res = await route.fetch(), j = await res.json();
  j.studio_lock = crypto.createHash("sha256").update(KEY).digest("hex");
  await route.fulfill({ response: res, json: j });
});

test("스튜디오: visitors never fetch it, and a wrong key shows nothing", async ({ page, errors }) => {
  const asked = [];
  page.on("request", (r) => { if (/studio/.test(r.url())) asked.push(r.url()); });
  await withKey(page);
  await openApp(page);
  expect(asked).toEqual([]);
  await openApp(page, "studio=wrong");
  await page.waitForTimeout(500);
  await expect(page.locator("#studio")).toHaveCount(0);
  await expect(page.locator("#topbar")).toBeVisible();
});

test("스튜디오: the key opens it, cards are drawn at the output size and zipped with a caption", async ({ page, errors }) => {
  await withKey(page);
  await openApp(page, `studio=${KEY}`);
  await page.waitForFunction(() => window.__studio);
  await expect(page.locator("#studio")).toBeVisible();
  await expect(page.locator("#topbar")).toBeHidden();
  expect(await page.evaluate(() => location.hash)).not.toContain(KEY); // the key leaves the address bar
  expect(await page.evaluate(() => document.getElementById("map").height)).toBe(1350); // 4:5 by default
  const n = await page.locator(".st-slides li").count();
  expect(n).toBeGreaterThanOrEqual(5); // cover, TOP 5 countdown, outro
  expect(badTokens(await page.locator(".st-slides").evaluate((ol) => [...ol.querySelectorAll("input, textarea")].map((x) => x.value).join("\n")))).toEqual([]);
  // an edit reaches the slide
  await page.locator('.st-slides li[data-k="0"] [data-f="title"]').fill("시험 제목");
  expect(await page.evaluate(() => window.__studio.slides[0].title)).toBe("시험 제목");
  const z = await page.evaluate(() => window.__studio.saveZip());
  expect(z.files.length).toBe(n + 1);
  expect(z.files).toContain("caption.txt");
  // 9:16 resizes the map box to the story shape
  await page.selectOption('#studio [name="format"]', "9:16");
  await expect.poll(() => page.evaluate(() => document.getElementById("map").height)).toBe(1920);
  // the other presets
  await page.click('[data-preset="city"]');
  await page.click("[data-make]");
  await expect(page.locator('.st-slides li[data-k="0"] [data-f="title"]')).not.toHaveValue("");
  await page.click('[data-preset="scenes"]');
  await page.click("[data-make]");
  expect(await page.locator(".st-slides li").count()).toBeGreaterThanOrEqual(3);
});

test("스튜디오: remembered on this browser, and a short video comes out", async ({ page, errors }) => {
  test.setTimeout(120_000);
  await withKey(page);
  await openApp(page, `studio=${KEY}`);
  await page.waitForFunction(() => window.__studio);
  await openApp(page, "studio"); // no key this time
  await page.waitForFunction(() => window.__studio);
  const v = await page.evaluate(async () => {
    const S = window.__studio;
    S.slides = S.slides.slice(0, 2); S.secPerSlide = 1; S.flySec = 0.5;
    return S.record({ save: false, fps: 12 });
  });
  expect(["mp4", "webm"]).toContain(v.ext);
  expect(v.bytes).toBeGreaterThan(10_000);
});
