// 오래 써도 느려지지 않기: a long visit (many cities opened, zooming in and out again and again, the terrain map left
// open) must not pile up memory or redo the same drawing work, which made drags and zooms stutter after a while.
const { test, expect, openApp } = require("./fixtures");

// live DOM nodes (attached or not) after a full garbage collection
async function nodesAfterGc(page, cdp) {
  await cdp.send("HeapProfiler.collectGarbage");
  await page.waitForTimeout(100);
  await cdp.send("HeapProfiler.collectGarbage");
  const { metrics } = await cdp.send("Performance.getMetrics");
  return metrics.find((m) => m.name === "Nodes").value;
}

test("도시를 여러 곳 열어도 닫힌 패널이 메모리에 남지 않는다", async ({ page, errors }) => {
  await openApp(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const open = (k) => page.evaluate((k) => { const A = window.__app; A.flyTo(A.cities[(k * 37) % A.cities.length]); }, k);
  for (let k = 0; k < 3; k++) { await open(100 + k); await page.waitForTimeout(300); }
  const before = await nodesAfterGc(page, cdp);
  for (let k = 0; k < 20; k++) { await open(k); await page.waitForTimeout(300); }
  const after = await nodesAfterGc(page, cdp);
  // a city panel is a few hundred nodes; each replaced one used to stay alive (held by its 비교에 담기 button)
  expect(after - before, `nodes ${before} → ${after}`).toBeLessThan(1500);
});

test("확대·축소를 오가도 지형 그림을 다시 만들지 않는다", async ({ page, errors }) => {
  await page.addInitScript(() => {
    const ce = Document.prototype.createElement; window.__canvases = 0;
    Document.prototype.createElement = function (t, o) { if (String(t).toLowerCase() === "canvas") window.__canvases++; return ce.call(this, t, o); };
  });
  await openApp(page, "l=terrain");
  const sweep = () => page.evaluate(async () => {
    const A = window.__app, c = A.cities.find((x) => x.name.includes("춘천")), frame = () => new Promise((r) => requestAnimationFrame(r));
    for (let s = 4; s < 60; s *= 1.25) { A.cam.s = s; A.cam.x = A.G.cx[c.centre] - 400 / s; A.cam.y = A.G.cy[c.centre] - 300 / s; A.bench(); await frame(); }
    for (let s = 60; s > 4; s /= 1.25) { A.cam.s = s; A.cam.x = A.G.cx[c.centre] - 400 / s; A.cam.y = A.G.cy[c.centre] - 300 / s; A.bench(); await frame(); }
  });
  await sweep();
  const n0 = await page.evaluate(() => window.__canvases);
  await sweep();
  await sweep();
  // every sprite of every zoom step is kept (terrain up to 128 px, buildings up to 96 px): the later sweeps reuse them
  expect(await page.evaluate(() => window.__canvases) - n0).toBeLessThan(10);
});

test("화면에 배가 없으면 뱃길 층을 지우고 다시 그리지 않는다", async ({ page, errors }) => {
  // inland (충청 내륙), terrain map, close enough for the ferries to be on: no route in view
  await openApp(page, "l=terrain&v=420,330,8");
  await page.waitForFunction(() => !!document.getElementById("ferry-layer"));
  await page.waitForTimeout(500);
  const n = await page.evaluate(async () => {
    const c = document.getElementById("ferry-layer"), g = c.getContext("2d"), clear = g.clearRect;
    let n = 0; g.clearRect = function (...a) { n++; return clear.apply(this, a); };
    await new Promise((r) => setTimeout(r, 1000));
    g.clearRect = clear;
    return { n, on: !!window.__app.state && window.__app.state.lens === "terrain" };
  });
  expect(n.on).toBe(true);
  expect(n.n, "clears of the ferry layer in a second with no ferry on screen").toBeLessThan(3);
});
