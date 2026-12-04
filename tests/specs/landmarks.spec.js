// Landmarks (data/landmarks.json → landmarks.js, drawn with sprites.js): the data is sound, the sprites show on the
// map with a tooltip, the 지도 표시 toggle hides them, and a city's panel lists its own.
const { test, expect, openApp, badTokens } = require("./fixtures");

test("landmarks.json: known categories and sprites, on land, in a real city", async ({ page, errors }) => {
  await openApp(page);
  const problems = await page.evaluate(async () => {
    const [doc, { SPRITES, isBridge }] = await Promise.all([fetch("data/landmarks.json").then((r) => r.json()), import("./js/sprites.js")]);
    const { W, cities } = window.__app, ids = new Set(cities.map((c) => c.id)), out = [], seen = new Set();
    if (doc.items.length < 80) out.push(`only ${doc.items.length} landmarks`);
    for (const lm of doc.items) {
      const p = (m) => out.push(`${lm.name}: ${m}`);
      if (seen.has(lm.id) || seen.has(lm.name)) p("duplicate"); seen.add(lm.id); seen.add(lm.name);
      if (!doc.cats[lm.cat]) p(`category ${lm.cat}`);
      if (!SPRITES.includes(lm.sprite)) p(`sprite ${lm.sprite}`);
      if (!(W.owner[lm.cell] >= 0)) p(`cell ${lm.cell} is not land`);
      if (!ids.has(lm.city)) p(`city ${lm.city}`);
      if (!(lm.tier === 1 || lm.tier === 2 || lm.tier === 3)) p(`tier ${lm.tier}`);
      // tier 3 = a place the 시군구 features on its own tourism pages: it carries that page
      if (lm.tier === 3 && !/^https?:\/\/[^ ]+$/.test(lm.src || "")) p(`no source page (${lm.src})`);
      if (!lm.blurb) p("no blurb");
      if (isBridge(lm.sprite) && !(lm.line?.length === 4)) p("bridge without its line");
      // the point is within a few tiles of its cell (cell = nearest land to the point)
      const dx = lm.x - Math.sqrt(3) * ((lm.cell % W.cols) + 0.5 * (Math.floor(lm.cell / W.cols) & 1)), dy = lm.y - 1.5 * Math.floor(lm.cell / W.cols);
      if (Math.hypot(dx, dy) > 5) p(`point ${Math.hypot(dx, dy).toFixed(1)} km from its cell`);
    }
    return out;
  });
  expect(problems).toEqual([]);
});

test("Seoul close up shows landmark sprites with a tooltip; the toggle hides them", async ({ page, errors }) => {
  await openApp(page, "l=terrain&v=212,124,45");
  await page.waitForFunction(() => window.__app.placer.boxes.filter((b) => b.kind === "landmark").length >= 5);
  const lm = await page.evaluate(() => window.__app.placer.boxes.find((b) => b.kind === "landmark" && b.box[0] > 300 && b.box[2] < 1000 && b.box[1] > 120 && b.box[3] < 700));
  expect(lm).toBeTruthy();
  const box = await page.locator("#map").boundingBox();
  await page.mouse.move(box.x + (lm.box[0] + lm.box[2]) / 2, box.y + lm.box[1] + (lm.box[3] - lm.box[1]) * 0.55);
  const tip = page.locator("#tooltip");
  await expect(tip).toBeVisible();
  await expect(tip).toContainText(lm.name);
  expect(badTokens(await tip.innerText())).toEqual([]);
  await page.locator("#tg-landmarks").uncheck();
  await expect.poll(() => page.evaluate(() => window.__app.placer.boxes.filter((b) => b.kind === "landmark").length)).toBe(0);
  await page.locator("#tg-landmarks").check();
  await expect.poll(() => page.evaluate(() => window.__app.placer.boxes.filter((b) => b.kind === "landmark").length)).toBeGreaterThan(4);
});

test("a city's panel lists its landmarks and a card flies to one", async ({ page, errors }) => {
  await openApp(page, "l=terrain&c=47170"); // 안동시: 임청각, 도산서원, 병산서원, 하회탈
  const cards = page.locator("#sec-landmarks .lm-card");
  await expect(cards.first()).toBeVisible();
  expect(await cards.count()).toBeGreaterThanOrEqual(4);
  await expect(page.locator("#sec-landmarks")).toContainText("도산서원");
  await expect(page.locator('.cp-nav [data-to="sec-landmarks"]')).toHaveCount(1);
  const before = await page.evaluate(() => ({ ...window.__app.cam }));
  await page.locator("#sec-landmarks .lm-card", { hasText: "도산서원" }).click();
  await expect.poll(() => page.evaluate(() => window.__app.cam.x)).not.toBe(before.x);
  await expect.poll(() => page.evaluate(() => window.__app.placer.boxes.some((b) => b.kind === "landmark" && b.name === "도산서원"))).toBe(true);
});

test("places from the city's own tourism pages show in its panel with their source", async ({ page, errors }) => {
  const id = await (async () => { await openApp(page); return page.evaluate(async () => {
    const doc = await fetch("data/landmarks.json").then((r) => r.json());
    return doc.items.find((lm) => lm.tier === 3)?.city; }); })();
  expect(id).toBeTruthy();
  await openApp(page, `l=terrain&c=${id}`);
  const src = page.locator("#sec-landmarks .lm-src a").first();
  await expect(src).toBeVisible();
  expect(await src.getAttribute("href")).toMatch(/^https?:\/\//);
  expect(await src.getAttribute("rel")).toContain("noopener");
});
