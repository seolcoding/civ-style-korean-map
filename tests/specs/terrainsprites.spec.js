// 일러스트 지형 스프라이트 (terrainsprites.js): forest, mountains, hills and fields drawn as cached pictures on the terrain lens.
const { test, expect, openApp } = require("./fixtures");

test("지형 칸마다 그림이 정해지고, 같은 칸은 늘 같은 그림이다", async ({ page, errors }) => {
  await openApp(page, "l=terrain");
  const r = await page.evaluate(async () => {
    const { makeSprites } = await import("./js/terrainsprites.js");
    const A = window.__app, W = A.W, S = makeSprites(W), count = {};
    for (let i = 0; i < W.owner.length; i++) if (W.owner[i] >= 0) { const k = S.kindOf(i); count[k] = (count[k] || 0) + 1; }
    // stamp one forest tile twice at the same size: identical pixels, and something was drawn
    const i = [...W.feature.keys()].find((j) => W.owner[j] >= 0 && W.feature[j] === 1 && W.terrain[j] !== 5);
    const shot = () => { const c = document.createElement("canvas"); c.width = c.height = 80; const g = c.getContext("2d"); g.setTransform(30, 0, 0, 30, 40, 40); S.draw(g, i, 0, 0, 30); return [...g.getImageData(0, 0, 80, 80).data]; };
    const a = shot(), b = shot();
    return { count, same: a.join() === b.join(), inked: a.filter((v, k) => k % 4 === 3 && v > 0).length };
  });
  for (const k of ["broadleaf", "mixed", "pine", "ridge", "hills", "plains", "grassland"]) expect(r.count[k], k).toBeGreaterThan(50);
  expect(r.same).toBe(true);
  expect(r.inked).toBeGreaterThan(600);
});

test("확대·축소해도 스프라이트가 오류 없이 그려진다", async ({ page, errors }) => {
  await openApp(page, "l=terrain");
  for (const s of [10, 16, 28, 48]) {
    const ms = await page.evaluate((s) => {
      const A = window.__app, c = A.cities.find((x) => x.name.includes("김제"));
      let x = 0, y = 0; for (const i of c.cells) { x += A.G.cx[i]; y += A.G.cy[i]; }
      A.cam.s = s; A.cam.x = x / c.cells.length - innerWidth / 2 / s; A.cam.y = y / c.cells.length - innerHeight / 2 / s;
      return A.bench();
    }, s);
    expect(ms).toBeGreaterThanOrEqual(0);
  }
});
