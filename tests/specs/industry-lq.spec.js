const { test, expect, openApp, badTokens } = require("./fixtures");

test("city panel lists specialised industries by location quotient", async ({ page, errors }) => {
  await openApp(page);
  await page.evaluate(() => { const a = window.__app; a.flyTo(a.cities.find((c) => c.id === "11680")); });
  const sec = page.locator("#city-panel #sec-lq");
  await expect(sec).toBeVisible();
  await expect(page.locator('#city-panel .cp-nav [data-to="sec-lq"]')).toHaveText("특화 산업");
  const rows = sec.locator("tbody tr");
  expect(await rows.count()).toBeGreaterThan(2);
  expect(await rows.count()).toBeLessThanOrEqual(8);
  // sorted by LQ, highlighted from 1.2 up
  const lqs = await sec.locator("td.lq").allInnerTexts();
  const nums = lqs.map(Number);
  expect(nums).toEqual([...nums].sort((a, b) => b - a));
  const hiOk = await rows.evaluateAll((ns) => ns.every((n) => n.classList.contains("hi") === (+n.querySelector(".lq").textContent >= 1.2)));
  expect(hiOk).toBe(true);
  await expect(sec.locator("tbody th[title]").first()).toHaveAttribute("title", /정보통신/);
  await expect(sec).toContainText("DT_6BD1135");
  expect(badTokens(await sec.innerText())).toEqual([]);
});
