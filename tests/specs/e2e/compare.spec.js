// 나란히 비교: up to four 시군구 put in from the city panel, laid out side by side in a dialog, kept in the link.
const { test, expect, openApp, badTokens } = require("../fixtures");

async function openCity(page, q) {
  await page.locator("#search").fill(q);
  await page.locator("#search-results li").first().click();
  await expect(page.locator("#city-panel h2")).toContainText(q);
}
const dlg = (page) => page.locator("#compare-dialog");

test("도시 패널에서 두 곳을 담고 나란히 본다", async ({ page, errors }) => {
  await openApp(page);
  await openCity(page, "강릉");
  await page.locator("#city-panel [data-compare]").click();
  await expect(page.locator("#city-panel [data-compare]")).toHaveAttribute("aria-pressed", "true");
  const tray = page.locator("#compare-tray");
  await expect(tray).toBeVisible();
  await expect(tray.locator(".ct-go")).toBeDisabled();
  await openCity(page, "해운대");
  await page.locator("#city-panel [data-compare]").click();
  await expect(tray.locator(".ct-chip")).toHaveCount(2);
  await tray.locator(".ct-go").click();
  await expect(dlg(page)).toBeVisible();
  await expect(dlg(page).locator("thead th")).toHaveCount(2);
  await expect(dlg(page).locator("tbody th", { hasText: "인구" }).first()).toBeVisible();
  expect(badTokens(await dlg(page).innerText())).toEqual([]);
  await expect(page).toHaveURL(/k=\d+,\d+/);
});

test("k= 링크로 열면 비교가 바로 뜨고, 빼면 링크도 바뀐다", async ({ page, errors }) => {
  await openApp(page, "l=terrain&k=11680,26350,47900");
  await expect(dlg(page)).toBeVisible();
  await expect(dlg(page).locator("thead th")).toHaveCount(3);
  await dlg(page).locator("thead th").nth(2).locator("[data-out]").click();
  await expect(dlg(page).locator("thead th")).toHaveCount(2);
  await expect(page).toHaveURL(/k=11680,26350(&|$)/);
  await dlg(page).locator(".cmp-city").first().click(); // the name goes to the city
  await expect(dlg(page)).toBeHidden();
  await expect(page.locator("#city-panel h2")).toContainText("강남구");
});

test("비교는 네 곳까지 담긴다", async ({ page, errors }) => {
  await openApp(page, "l=terrain&k=11680,26350,47900,11110,11140");
  await expect(dlg(page).locator("thead th")).toHaveCount(4);
  await page.keyboard.press("Escape");
  await openCity(page, "강릉");
  await expect(page.locator("#city-panel [data-compare]")).toBeDisabled();
});
