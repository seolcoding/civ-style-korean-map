const { test, expect, openApp, badTokens } = require("./fixtures");

test("노인 보건시설 렌즈 이름이 목록과 범례에 나온다", async ({ page, errors }) => {
  await openApp(page);
  const btn = page.locator('#lens-dock .lens-btn[data-id="x_health_per_1000_elderly"]');
  await expect(btn.locator(".nm")).toHaveText("노인 보건시설");
  await btn.click();
  const legend = page.locator("#legend");
  await expect(legend).toContainText("노인 보건시설");
  await expect(legend).toContainText("곳/노인 천 명");
  expect(badTokens(await legend.innerText())).toEqual([]);
});
