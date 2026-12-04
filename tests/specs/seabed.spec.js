// 바다 수심 (data/bathymetry.json → seabed.js): the depth levels are sound, the 동해 basin is deeper than the 서해,
// and hovering the open sea names it with its depth band.
const { test, expect, openApp, badTokens } = require("./fixtures");

test("bathymetry.json: ascending levels, rings in the drawn world, 동해 deeper than 서해", async ({ page, errors }) => {
  await openApp(page);
  const r = await page.evaluate(async () => {
    const [d, sur, { makeSeabed }] = await Promise.all([fetch("data/bathymetry.json").then((x) => x.json()), fetch("data/surround.json").then((x) => x.json()), import("./js/seabed.js")]);
    const out = [];
    const lv = d.bands.map((b) => b.depth);
    if (lv.some((v, k) => k && v <= lv[k - 1])) out.push(`levels not ascending: ${lv}`);
    const [x0, y0, x1, y1] = sur.bounds;
    for (const b of d.bands) for (const ring of b.rings) for (let j = 0; j < ring.length; j += 2) if (ring[j] < x0 - 2 || ring[j] > x1 + 2 || ring[j + 1] < y0 - 2 || ring[j + 1] > y1 + 2) { out.push(`${b.depth} m ring outside the world`); break; }
    const S = makeSeabed(d), at = (t) => { const l = sur.labels.find((q) => q.text === t); return S.bandAt(l.x, l.y); };
    return { out, east: at("동해"), west: at("서해"), source: d.source?.org };
  });
  expect(r.out).toEqual([]);
  expect(r.east).toBeGreaterThanOrEqual(6); // 1000 m and deeper
  expect(r.west).toBeLessThanOrEqual(3); // 100 m or shallower
  expect(r.east).toBeGreaterThan(r.west);
  expect(r.source).toBeTruthy();
});

test("hovering the open sea names the sea and its depth", async ({ page, errors }) => {
  await openApp(page, "l=terrain");
  await page.waitForTimeout(300);
  const pt = await page.evaluate(async () => {
    const sur = await fetch("data/surround.json").then((x) => x.json());
    const u = sur.labels.find((q) => q.text === "울릉도"), { cam } = window.__app;
    return [(u.x - 30 - cam.x) * cam.s, (u.y + 25 - cam.y) * cam.s];
  });
  const box = await page.locator("#map").boundingBox();
  await page.mouse.move(box.x + pt[0], box.y + pt[1]);
  const tip = page.locator("#tooltip");
  await expect(tip).toBeVisible();
  await expect(tip).toContainText("동해");
  await expect(tip).toContainText("수심");
  expect(badTokens(await tip.innerText())).toEqual([]);
});
