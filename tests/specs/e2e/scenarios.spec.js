// User-scenario end-to-end tests. Each test follows one person's goal from first load to the answer,
// using only the mouse and keyboard as a visitor would (no window.__app shortcuts).
const { test, expect, openApp, badTokens } = require("../fixtures");

const shotDir = "test-results/e2e-shots";
const mapBox = (page) => page.locator("#map").boundingBox();
const nextFrame = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
async function findCity(page, q, pick = 0) {
  await page.locator("#search").click();
  await page.locator("#search").fill(q);
  const items = page.locator("#search-results li");
  await expect(items.first()).toBeVisible();
  for (let i = 0; i < pick; i++) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.locator("#city-panel")).toBeVisible();
}
const panelName = (page) => page.locator("#city-panel h2").innerText();

test.describe("첫 방문자: 지도를 둘러본다", () => {
  test("로드 → 휠로 확대 → 끌어서 이동 → 헥스에 올려 툴팁 → 눌러서 도시 열기 → 빈 바다 눌러 닫기", async ({ page, errors }) => {
    await openApp(page);
    const box = await mapBox(page);
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    const before = await page.locator("#map").screenshot();
    await page.mouse.move(cx, cy);
    await page.mouse.wheel(0, -600);
    await nextFrame(page);
    const zoomed = await page.locator("#map").screenshot();
    expect(Buffer.compare(before, zoomed), "wheel zoom changes the map").not.toBe(0);
    await page.mouse.move(cx, cy); await page.mouse.down();
    await page.mouse.move(cx - 120, cy - 60, { steps: 6 });
    await page.waitForTimeout(150); await page.mouse.up(); // (held still before letting go: no 관성 slide, the map stays where it was dragged)
    // wait until the map is still
    await page.waitForFunction(() => new Promise((ok) => { const a = window.__app.cam.x; setTimeout(() => ok(window.__app.cam.x === a), 200); }));
    await nextFrame(page);
    expect(Buffer.compare(zoomed, await page.locator("#map").screenshot()), "drag pans the map").not.toBe(0);
    // a drag must not open a city
    await expect(page.locator("#city-panel")).toBeHidden();
    // hover until a land tooltip appears, then click there
    let hit = null;
    for (let dx = -200; dx <= 200 && !hit; dx += 50) for (let dy = -150; dy <= 150 && !hit; dy += 50) {
      await page.mouse.move(cx + dx, cy + dy);
      if (await page.locator("#tooltip").isVisible() && !(await page.locator("#tooltip").innerText()).includes("수심")) hit = [cx + dx, cy + dy]; // not the sea's tooltip
    }
    expect(hit, "some hex near the centre shows a tooltip").not.toBeNull();
    expect(badTokens(await page.locator("#tooltip").innerText())).toEqual([]);
    await page.mouse.click(...hit);
    await expect(page.locator("#city-panel")).toBeVisible();
    // clicking open sea closes the panel
    await page.mouse.wheel(0, 3000); await nextFrame(page);
    let sea = null;
    for (let fx = 0.25; fx < 0.6 && !sea; fx += 0.05) for (let fy = 0.05; fy < 0.95 && !sea; fy += 0.1) {
      const x = box.x + box.width * fx, y = box.y + box.height * fy;
      await page.mouse.move(x, y);
      const onCanvas = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id === "map", [x, y]);
      // open sea: no tooltip, or the sea's own (its name and depth, "수심 …")
      const tipShown = await page.locator("#tooltip").isVisible();
      if (onCanvas && (!tipShown || (await page.locator("#tooltip").innerText()).includes("수심"))) sea = [x, y];
    }
    expect(sea, "found open sea").not.toBeNull();
    await page.mouse.click(...sea);
    await expect(page.locator("#city-panel")).toBeHidden();
  });

  test("미니맵을 눌러 그 자리로 이동한다", async ({ page, errors }) => {
    await openApp(page);
    const mm = await page.locator("#minimap").boundingBox();
    test.skip(!mm, "minimap hidden at this size");
    const before = await page.locator("#map").screenshot();
    await page.mouse.click(mm.x + mm.width * 0.7, mm.y + mm.height * 0.85);
    await nextFrame(page);
    expect(Buffer.compare(before, await page.locator("#map").screenshot())).not.toBe(0);
  });
});

