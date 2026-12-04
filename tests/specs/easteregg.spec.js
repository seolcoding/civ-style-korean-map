// 이스터에그 (easteregg.js): a click on 부산 해운대구 on the map brings up the maker's "위인 탄생" card once a session.
// It is not modal (the city panel stays usable), Esc closes it, and a link that opens 해운대구 does not show it.
const { test, expect, openApp, badTokens } = require("./fixtures");

// screen point of a tile of the city, well inside the map, after flying to it
async function clickCity(page, id) {
  await page.evaluate((id) => window.__app.flyTo(window.__app.cities.find((c) => c.id === id)), id);
  await page.waitForTimeout(900); // the fly animation
  const pt = await page.evaluate((id) => {
    const A = window.__app, c = A.cities.find((o) => o.id === id), r = document.getElementById("map").getBoundingClientRect();
    const xs = [A.G.cx[c.centre], ...c.cells.map((i) => A.G.cx[i])], ys = [A.G.cy[c.centre], ...c.cells.map((i) => A.G.cy[i])];
    for (let k = 0; k < xs.length; k++) {
      const x = (xs[k] - A.cam.x) * A.cam.s, y = (ys[k] - A.cam.y) * A.cam.s;
      if (x > 360 && x < r.width - 480 && y > 120 && y < r.height - 120) return [r.x + x, r.y + y];
    }
    return null;
  }, id);
  expect(pt).toBeTruthy();
  await page.keyboard.down("Shift"); // reach the city even when the map is in 시도 view
  await page.mouse.click(pt[0], pt[1]);
  await page.keyboard.up("Shift");
}

test("clicking 해운대구 shows the maker card once; it is dismissible and not modal", async ({ page, errors }) => {
  await openApp(page, "l=terrain");
  await clickCity(page, "26350");
  await expect.poll(() => page.evaluate(() => window.__app.state.selected?.id)).toBe("26350");
  const card = page.locator("#great-person");
  await expect(card).toBeVisible();
  await expect(card).toContainText("설코딩");
  await expect(card).toContainText("위인 탄생");
  expect(badTokens(await card.innerText())).toEqual([]);
  await expect(card.locator('a[href="https://github.com/seolcoding"]')).toBeVisible();
  // the panel is still there and usable
  await expect(page.locator("#city-panel")).toBeVisible();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  await expect(page.locator("#city-panel")).toBeVisible(); // Esc took the card, not the panel
  // once a session: another click on 해운대구 does not bring it back
  await page.evaluate(() => window.__app.cities && document.querySelector("#city-panel .cp-close").click());
  await clickCity(page, "26350");
  await expect.poll(() => page.evaluate(() => window.__app.state.selected?.id)).toBe("26350");
  await page.waitForTimeout(300);
  await expect(card).toHaveCount(0);
});

test("the card's 문의 button opens the 정보 dialog; other cities and links never show it", async ({ page, errors }) => {
  await openApp(page, "l=terrain&c=26350"); // a link to 해운대구: no card
  await expect(page.locator("#city-panel")).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.locator("#great-person")).toHaveCount(0);
  await clickCity(page, "26260"); // 부산 동래구
  await expect.poll(() => page.evaluate(() => window.__app.state.selected?.id)).toBe("26260");
  await expect(page.locator("#great-person")).toHaveCount(0);
  await clickCity(page, "26350");
  await page.locator("#great-person [data-gp=about]").click();
  await expect(page.locator("#about-dialog")).toBeVisible();
  await expect(page.locator("#about-dialog")).toContainText("설코딩");
  await expect(page.locator("#great-person")).toHaveCount(0);
});
