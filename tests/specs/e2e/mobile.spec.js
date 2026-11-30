// Phone layout: bottom-sheet city panel (grip tap / drag), lens rail and full list, pinch zoom.
const { test, expect, openApp, badTokens } = require("../fixtures");
test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

async function openCity(page, q) {
  await page.locator("#search").tap();
  await page.keyboard.type(q);
  await page.locator("#search-results li").first().tap();
  await expect(page.locator("#city-panel")).toBeVisible();
}
const sheetH = (page) => page.locator("#city-panel").evaluate((p) => p.getBoundingClientRect().height);
const stageH = (page) => page.locator("#stage").evaluate((s) => s.clientHeight);

test("도시 시트: 반쯤 열림 → 손잡이 탭으로 펼침·접기 → 아래로 끌어 닫기", async ({ page, errors }) => {
  await openApp(page);
  await openCity(page, "대구 중구");
  const H = await stageH(page);
  const h0 = await sheetH(page);
  expect(h0 / H).toBeGreaterThan(0.4); expect(h0 / H).toBeLessThan(0.65);
  const grip = page.locator("#city-panel .sheet-grip");
  await grip.tap();
  await expect.poll(async () => (await sheetH(page)) / H).toBeGreaterThan(0.9);
  await expect(grip).toHaveAttribute("aria-expanded", "true");
  await grip.tap();
  await expect.poll(async () => (await sheetH(page)) / H).toBeLessThan(0.65);
  expect(badTokens(await page.locator("#city-panel").innerText())).toEqual([]);
  // drag the grip down with a finger to close
  await page.waitForTimeout(400); // let the collapse transition settle
  const b = await grip.boundingBox();
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
  for (let k = 1; k <= 10; k++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + (H * 0.4 * k) / 10, id: 1 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page.locator("#city-panel")).toBeHidden();
});

test("렌즈 레일: 칩 하나 누르기 → 손잡이로 전체 목록 열고 고르기 → 목록 닫힘", async ({ page, errors }) => {
  await openApp(page, "terrain");
  const chip = page.locator('#lens-dock .lens-btn[data-id="density"]');
  await chip.scrollIntoViewIfNeeded();
  await chip.tap();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await page.locator("#lens-dock .dock-handle").tap();
  await expect(page.locator("#lens-dock")).toHaveClass(/open/);
  const pick = page.locator('#lens-dock .lens-btn[data-id="old_share"]');
  await pick.scrollIntoViewIfNeeded();
  await pick.tap();
  await expect(pick).toHaveAttribute("aria-pressed", "true");
  if (await page.locator("#lens-dock").evaluate((d) => d.classList.contains("open"))) await page.locator("#lens-dock .dock-handle").tap();
  await expect(page.locator("#lens-dock")).not.toHaveClass(/open/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(376);
});

test("두 손가락 핀치로 확대하고, 확대 후 한 손가락 탭으로 도시를 연다", async ({ page, errors }) => {
  await openApp(page, "terrain");
  const cdp = await page.context().newCDPSession(page);
  const box = await page.locator("#map").boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height * 0.35;
  const s0 = await page.evaluate(() => window.__app.cam.s);
  const touch = (type, d) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }] });
  await touch("touchStart", 20);
  for (let d = 30; d <= 140; d += 10) await touch("touchMove", d);
  await touch("touchEnd", 0);
  const s1 = await page.evaluate(() => window.__app.cam.s);
  expect(s1 / s0, `pinch scale ${s0} → ${s1}`).toBeGreaterThan(2.5);
  await expect(page.locator("#city-panel")).toBeHidden(); // the pinch itself must not open a city
  // a tap after zooming opens whatever city is under the finger
  for (const [fx, fy] of [[0.5, 0.35], [0.4, 0.3], [0.6, 0.4], [0.5, 0.25]]) {
    await page.touchscreen.tap(box.x + box.width * fx, box.y + box.height * fy);
    if (await page.locator("#city-panel").isVisible()) break;
  }
  await expect(page.locator("#city-panel")).toBeVisible();
});