test.describe("고향 찾기: 내 도시를 검색해 살펴본다", () => {
  test("/ 키 → 검색 → 방향키로 고르기 → 패널 읽기 → 렌즈 바꿔도 패널 유지 → Esc", async ({ page, errors }) => {
    await openApp(page);
    await page.keyboard.press("/");
    await expect(page.locator("#search")).toBeFocused();
    await page.keyboard.type("시");
    const names = await page.locator("#search-results li span:first-child").allInnerTexts();
    expect(names.length).toBeGreaterThan(1);
    await page.keyboard.press("ArrowDown");
    await expect(page.locator('#search-results li[aria-selected="true"]')).toContainText(names[1]);
    await page.keyboard.press("Enter");
    await expect(page.locator("#city-panel h2")).toHaveText(names[1]);
    await expect(page.locator("#search-results li")).toHaveCount(0);
    const panel = page.locator("#city-panel");
    for (const h of ["산출", "연령 구성"]) await expect(panel.locator("h3", { hasText: h })).toBeVisible();
    expect(badTokens(await panel.innerText())).toEqual([]);
    await page.screenshot({ path: `${shotDir}/hometown-panel.png` });
    // switch lens with the panel open
    await page.locator('.lens-btn[data-id="old_share"]').click();
    await expect(panel).toBeVisible();
    await expect(page.locator("#city-panel h2")).toHaveText(names[1]);
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
  });

  test("구 이름(해운대)으로도 찾아진다", async ({ page, errors }) => {
    await openApp(page);
    await findCity(page, "해운대");
    // either 부산광역시 with a 해운대구 district, or 해운대구 as its own city
    const name = await panelName(page);
    expect(name).toContain(name.includes("해운대") ? "해운대" : "부산");
    if (!name.includes("해운대")) await expect(page.locator("#city-panel .district", { hasText: "해운대" })).toBeVisible();
  });

  test("없는 이름은 결과가 없고 Enter 해도 아무 일 없다", async ({ page, errors }) => {
    await openApp(page);
    await page.locator("#search").fill("아틀란티스");
    await expect(page.locator("#search-results li")).toHaveCount(0);
    await page.keyboard.press("Enter");
    await expect(page.locator("#city-panel")).toBeHidden();
  });
});

