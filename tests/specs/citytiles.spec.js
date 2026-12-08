// 도시 뷰 세분화 (citytiles.js): close in, the framed city's tiles are cut into lots, each with one thing (아파트, 학교,
// 병원, 역, 논, 공장 …); the lots go into the cached map layer, never per frame; the tooltip names what a tile holds.
const { test, expect, openApp } = require("./fixtures");

test("로트 그물: 칸마다 같은 모양, 9칸·25칸 단계", async ({ page, errors }) => {
  await openApp(page);
  const r = await page.evaluate(async () => {
    const { lotsOf, levelOf } = await import("/js/citytiles.js");
    const area = (p) => { let a = 0; for (let j = 0; j < p.length; j++) { const [x0, y0] = p[j], [x1, y1] = p[(j + 1) % p.length]; a += x0 * y1 - x1 * y0; } return Math.abs(a) / 2; };
    const sum = (n) => lotsOf(n).lots.reduce((t, l) => t + area(l.poly), 0);
    return { n3: lotsOf(3).inner.length, n5: lotsOf(5).inner.length, a3: sum(3), a5: sum(5), lv: [levelOf(10), levelOf(20), levelOf(80)] };
  });
  expect(r.n3).toBeGreaterThanOrEqual(7);
  expect(r.n5).toBeGreaterThanOrEqual(19);
  // the lots, cut to the tile, cover the whole tile (3√3/2) and no more (slivers under 4% of a lot are left out)
  expect(r.a3).toBeGreaterThan(2.45); expect(r.a3).toBeLessThan(2.6);
  expect(r.a5).toBeGreaterThan(2.45); expect(r.a5).toBeLessThan(2.6);
  expect(r.lv).toEqual([0, 3, 5]);
});

test("성동구 도시 뷰: 칸이 쪼개져 아파트·학교·공원 등이 놓이고, 매 프레임 다시 그리지 않는다", async ({ page, errors }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openApp(page, "l=terrain&c=11200&view=city");
  await expect(page.locator("#city-panel.city-view .cv-eyebrow")).toBeVisible();
  const r = await page.evaluate(async () => {
    const a = window.__app, c = a.cityView.city, T = a.cityTiles;
    const kinds = new Set(), per = [];
    for (const i of c.cells) { const p = T.plan(i, c, 5); per.push(p.items.length); for (const it of p.items) if (!it.edge) kinds.add(it.kind); }
    const again = JSON.stringify(T.plan(c.cells[0], c, 5).items.map((it) => it.kind));
    const d0 = a.fullDraws;
    await new Promise((res) => setTimeout(res, 600)); // nothing moves: no full redraw of the map layer
    return { s: a.cam.s, level: T.levelOf(a.cam.s), kinds: [...kinds], per, same: again === JSON.stringify(T.plan(c.cells[0], c, 5).items.map((it) => it.kind)), redraws: a.fullDraws - d0, describe: T.describe(c.cells[0], c, a.cam.s) };
  });
  expect(r.level).toBeGreaterThan(0);
  for (const k of ["apt", "school", "park", "hall"]) expect(r.kinds).toContain(k);
  expect(Math.min(...r.per)).toBeGreaterThanOrEqual(19);
  expect(r.same).toBe(true); // a tile always gets the same things
  expect(r.redraws).toBe(0);
  expect(r.describe).toMatch(/^[가-힣·\s\d]+$/);
});

test("농촌 칸에는 논·밭·농가가, 대학이 있는 칸에는 대학이 놓인다", async ({ page, errors }) => {
  await openApp(page, "l=terrain&c=41570&view=city");
  await expect(page.locator("#city-panel.city-view")).toBeVisible();
  const r = await page.evaluate(async () => {
    const a = window.__app, c = a.cityView.city, T = a.cityTiles, W = a.W;
    await new Promise((res) => setTimeout(res, 1500)); // the tile arrays (university …) arrive
    const rural = new Set(), uni = [];
    for (const i of c.cells) {
      const p = T.plan(i, c, 3);
      if (!p.urban) for (const it of p.items) rural.add(it.kind);
      if (W.university?.[i] > 0) uni.push(p.items.some((it) => it.kind === "campus"));
    }
    return { rural: [...rural], uni };
  });
  expect(r.rural).toEqual(expect.arrayContaining(["paddy", "field", "farmhouse"]));
  expect(r.uni.every(Boolean)).toBe(true);
});
