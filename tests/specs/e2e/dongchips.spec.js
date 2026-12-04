// 행정동 칩: with a city open and the map zoomed in, a chip on each 행정동 (population + one more figure) that claims its
// place in the placer, hides at low zoom, follows the lens and opens that 동 when pressed.
const { test, expect, openApp } = require("../fixtures");

const chips = (page) => page.evaluate(() => window.__app.dongChips.hits.map((h) => ({ k: h.k, name: h.name, box: h.box })));

test("강남구를 확대하면 동 칩이 겹치지 않게 뜨고, 누르면 그 동이 열린다", async ({ page, errors }) => {
  await openApp(page, "l=terrain&c=11680");
  await expect.poll(async () => (await chips(page)).length, { timeout: 15_000 }).toBeGreaterThan(4);
  const list = await chips(page);
  // every chip is in the placer and no two placed boxes overlap
  const overlaps = await page.evaluate(() => {
    const B = window.__app.placer.boxes, bad = [];
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const a = B[i].box, b = B[j].box, ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), oy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
      if (ox > 1 && oy > 1 && (B[i].kind === "dong" || B[j].kind === "dong")) bad.push(`${B[i].kind}:${B[i].name} × ${B[j].kind}:${B[j].name}`);
    }
    return { bad, dong: B.filter((b) => b.kind === "dong").length };
  });
  expect(overlaps.bad).toEqual([]);
  expect(overlaps.dong).toBe(list.length);
  // press one: that 동 is opened and written to the address
  const c = list[0], box = await page.locator("#map").boundingBox();
  await page.mouse.click(box.x + (c.box[0] + c.box[2]) / 2, box.y + (c.box[1] + c.box[3]) / 2);
  await expect.poll(() => page.evaluate(() => window.__app.state.dong?.k)).toBe(c.k);
  await expect(page).toHaveURL(/c=11680&d=\d{10}/);
  await expect(page.locator("#sec-dong tr.on")).toContainText(c.name);
});

test("멀리서 보면 동 칩이 없고, 렌즈를 바꾸면 둘째 숫자가 따라간다", async ({ page, errors }) => {
  await openApp(page, "l=terrain&c=41110&v=213.5,160.9,30");
  await expect.poll(async () => (await chips(page)).length, { timeout: 15_000 }).toBeGreaterThan(3);
  // the chip's tip spells out both figures: 고령 비율 by default, 중위연령 on that lens
  const tipAt = async () => {
    const c = (await chips(page))[0], box = await page.locator("#map").boundingBox();
    await page.mouse.move(box.x + (c.box[0] + c.box[2]) / 2, box.y + (c.box[1] + c.box[3]) / 2);
    await expect(page.locator("#tooltip")).toContainText(c.name);
    return page.locator("#tooltip").innerText();
  };
  expect(await tipAt()).toContain("고령 비율");
  await page.evaluate(() => window.__app.setLens("median_age"));
  await page.mouse.move(5, 300);
  expect(await tipAt()).toContain("중위연령");
  // zoomed out to the whole country: no chips
  await page.evaluate(() => { window.__app.fit(); window.__app.draw(); });
  await expect.poll(async () => (await chips(page)).length).toBe(0);
});
