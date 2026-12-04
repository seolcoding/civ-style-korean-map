const { test, expect, openApp } = require("./fixtures");

// The 시도 strip in the legend: a dot names its place on hover, flies there on click; a kept range reads as a chip.
test("legend strip dots: tooltip, fly to the place, range chip", async ({ page, errors }) => {
  await openApp(page);
  await page.evaluate(() => window.__app.setLens("t_food"));
  await page.locator('#legend [data-unit="p"]').click();
  const dots = page.locator("#legend .sd[data-u]");
  await expect(dots).toHaveCount(16);
  const dot = dots.nth(5), u = await dot.getAttribute("data-u");
  await dot.hover();
  const tip = page.locator("#legend .sd-tip");
  await expect(tip).toBeVisible();
  const name = await page.evaluate((u) => window.__app.provinces.find((p) => "p" + p.id === u).name, u);
  await expect(tip).toContainText(name);
  await expect(tip).toContainText("ha");
  const s0 = await page.evaluate(() => window.__app.cam.s);
  await dot.click();
  await expect.poll(() => page.evaluate(() => window.__app.state.province?.name)).toBe(name);
  await expect.poll(() => page.evaluate(() => window.__app.cam.s)).toBeGreaterThan(s0);

  await page.evaluate(() => { window.__app.closeCity?.(); window.__app.fit(); });
  const h = await page.locator("#legend .hist").boundingBox();
  await page.mouse.move(h.x + h.width * 0.55, h.y + 2); await page.mouse.down();
  await page.mouse.move(h.x + h.width * 0.85, h.y + 2, { steps: 4 }); await page.mouse.up();
  await page.mouse.move(h.x + h.width / 2, h.y - 120);
  await expect(page.locator("#legend .hist-read")).toHaveClass(/pinned/);
  await expect(page.locator("#legend .hr-text")).toContainText("만 표시");
  await page.locator("#legend .hr-clear").click();
  await expect(page.locator("#legend .hist-read")).not.toHaveClass(/pinned/);
  await expect(page.locator("#legend .hr-clear")).toBeHidden();
});
