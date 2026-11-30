// Polish round: 행정동 links (d=), touch value chip, 시도 견주어 보기, first-visit hint, /c/ framing, canvas a11y + keys.
const { test, expect, openApp, badTokens } = require("../fixtures");
const ready = async (p) => { await p.waitForFunction(() => window.__app && !document.getElementById("loading")); await p.waitForLoadState("networkidle"); };

test("행정동 링크 d=<코드>: 도시 패널이 열리고 그 동이 표시되며, 링크 복사에도 남는다", async ({ page, request, errors }) => {
  const dongs = await (await request.get("/data/dongs.json")).json();
  const d = dongs.find((x) => x.name === "서교동") || dongs[0];
  await openApp(page, `l=terrain&c=${d.city}&d=${d.code}`);
  await expect(page.locator("#city-panel")).toBeVisible();
  await expect(page.locator(`#sec-dong tr.on, #sec-dong tr[aria-current="true"]`)).toHaveCount(1, { timeout: 5000 });
  expect(await page.locator("#sec-dong tr.on").innerText()).toContain(d.name);
  expect(page.url()).toContain(`d=${d.code}`);
  // pick another 동, then the same again to let it go
  const rows = page.locator("#sec-dong tr[data-dong]");
  await rows.nth(1).click();
  await expect(rows.nth(1)).toHaveClass(/on/);
  await rows.nth(1).click();
  await expect(page.locator("#sec-dong tr.on")).toHaveCount(0);
  expect(page.url()).not.toContain("d=");
});

test("/c/<id>/ 로 들어오면 그 도시가 화면 가운데 쪽(패널에 안 가리게)에 잡힌다", async ({ page, request, errors }) => {
  const cities = await (await request.get("/data/cities.json")).json();
  const problems = [];
  for (const name of ["울릉군", "서울 종로구", "제주시", "인천 옹진군", "강원 고성군"]) {
    const c = cities.find((x) => x.name === name || x.name.endsWith(name.split(" ").at(-1)) && x.name.includes(name.split(" ")[0]));
    if (!c) continue;
    await page.goto(`/c/${c.id}/`); await page.waitForURL(/c=/); await ready(page);
    const r = await page.evaluate((id) => {
      const a = window.__app, city = a.cities.find((x) => x.id === id), G = a.G, cam = a.cam, cv = document.getElementById("map").getBoundingClientRect();
      const x = (G.cx[city.centre] - cam.x) * cam.s, y = (G.cy[city.centre] - cam.y) * cam.s;
      const p = document.getElementById("city-panel").getBoundingClientRect();
      return { x, y, w: cv.width, h: cv.height, panelLeft: p.left, s: cam.s };
    }, c.id);
    if (!(r.x > 40 && r.x < Math.min(r.w, r.panelLeft) - 40 && r.y > 40 && r.y < r.h - 40)) problems.push(`${c.name}: centre at ${Math.round(r.x)},${Math.round(r.y)} (panel from ${Math.round(r.panelLeft)})`);
  }
  expect(problems).toEqual([]);
});

test.describe("터치", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  test("땅을 탭하면 값 칩이 2초 보였다 사라지고, 시트가 반쯤 열린다", async ({ page, errors }) => {
    await openApp(page, "old_share");
    const box = await page.locator("#map").boundingBox();
    let ok = false;
    for (const [fx, fy] of [[0.5, 0.3], [0.45, 0.35], [0.55, 0.25], [0.5, 0.4]]) {
      await page.touchscreen.tap(box.x + box.width * fx, box.y + box.height * fy);
      if (await page.locator("#tooltip.chip").isVisible()) { ok = true; break; }
    }
    expect(ok, "value chip after a tap").toBe(true);
    expect(badTokens(await page.locator("#tooltip").innerText())).toEqual([]);
    await expect(page.locator("#city-panel")).toBeVisible();
    const H = await page.locator("#stage").evaluate((s) => s.clientHeight), h = await page.locator("#city-panel").evaluate((p) => p.getBoundingClientRect().height);
    expect(h / H).toBeGreaterThan(0.4); expect(h / H).toBeLessThan(0.65);
    await expect(page.locator("#tooltip")).toBeHidden({ timeout: 3500 });
  });
});

test("시도 패널 ‘견주어 보기’: 항목마다 16곳 중 순위가 있고 범위 안", async ({ page, errors }) => {
  await openApp(page);
  const n = await page.evaluate(() => window.__app.provinces.length);
  const problems = [];
  for (let k = 0; k < n; k++) {
    await page.evaluate((k) => window.__app.openProvince(window.__app.provinces[k], true), k);
    const sec = page.locator("#sec-compare");
    await expect(sec).toBeVisible();
    const txt = await sec.innerText();
    if (badTokens(txt).length) problems.push(`province ${k}: ${badTokens(txt)}`);
    const ranks = [...txt.matchAll(/(\d+)\s*위/g)].map((m) => +m[1]);
    if (ranks.length < 4) problems.push(`province ${k}: only ${ranks.length} ranks`);
    if (ranks.some((r) => r < 1 || r > n)) problems.push(`province ${k}: rank out of 1..${n}: ${ranks}`);
  }
  expect(problems).toEqual([]);
});

test("첫 방문 안내 줄: 처음엔 보이고, 닫으면 다시 안 뜬다", async ({ page, errors }) => {
  await page.goto("/index.html#terrain"); await ready(page);
  const hint = page.locator("#hint");
  await expect(hint).toBeVisible();
  expect(badTokens(await hint.innerText())).toEqual([]);
  await hint.locator("button").click();
  await expect(hint).toBeHidden();
  await page.reload(); await ready(page);
  await expect(hint).toBeHidden();
});

test("캔버스 aria-label 이 렌즈·열린 도시를 말하고, 키보드로 지도를 옮기고 확대한다", async ({ page, errors }) => {
  await openApp(page, "density");
  const map = page.locator("#map");
  const l1 = await map.getAttribute("aria-label");
  expect(l1).toContain("인구밀도");
  await page.locator("#search").fill("강릉"); await page.keyboard.press("Enter");
  await expect(page.locator("#city-panel")).toBeVisible();
  await expect.poll(() => map.getAttribute("aria-label")).toContain("강릉");
  expect(badTokens(await map.getAttribute("aria-label"))).toEqual([]);
  await map.focus();
  const cam0 = await page.evaluate(() => ({ ...window.__app.cam }));
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("ArrowRight");
  const cam1 = await page.evaluate(() => ({ ...window.__app.cam }));
  expect(cam1.y).toBeGreaterThan(cam0.y); expect(cam1.x).toBeGreaterThan(cam0.x);
  await page.keyboard.press("+");
  await expect.poll(() => page.evaluate(() => window.__app.cam.s)).toBeGreaterThan(cam1.s);
  await page.keyboard.press("-"); await page.keyboard.press("-");
  await expect.poll(() => page.evaluate(() => window.__app.cam.s)).toBeLessThan(cam1.s);
});
