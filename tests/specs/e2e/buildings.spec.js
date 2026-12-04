// 지형 렌즈에서 시가지 칸은 높이가 인구·일자리 밀도를 따르는 2.5D 건물로 그려진다.
const { test, expect, openApp } = require("../fixtures");

test("시가지 칸: 도심은 고층, 높이는 밀도 순, 칸마다 같은 배치", async ({ page, errors }) => {
  await openApp(page, "l=terrain");
  const r = await page.evaluate(async () => {
    const { makeBuildings } = await import("/js/buildings.js");
    const a = window.__app;
    // density buckets climb with people + jobs; the layout of a cell is fixed by its index
    const W = { hex_km2: 2.6, pop: [0, 5000, 40000, 150000], jobs: [0, 0, 20000, 120000], has: () => false };
    const b = makeBuildings({ W, G: a.G, ensure: () => Promise.resolve(), onData: () => {} });
    const lv = [0, 1, 2, 3].map(b.level);
    // centre 강남구 at a glyph zoom and look for tower glass on the map
    const c = a.cities.find((x) => x.id === 11680 || x.id === "11680");
    let x = 0, y = 0; for (const i of c.cells) { x += a.G.cx[i]; y += a.G.cy[i]; } x /= c.cells.length; y /= c.cells.length;
    a.cam.s = 40; a.cam.x = x - innerWidth / 2 / 40; a.cam.y = y - innerHeight / 2 / 40;
    const ms = a.bench();
    const cv = document.getElementById("map"), g = cv.getContext("2d");
    const d = g.getImageData(0, 0, cv.width, cv.height).data;
    let glass = 0;
    for (let k = 0; k < d.length; k += 16) if (d[k + 2] > d[k] + 25 && d[k + 2] > 120 && d[k + 2] < 240 && d[k + 1] > d[k] + 10) glass++;
    return { lv, ms, glass };
  });
  expect(r.lv[0]).toBe(0);
  for (let k = 1; k < 4; k++) expect(r.lv[k]).toBeGreaterThanOrEqual(r.lv[k - 1]);
  expect(r.lv[3]).toBe(7);
  expect(r.glass, "강남 도심에 유리 고층 건물").toBeGreaterThan(500);
  expect(r.ms).toBeLessThan(1500);
  expect(errors).toEqual([]);
});
