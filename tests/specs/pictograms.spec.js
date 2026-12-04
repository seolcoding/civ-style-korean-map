// 시민 section of the city panel (pictograms.js): twenty figures per row, shares that add up, a national bar.
const { test, expect, openApp } = require("./fixtures");

test("citizens section: jobs and generations as 20 figures with a national bar", async ({ page, errors }) => {
  await openApp(page, "c=11680");
  const sec = page.locator("#city-panel #sec-citizens");
  await expect(sec).toBeVisible();
  await expect(sec.locator(".pg-row")).toHaveCount(2);
  const r = await sec.evaluate((s) => [...s.querySelectorAll(".pg-block")].map((b) => ({
    figs: b.querySelector(".pg-row").children.length,
    nat: [...b.querySelectorAll(".pg-bar i")].reduce((a, i) => a + parseFloat(i.style.width), 0),
    h: b.querySelector(".pg-row").getBoundingClientRect().height,
  })));
  for (const b of r) {
    expect(b.figs).toBe(20);
    expect(b.nat).toBeGreaterThan(99);
    expect(b.nat).toBeLessThan(101);
    expect(b.h).toBeGreaterThan(16);
  }
  await expect(sec).toContainText("한 명 ≈");
  await expect(sec).toContainText("65세 이상");
  await expect(page.locator('#city-panel .cp-nav [data-to="sec-citizens"]')).toHaveText("시민");
});
