// 틀어 두기 (web/js/tour.js): 드라이브 and 이야기 play the map by themselves from rules over the loaded data.
const { test, expect, openApp, badTokens } = require("./fixtures");

const card = (page) => page.locator("#tour");
const text = (page) => page.evaluate(() => { const s = window.__app.tour.step; return { kicker: s.kicker, title: s.title, text: s.text }; });

test("이야기: a topic told from the whole country to the top town and on, with the topic's lens", async ({ page, errors }) => {
  await openApp(page);
  await page.click("#btn-tour");
  await expect(page.locator('#tour-menu [data-tour="drive"]')).toBeVisible();
  await page.click('#tour-menu [data-tour="story:chicken"]');
  await expect(card(page)).toBeVisible();
  await expect(page.locator("#tour .tr-title")).toHaveText("치킨집이 많은 동네");
  await expect.poll(() => page.evaluate(() => window.__app.state.lens)).toBe("x_chicken_per10k");
  // step 2: the 1위 town, in 도시 뷰, with its figure
  await page.evaluate(() => window.__app.tour.next());
  const top = await page.evaluate(() => [...window.__app.cities].filter((c) => c.chicken_per10k != null).sort((a, b) => b.chicken_per10k - a.chicken_per10k)[0]);
  await expect(page.locator("#tour .tr-title")).toHaveText(top.name.trim());
  await expect.poll(() => page.evaluate(() => window.__app.state.selected?.id), { timeout: 15_000 }).toBe(top.id);
  await expect.poll(() => page.evaluate(() => window.__app.cityView.on)).toBe(true);
  const t = await text(page);
  expect(t.text).toContain("인구 1만 명당 치킨집");
  expect(badTokens(JSON.stringify(t))).toEqual([]);
  // the history is not filled with each step
  const len = await page.evaluate(() => history.length);
  await page.evaluate(() => window.__app.tour.next());
  await page.evaluate(() => window.__app.tour.next());
  expect(await page.evaluate(() => history.length)).toBe(len);
  // Esc stops it and leaves the map as it is
  await page.keyboard.press("Escape");
  await expect(card(page)).toBeHidden();
  expect(await page.evaluate(() => window.__app.tour.on)).toBe(false);
  expect(errors).toEqual([]);
});

test("드라이브: stop after stop with “이런 곳 어떠세요?”, a hand on the map pauses it", async ({ page, errors }) => {
  await openApp(page);
  await page.evaluate(async () => (await window.__app.getTour()).start("drive"));
  await expect(card(page)).toBeVisible();
  const seen = [];
  for (let i = 0; i < 6; i++) {
    const t = await text(page);
    expect(t.kicker).toContain("이런 곳 어떠세요?");
    expect(t.title.length).toBeGreaterThan(1);
    expect(badTokens(JSON.stringify(t))).toEqual([]);
    expect(JSON.stringify(t)).not.toContain("문명");
    seen.push(t.title);
    await page.evaluate(() => window.__app.tour.next());
  }
  expect(new Set(seen).size).toBe(seen.length); // no place twice in a row of six
  await page.mouse.move(700, 300);
  await page.mouse.down(); await page.mouse.up();
  expect(await page.evaluate(() => window.__app.tour.paused)).toBe(true);
  await page.click('#tour [data-tr="pause"]');
  expect(await page.evaluate(() => window.__app.tour.paused)).toBe(false);
  await page.click('#tour [data-tr="stop"]');
  await expect(card(page)).toBeHidden();
  expect(errors).toEqual([]);
});

test("세계유산 이야기 and a ?play= link start by themselves; every story has steps without placeholders", async ({ page, errors }) => {
  await page.goto("/index.html?play=story:wonders");
  await expect(card(page)).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#tour .tr-kicker")).toContainText("세계유산");
  await page.evaluate(() => window.__app.tour.next());
  await expect(page.locator("#tour .tr-act")).toBeVisible(); // 3D로 보기
  const ids = await page.evaluate(() => window.__app.tour.stories().map((s) => s.id));
  expect(ids.length).toBeGreaterThan(8);
  for (const id of ids) {
    await page.evaluate((id) => window.__app.tour.start("story", id), id);
    const t = await text(page);
    expect(badTokens(JSON.stringify(t)), id).toEqual([]);
  }
  await page.evaluate(() => window.__app.tour.stop());
  expect(errors).toEqual([]);
});

test("phone: the player takes the bottom, the lens rail and the sheet step aside", async ({ page, errors }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page);
  await page.evaluate(async () => (await window.__app.getTour()).start("story", "cafe"));
  await page.evaluate(() => window.__app.tour.next());
  await expect.poll(() => page.evaluate(() => !!window.__app.state.selected), { timeout: 15_000 }).toBe(true);
  await expect(page.locator("#city-panel")).toBeHidden();
  await expect(page.locator("#lens-dock")).toBeHidden();
  const box = await card(page).boundingBox();
  expect(box.y + box.height).toBeGreaterThan(780);
  await page.click('#tour [data-tr="stop"]');
  await expect(page.locator("#lens-dock")).toBeVisible();
  expect(errors).toEqual([]);
});
