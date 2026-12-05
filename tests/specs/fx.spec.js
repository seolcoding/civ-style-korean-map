// 주요 장면의 연출 (web/js/fx.js): fish at the 부산 markets, petals at the 벚꽃 places, fireworks at the festivals and
// a glitter over the 세계유산, run by a small Minecraft-style particle engine over the map.
const { test, expect, openApp } = require("./fixtures");

// put the camera on a place (fx.spots) at s px per world unit
async function lookAt(page, id, s) {
  await expect.poll(() => page.evaluate((id) => window.__app.fx.spots().some((x) => x.id === id), id), { timeout: 15_000 }).toBe(true);
  await page.evaluate(([id, s]) => {
    const A = window.__app, sp = A.fx.spots().find((x) => x.id === id);
    A.cam.s = s; A.cam.x = sp.x - innerWidth / 2 / s; A.cam.y = sp.y - innerHeight / 2 / s; A.draw();
  }, [id, s]);
}
const kinds = (page) => page.evaluate(() => window.__app.fx.kinds());

test("every place resolves to a point on the map, and the fish markets are by the sea", async ({ page, errors }) => {
  await openApp(page);
  await expect.poll(() => page.evaluate(() => window.__app.fx.spots().length), { timeout: 15_000 }).toBeGreaterThan(12);
  const r = await page.evaluate(async () => {
    const { pickHex } = await import("./js/world.js");
    const { W, fx } = window.__app, out = [];
    for (const sp of fx.spots()) if (!Number.isFinite(sp.x) || !Number.isFinite(sp.y) || pickHex(W, sp.x, sp.y) < 0) out.push(sp.id);
    const ids = new Set(fx.spots().map((s) => s.id));
    for (const id of ["jagalchi", "gongdong", "hwacheon", "jinhae", "yunjung", "gwangan", "yeouido"]) if (!ids.has(id)) out.push(`missing ${id}`);
    return out;
  });
  expect(r).toEqual([]);
});

test("자갈치: 고등어가 물 위로 뛰고, 경매 상자 속 생선이 팔딱인다", async ({ page, errors }) => {
  await openApp(page);
  await lookAt(page, "jagalchi", 70);
  await expect.poll(async () => { const k = await kinds(page); return (k.fish || 0) + (k.ring || 0) > 0 && k.crateFish > 0; }, { timeout: 10_000 }).toBe(true);
  expect(await page.evaluate(() => window.__app.fx.running)).toBe(true);
});

test("벚꽃 명소에 꽃잎과 꽃가루가 날리고, 불꽃축제에서 불꽃이 터진다", async ({ page, errors }) => {
  await openApp(page);
  await lookAt(page, "jinhae", 40);
  await expect.poll(async () => (await kinds(page)).petal || 0, { timeout: 10_000 }).toBeGreaterThan(20);
  await lookAt(page, "gwangan", 40);
  await expect.poll(async () => (await kinds(page)).spark || 0, { timeout: 10_000 }).toBeGreaterThan(40);
  // the engine's cap holds (EvictingQueue): never more than 900 at once on a desktop
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => window.__app.fx.count)).toBeLessThanOrEqual(900);
});

test("멀리서 보면 아무것도 돌지 않는다 (the loop sleeps)", async ({ page, errors }) => {
  await openApp(page);
  await page.keyboard.press("0"); // 전체 보기
  await page.waitForTimeout(1500);
  await expect.poll(() => page.evaluate(() => window.__app.fx.running), { timeout: 8_000 }).toBe(false);
  expect(await page.evaluate(() => window.__app.fx.count)).toBe(0);
});

test("움직임 줄이기를 켜면 연출이 없다", async ({ page, errors }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openApp(page);
  await lookAt(page, "gwangan", 40);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__app.fx.count)).toBe(0);
});
