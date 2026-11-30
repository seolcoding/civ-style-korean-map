const { test, expect, openApp, badTokens } = require("./fixtures");

test("page loads, map draws, top bar filled", async ({ page, errors }) => {
  await openApp(page);
  await expect(page).toHaveTitle(/대한민국/);
  await expect(page.locator("#nation-yields .yield")).toHaveCount(7);
  expect(badTokens(await page.locator("#topbar").innerText())).toEqual([]);
  // canvas is not blank: sample pixels and require more than one colour
  const colours = await page.evaluate(() => {
    const c = document.getElementById("map"), g = c.getContext("2d");
    const seen = new Set();
    for (let y = 0.1; y < 1; y += 0.1) for (let x = 0.1; x < 1; x += 0.1) seen.add(g.getImageData(c.width * x | 0, c.height * y | 0, 1, 1).data.join(","));
    return seen.size;
  });
  expect(colours).toBeGreaterThan(3);
  await expect(page.locator("#lens-dock .lens-btn[data-id]")).not.toHaveCount(0);
  await expect(page.locator('#lens-dock .lens-btn[aria-pressed="true"]')).toHaveAttribute("data-id", "terrain");
});

test("deep link #hash selects that lens", async ({ page, errors }) => {
  await openApp(page);
  const ids = await page.locator("#lens-dock .lens-btn[data-id]").evaluateAll((bs) => bs.map((b) => b.dataset.id));
  const pick = ids.find((id) => id.startsWith("t_")) || ids[2];
  await openApp(page, pick);
  await page.reload();
  await page.waitForFunction(() => window.__app && !document.getElementById("loading"));
  await expect(page.locator('#lens-dock .lens-btn[aria-pressed="true"]')).toHaveAttribute("data-id", pick);
});

test("unknown hash falls back to terrain", async ({ page, errors }) => {
  await openApp(page, "no_such_lens");
  await expect(page.locator('#lens-dock .lens-btn[aria-pressed="true"]')).toHaveAttribute("data-id", "terrain");
});

test("narrow viewport still loads", async ({ page, errors }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page);
  await expect(page.locator("#map")).toBeVisible();
});

test("sources dialog lists sources", async ({ page, errors }) => {
  await openApp(page);
  await page.click("#btn-sources");
  await expect(page.locator("#sources-dialog")).toBeVisible();
  expect(await page.locator("#sources-list li").count()).toBeGreaterThan(3);
  expect(badTokens(await page.locator("#sources-list").innerText())).toEqual([]);
});

test("advisors report has no broken values", async ({ page, errors }) => {
  await openApp(page);
  await page.click("#btn-advisors");
  const dlg = page.locator("#advisors-dialog");
  await expect(dlg).toBeVisible();
  expect(await dlg.locator(".advisor").count()).toBeGreaterThanOrEqual(5);
  expect(badTokens(await dlg.innerText())).toEqual([]);
  // a city link flies to the city
  const link = dlg.locator("a[data-city]").first();
  const name = await link.innerText();
  await link.click();
  await expect(dlg).toBeHidden();
  await expect(page.locator("#city-panel h2")).toHaveText(name);
});
