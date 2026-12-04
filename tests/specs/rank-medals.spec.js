const { test, expect, openApp } = require("./fixtures");

test("city panel shows rank medals tiered by national rank", async ({ page, errors }) => {
  await openApp(page);
  await page.evaluate(() => { const a = window.__app; a.flyTo(a.cities.find((c) => c.id === "11680")); });
  const medals = page.locator("#city-panel .cp-medals .medal");
  await expect(medals).toHaveCount(5);
  const grdp = medals.nth(1);
  await expect(grdp).toHaveClass(/\bgold\b/);
  await expect(grdp).toHaveAttribute("title", /전국 230개 시군구 중 1위/);
  await expect(page.locator("#city-panel .cp-size small")).toHaveText(/만/);
  // every tier class matches its rank
  const bad = await medals.evaluateAll((ns) => ns.filter((n) => {
    const r = +n.title.match(/(\d+)위/)[1], t = r <= 10 ? "gold" : r <= 30 ? "silver" : r <= 80 ? "bronze" : "pewter";
    return !n.classList.contains(t);
  }).length);
  expect(bad).toBe(0);
});
