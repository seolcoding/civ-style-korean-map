// Top bar nation totals (yieldbar.js) and the lens shortcut L.
const { test, expect, openApp } = require("./fixtures");

test("top bar totals name their source and open their lens", async ({ page, errors }) => {
  await openApp(page);
  const chips = page.locator("#nation-yields button.yield");
  await expect(chips).toHaveCount(7);
  for (const k of ["people", "food", "production", "gold", "science", "culture"]) {
    const t = await page.locator(`#nation-yields [data-k="${k}"]`).getAttribute("title");
    expect(t, k).toMatch(/출처: \S/);
  }
  await page.locator('#nation-yields [data-k="science"]').click();
  await expect(page.locator('#lens-dock .lens-btn[aria-pressed="true"]')).toHaveAttribute("data-id", "science");
  await expect(page.locator('#nation-yields [data-k="science"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator('#nation-yields [data-k="people"]').click();
  await expect(page.locator('#lens-dock .lens-btn[aria-pressed="true"]')).toHaveAttribute("data-id", "density");
  await expect(page.locator('#nation-yields [aria-pressed="true"]')).toHaveCount(1);
});

test("L steps to the next lens, not while typing; help lists it", async ({ page, errors }) => {
  await openApp(page);
  const ids = await page.locator("#lens-dock .lens-btn[data-id]").evaluateAll((bs) => bs.map((b) => b.dataset.id));
  await page.locator("#map").focus();
  await page.keyboard.press("l");
  await expect(page.locator('#lens-dock .lens-btn[aria-pressed="true"]')).toHaveAttribute("data-id", ids[1]);
  await page.locator("#search").focus();
  await page.keyboard.press("l");
  await expect(page.locator('#lens-dock .lens-btn[aria-pressed="true"]')).toHaveAttribute("data-id", ids[1]);
  await page.locator("#map").focus();
  await page.keyboard.press("?");
  await expect(page.locator("#help-dialog")).toContainText("다음 렌즈로 넘기기");
});

for (const vp of [{ width: 900, height: 800 }, { width: 390, height: 844 }]) {
  test(`top bar at ${vp.width}px: no page scroll, chips tall enough`, async ({ page, errors }) => {
    await page.setViewportSize(vp);
    await openApp(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(vp.width);
    const small = await page.locator("#nation-yields button").evaluateAll((bs) => bs.filter((b) => b.offsetParent).map((b) => b.getBoundingClientRect().height).filter((h) => h < 40));
    expect(small).toEqual([]);
  });
}
