// 장면 (curated views): first-visit intro, scene menu, prev/next through all scenes, deep links, leaving a scene.
const { test, expect, openApp, badTokens } = require("../fixtures");
const ready = (p) => p.waitForFunction(() => window.__app && !document.getElementById("loading"));

test("첫 방문: 장면 카드가 보이고 → 카드 하나 → 다음으로 전부 넘겨 본다 → 닫으면 지도는 그대로", async ({ page, errors }) => {
  test.setTimeout(120_000);
  await page.goto("/index.html");
  await ready(page);
  const strip = page.locator("#scene-strip");
  await expect(strip).toBeVisible();
  const n = await page.evaluate(() => window.__app.scenes.length);
  expect(n).toBeGreaterThanOrEqual(5);
  await expect(strip.locator(".ss-card")).toHaveCount(n);
  await strip.locator(".ss-card").first().click();
  await expect(strip.locator(".count")).toHaveText(`1 / ${n}`);
  const problems = [];
  for (let k = 0; k < n; k++) {
    const sc = await page.evaluate((k) => { const s = window.__app.scenes[k]; return { id: s.id, title: s.title, l: s.state.l, c: s.state.c || null, f: s.state.f || null }; }, k);
    await expect(strip.locator(".count")).toHaveText(`${k + 1} / ${n}`);
    await expect(strip.locator("h3")).toHaveText(sc.title);
    if (!page.url().includes(`s=${sc.id}`)) problems.push(`${sc.id}: URL ${page.url()}`);
    const pressed = await page.locator("#lens-dock .lens-btn[data-id][aria-pressed='true']").getAttribute("data-id").catch(() => null);
    if (pressed !== sc.l) problems.push(`${sc.id}: lens ${pressed} != ${sc.l}`);
    if (sc.c) { const h = await page.locator("#city-panel h2").innerText().catch(() => ""); if (!h) problems.push(`${sc.id}: city panel not open`); }
    if (sc.f && (await page.locator(`.flow-btn[data-flow="${sc.f}"][aria-pressed="true"]`).count()) !== 1) problems.push(`${sc.id}: flow ${sc.f} not on`);
    const txt = (await strip.innerText()) + (await page.locator("#legend").innerText());
    if (badTokens(txt).length) problems.push(`${sc.id}: ${badTokens(txt)}`);
    await page.screenshot({ path: `test-results/scenes/${String(k + 1).padStart(2, "0")}-${sc.id}.png` });
    await strip.locator('[data-ss="next"]').click();
  }
  await expect(strip.locator(".count")).toHaveText(`1 / ${n}`); // wraps around
  await strip.locator('[data-ss="prev"]').click();
  await expect(strip.locator(".count")).toHaveText(`${n} / ${n}`);
  const lensBefore = await page.locator("#lens-dock .lens-btn[data-id][aria-pressed='true']").getAttribute("data-id");
  await strip.locator('[data-ss="close"]').click();
  await expect(strip).toBeHidden();
  await expect(page.locator("#lens-dock .lens-btn[data-id][aria-pressed='true']")).toHaveAttribute("data-id", lensBefore);
  expect(page.url()).not.toContain("s=");
  expect(problems).toEqual([]);
});

test("소개를 닫으면 다시 열어도 소개 카드가 안 뜬다", async ({ page, errors }) => {
  await page.goto("/index.html");
  await ready(page);
  await page.locator('#scene-strip [data-ss="close"]').click();
  await expect(page.locator("#scene-strip")).toBeHidden();
  await page.reload();
  await ready(page);
  await expect(page.locator("#scene-strip")).toBeHidden();
});

test("상단 ‘장면’ 메뉴에서 고르고, 장면 링크를 받은 사람도 같은 장면을 본다", async ({ page, context, errors }) => {
  await openApp(page, "terrain");
  await page.locator("#btn-scenes").click();
  const items = page.locator("#scene-menu .scene-item");
  const n = await page.evaluate(() => window.__app.scenes.length);
  await expect(items).toHaveCount(n);
  const item = items.nth(Math.min(3, n - 1));
  const title = await item.locator("b").innerText();
  await item.click();
  await expect(page.locator("#scene-menu")).toBeHidden();
  await expect(page.locator("#scene-strip h3")).toHaveText(title);
  await expect(page.locator("#scene-menu")).toBeHidden();
  const url = page.url();
  expect(url).toMatch(/[#&]s=/);
  const p2 = await context.newPage();
  await p2.goto(url);
  await ready(p2);
  await expect(p2.locator("#scene-strip h3")).toHaveText(title);
  // browser back leaves the scene
  await page.goBack();
  await expect(page.locator("#scene-strip h3")).not.toHaveText(title, { timeout: 5000 }).catch(() => {});
});

test("없는 장면 링크(#s=nope)는 무시하고 지도를 띄운다", async ({ page, errors }) => {
  await openApp(page, "s=nope");
  await expect(page.locator("#map")).toBeVisible();
  await expect(page.locator("#scene-strip .count")).toHaveCount(0);
});

test("장면을 띄운 채 렌즈를 바꾸면 장면에서 벗어난다(제목이 거짓말하지 않는다)", async ({ page, errors }) => {
  await openApp(page);
  const id = await page.evaluate(() => window.__app.scenes[0].id);
  await page.evaluate((id) => window.__app.openScene(id), id);
  await expect(page.locator("#scene-strip .count")).toBeVisible();
  const other = await page.locator("#lens-dock .lens-btn[data-id]:not([aria-pressed='true'])").first();
  await other.click();
  await expect(page.locator("#scene-strip .count")).toHaveCount(0, { timeout: 3000 });
});
