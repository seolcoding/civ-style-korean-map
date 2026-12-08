// 휴전선 (dmz.json, js/dmz.js): the DMZ is drawn as a land border, not a river. The tiles past the grid along the line
// are not coast water, no shore line runs along it, the line itself is drawn, and the 한강 하구 중립수역 stays water.
const { test, expect, openApp } = require("./fixtures");

test("휴전선: land on both sides, no shore line along it, 한강 하구 still water", async ({ page, errors }) => {
  await openApp(page, "l=terrain&v=230,50,4");
  await page.waitForFunction(() => window.__app.dmz);
  const r = await page.evaluate(async () => {
    const { W, G, dmz } = window.__app;
    const out = [];
    if (!dmz.mdl.length || dmz.mdl.some((l) => l.length < 4 || l.length % 2)) out.push("bad line");
    if (!dmz.gap.length) out.push("no gap land");
    for (const i of dmz.skipSet) {
      if (W.owner[i] >= 0) out.push(`${i}: a Korean tile skipped`);
      if (W.terrain[i] !== 0) out.push(`${i}: still coast water`);
    }
    // no shore segment within 1.5 km of the line, east of where it meets the 한강 하구
    const pts = dmz.mdl.flatMap((l) => l.reduce((a, v, k) => (k % 2 ? a : [...a, [v, l[k + 1]]]), []));
    const west = Math.min(...pts.map((p) => p[0]));
    let near = 0;
    const e = G.coastEdges;
    for (let k = 0; k < e.length; k += 4) {
      const mx = (e[k] + e[k + 2]) / 2, my = (e[k + 1] + e[k + 3]) / 2;
      if (mx < west + 3) continue;
      if (pts.some(([x, y]) => (x - mx) ** 2 + (y - my) ** 2 < 2.25)) near++;
    }
    if (near > 0) out.push(`${near} shore segments along the line`);
    const src = await fetch("data/sources.json").then((x) => x.json());
    if (!src.some((s) => s.id === "dmz")) out.push("not in sources.json");
    return { out, skipped: dmz.skipSet.size };
  });
  expect(r.out).toEqual([]);
  expect(r.skipped).toBeGreaterThan(300);
});

test("한강 하구 중립수역 stays water, the land north of 파주 does not", async ({ page, errors }) => {
  await openApp(page, "l=terrain&v=180,85,14");
  await page.waitForFunction(() => window.__app.dmz);
  const r = await page.evaluate(async () => {
    const { W, dmz } = window.__app, { pickHex } = await import("./js/world.js");
    // world coordinates (1 unit = 1 km) from scripts/landmarks.Grid: the 한강 하구 north of 김포 (126.60, 37.77) and
    // 개풍 north-west of 판문점 (126.62, 37.92), across the line from 파주
    const estuary = pickHex(W, 177.6, 96.9), north = pickHex(W, 179.6, 80.3);
    return { estuary: [W.owner[estuary] < 0, dmz.skipSet.has(estuary), W.terrain[estuary]], north: [W.owner[north] < 0, dmz.skipSet.has(north), W.terrain[north]] };
  });
  expect(r.estuary.slice(0, 2)).toEqual([true, false]); // off the grid, and still sea
  expect(r.estuary[2]).toBe(1); // coast water, as before
  expect(r.north).toEqual([true, true, 0]); // off the grid, but land: not coast water
});