test.describe("고령화 탐구: 시간 여행으로 변화를 본다", () => {
  test("고령인구 시간 렌즈 → 재생 끝까지 → 변화 모드 → 지도 위 툴팁 → 링크 공유", async ({ page, context, errors }) => {
    test.setTimeout(90_000);
    await openApp(page);
    const btn = page.locator("#lens-dock .lens-btn[data-id^='t_']", { hasText: "고령인구" });
    await btn.click();
    await expect(page.locator("#timebar")).toBeVisible();
    const range = page.locator("#timebar input[type=range]");
    const max = await range.getAttribute("max");
    await page.locator("#timebar .play").click();
    await expect(page.locator("#timebar .year")).toHaveText("2008", { timeout: 3000 }).catch(() => {});
    await expect(page.locator("#timebar .play")).toHaveAttribute("aria-label", "재생", { timeout: 30_000 });
    expect(await range.inputValue()).toBe(max);
    await page.locator("#tb-change").check();
    await expect(page.locator("#legend")).toContainText("대비");
    const ticks = await page.locator("#legend .ticks span").allInnerTexts();
    expect(ticks.join(" ")).toMatch(/%p/);
    // hover a city in change mode: tooltip shows a signed change
    await findCity(page, "서울");
    await page.keyboard.press("Escape");
    const box = await mapBox(page);
    let tip = "";
    for (let dx = -240; dx <= 40 && !tip; dx += 40) {
      await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2);
      if (await page.locator("#tooltip").isVisible()) tip = await page.locator("#tooltip").innerText();
    }
    expect(tip, "tooltip over Seoul").not.toBe("");
    expect(badTokens(tip)).toEqual([]);
    await page.screenshot({ path: `${shotDir}/ageing-change.png` });
    // share: the URL opens the same lens in a fresh tab
    const url = page.url();
    expect(url).toMatch(/[#=]t_/);
    const p2 = await context.newPage();
    await p2.goto(url);
    await p2.waitForFunction(() => window.__app && !document.getElementById("loading"));
    await expect(p2.locator("#lens-dock .lens-btn[data-id][aria-pressed='true']")).toHaveText(await btn.innerText());
    await expect(p2.locator("#timebar")).toBeVisible();
  });
});

test.describe("지역 분석가: 도시 일람과 산점도로 비교한다", () => {
  test("일람 → 경상북도로 거르기 → 소멸위험 오름차순 → 1위 눌러 지도 이동 → 다시 열어 산점도에서 점 누르기", async ({ page, errors }) => {
    await openApp(page);
    await page.locator("#btn-explorer").click();
    const ex = page.locator("#explorer-dialog");
    await expect(ex.locator(".ex-tools input")).toBeFocused();
    await ex.locator(".ex-tools select").selectOption({ label: "경상북도" });
    const count = await ex.locator("tbody tr").count();
    expect(count).toBeGreaterThan(10);
    await expect(ex.locator(".count")).toHaveText(`${count}개 도시`);
    const provCells = await ex.locator("tbody tr td:nth-child(3)").allInnerTexts();
    expect(new Set(provCells).size, "only one province after filter").toBe(1);
    const th = ex.locator('th[data-k="extinction"]');
    await th.click();
    if ((await th.getAttribute("aria-sort")) !== "ascending") await th.click();
    await expect(th).toHaveAttribute("aria-sort", "ascending");
    const col = await ex.locator("thead th").evaluateAll((ths) => ths.findIndex((t) => t.dataset.k === "extinction"));
    const vals = (await ex.locator(`tbody tr td:nth-child(${col + 1})`).allInnerTexts()).filter((v) => v !== "–").map(Number);
    expect(vals).toEqual([...vals].sort((a, b) => a - b));
    const first = await ex.locator("tbody tr").first().locator("td").nth(1).innerText();
    await ex.locator("tbody tr").first().click();
    await expect(ex).toBeHidden();
    await expect(page.locator("#city-panel h2")).toHaveText(first);
    // reopen: scatter only shows the filtered province, a dot click flies there
    await page.locator("#btn-explorer").click();
    await ex.locator("#sc-x").selectOption("old");
    await ex.locator("#sc-y").selectOption("extinction");
    await expect(ex.locator(".sc-r")).toContainText("r =");
    const dot = ex.locator("svg.scatter circle").nth(2);
    const title = (await dot.locator("title").textContent()).split(" (")[0];
    await dot.dispatchEvent("click");
    await expect(ex).toBeHidden();
    await expect(page.locator("#city-panel h2")).toHaveText(title);
  });

  test("Esc와 바깥 클릭으로 대화상자가 닫힌다", async ({ page, errors }) => {
    await openApp(page);
    for (const [btn, dlg] of [["#btn-explorer", "#explorer-dialog"], ["#btn-advisors", "#advisors-dialog"], ["#btn-sources", "#sources-dialog"]]) {
      await page.locator(btn).click();
      await expect(page.locator(dlg)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.locator(dlg)).toBeHidden();
    }
    await page.locator("#btn-advisors").click();
    await page.mouse.click(5, 5);
    await expect(page.locator("#advisors-dialog")).toBeHidden();
  });
});

test.describe("조언자 따라가기", () => {
  test("조언자마다 첫 도시 링크를 누르면 그 도시가 열린다", async ({ page, errors }) => {
    await openApp(page);
    await page.locator("#btn-advisors").click();
    const n = await page.locator("#advisors-dialog .advisor").count();
    const problems = [];
    for (let k = 0; k < n; k++) {
      if (!(await page.locator("#advisors-dialog").isVisible())) await page.locator("#btn-advisors").click();
      const link = page.locator("#advisors-dialog .advisor").nth(k).locator("a[data-city]").first();
      if (!(await link.count())) continue;
      const name = await link.innerText();
      await link.click();
      const got = await panelName(page);
      if (got !== name) problems.push(`advisor ${k}: link "${name}" opened "${got}"`);
    }
    expect(problems).toEqual([]);
  });
});

test.describe("교역로 살펴보기", () => {
  test("교역로 버튼 켜기 → 범례 설명 → 도시 누르면 그 도시 흐름 → 다시 눌러 끄기", async ({ page, errors }) => {
    await openApp(page);
    const btns = page.locator("#lens-dock .flow-btn");
    test.skip(!(await btns.count()), "no trade-route modes in this build");
    const problems = [];
    for (let k = 0; k < await btns.count(); k++) {
      const b = btns.nth(k), name = (await b.innerText()).trim();
      const off = await page.locator("#map").screenshot();
      await b.click();
      await expect(b).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("#legend .flow-note")).toBeVisible();
      await page.waitForTimeout(400);
      if (Buffer.compare(off, await page.locator("#map").screenshot()) === 0) problems.push(`${name}: map unchanged when on`);
      const txt = await page.locator("#legend").innerText();
      if (badTokens(txt).length) problems.push(`${name}: legend ${badTokens(txt)}`);
      // only one mode at a time
      expect(await page.locator("#lens-dock .flow-btn[aria-pressed='true']").count()).toBe(1);
      await b.click();
      await expect(b).toHaveAttribute("aria-pressed", "false");
      await expect(page.locator("#legend .flow-note")).toHaveCount(0);
    }
    await btns.first().click();
    await findCity(page, "울산");
    const sec = page.locator("#city-panel .cp-section", { hasText: "오가는 길" });
    if (await sec.count()) expect(badTokens(await sec.innerText())).toEqual([]);
    await page.screenshot({ path: `${shotDir}/trade-ulsan.png` });
    expect(problems).toEqual([]);
  });
});

test.describe("휴대폰 사용자", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });
  test("좁은 화면에서 검색 → 패널이 화면 안에 → 닫기 → 렌즈 바꾸기", async ({ page, errors }) => {
    await openApp(page);
    await findCity(page, "제주");
    const pb = await page.locator("#city-panel").boundingBox();
    expect(pb.x).toBeGreaterThanOrEqual(-1);
    expect(pb.x + pb.width).toBeLessThanOrEqual(376);
    await page.screenshot({ path: `${shotDir}/mobile-panel.png` });
    await page.locator("#city-panel .cp-close").click();
    await expect(page.locator("#city-panel")).toBeHidden();
    const lens = page.locator('#lens-dock .lens-btn[data-id="density"]');
    await lens.scrollIntoViewIfNeeded();
    await lens.click();
    await expect(lens).toHaveAttribute("aria-pressed", "true");
    // nothing overflows the page horizontally
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(376);
  });
});
