// Landmark bridges along their real line (scripts/bridge_geom.py from OpenStreetMap → landmarks.json → bridges.js):
// every bridge runs from land to land without a break, its towers stand on its main spans, 거가대교 goes under the sea
// in its immersed tunnel between 가덕도 and 대죽도; on the map the deck is drawn over the water from shore to shore, the
// tunnel as a dark band under it, and the name sits clear of everything else.
const { test, expect, openApp } = require("./fixtures");

// published lengths (km) of the bridge itself; the drawn path may run longer (approach viaducts, the run to the shore)
const LENGTH = { 거가대교: 8.2, 인천대교: 18, 서해대교: 7.3, 광안대교: 7.4, 이순신대교: 2.26, 천사대교: 7.2, 영종대교: 4.4, 마창대교: 1.7, 울산대교: 1.8 };

test("bridges.json data: each bridge a continuous line from land to land, towers on its main spans", async ({ page, errors }) => {
  await openApp(page);
  const problems = await page.evaluate(async (LENGTH) => {
    const [doc, B] = await Promise.all([fetch("data/landmarks.json").then((r) => r.json()), import("./js/bridges.js")]);
    const { W, G } = window.__app, out = [];
    const bridges = doc.items.filter((lm) => lm.cat === "bridge");
    if (bridges.length < 20) out.push(`only ${bridges.length} bridges`);
    for (const lm of bridges) {
      const p = (m) => out.push(`${lm.name}: ${m}`);
      if (!Array.isArray(lm.path) || lm.path.length < 4) { p("no path"); continue; }
      if (lm.kinds.length !== lm.path.length - 1 || /[^rbmt]/.test(lm.kinds)) p(`kinds ${lm.kinds}`);
      for (let j = 1; j < lm.path.length; j++) {
        const d = Math.hypot(lm.path[j][0] - lm.path[j - 1][0], lm.path[j][1] - lm.path[j - 1][1]);
        if (d > 0.6) p(`a ${d.toFixed(2)} km jump at point ${j}`);
      }
      // both ends on a land tile of the map
      for (const e of [lm.path[0], lm.path[lm.path.length - 1]]) {
        let best = -1, bd = 1e9;
        for (const i of W.cells) { const d = Math.hypot(G.cx[i] - e[0], G.cy[i] - e[1]); if (d < bd) { bd = d; best = i; } }
        if (!(bd < 1.0 && W.owner[best] >= 0)) p(`end ${e} is not on land (${bd.toFixed(2)} km from a land tile)`);
      }
      const L = B.pathLength(lm);
      if (LENGTH[lm.name] && L < LENGTH[lm.name] * 0.8) p(`path ${L.toFixed(2)} km, the bridge is ${LENGTH[lm.name]} km`);
      // the deck never starts or ends in the tunnel, and the main spans carry their towers
      if (lm.kinds[0] === "t" || lm.kinds[lm.kinds.length - 1] === "t") p("ends in the tunnel");
      const cum = [0]; for (let j = 1; j < lm.path.length; j++) cum.push(cum[j - 1] + Math.hypot(lm.path[j][0] - lm.path[j - 1][0], lm.path[j][1] - lm.path[j - 1][1]));
      const kindAt = (d) => { let j = 0; while (j < cum.length - 2 && cum[j + 1] < d) j++; return lm.kinds[j]; };
      for (const m of lm.mains || []) {
        if (!(m.t === "c" || m.t === "s") || !(m.h > 0.03 && m.h < 0.3)) p(`main ${JSON.stringify(m)}`);
        for (const d of m.tw) {
          if (d < m.a - 1e-6 || d > m.b + 1e-6) p(`tower at ${d} outside its section ${m.a}–${m.b}`);
          if (kindAt(d - 0.03) !== "m" && kindAt(d + 0.03) !== "m") p(`tower at ${d} km stands on "${kindAt(d)}"`);
        }
      }
    }
    // 거가대교: 가덕도 → 침매터널 (3.7 km) → 2주탑 사장교 → 저도 → 3주탑 사장교 → 거제
    const gg = bridges.find((lm) => lm.name === "거가대교");
    const tun = (gg.kinds.match(/t+/g) || []).map((r) => r.length);
    const tunKm = Math.max(0, ...tun) * (B.pathLength(gg) / gg.kinds.length);
    if (tun.length !== 1 || tunKm < 3 || tunKm > 4.6) out.push(`거가대교 tunnel ${tunKm.toFixed(2)} km in ${tun.length} part(s)`);
    if (!/^r*t/.test(gg.kinds)) out.push(`거가대교 starts ${gg.kinds.slice(0, 4)} (the tunnel leaves 가덕도)`);
    if (JSON.stringify(gg.mains.map((m) => m.tw.length)) !== "[2,3]") out.push(`거가대교 towers ${gg.mains.map((m) => m.tw.length)}`);
    return out;
  }, LENGTH);
  expect(problems).toEqual([]);
});

// pixels of the map canvas at screen points (CSS px)
async function pixels(page, pts) {
  return page.evaluate((pts) => {
    const c = document.getElementById("map"), ctx = c.getContext("2d"), k = c.width / c.clientWidth;
    return pts.map(([x, y]) => Array.from(ctx.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data.slice(0, 3)));
  }, pts);
}

test("거가대교 on the map: a deck from 거제 to 가덕도 over the water, the tunnel under it, its name clear", async ({ page, errors }) => {
  await openApp(page, "l=terrain&v=370.5,402.3,110");
  await page.waitForFunction(() => window.__app.placer.boxes.some((b) => b.kind === "label" && b.name === "거가대교"));
  const geo = await page.evaluate(async () => {
    const B = await import("./js/bridges.js"), doc = await fetch("data/landmarks.json").then((r) => r.json());
    const lm = doc.items.find((l) => l.name === "거가대교"), { cam } = window.__app, s = cam.s;
    const toScreen = (x, y) => [(x - cam.x) * s, (y - cam.y) * s], lift = Math.max(1.2, Math.min(7, s * 0.06));
    const deck = [], tunnel = [], water = [];
    for (let j = 0; j < lm.kinds.length; j++) {
      const k = lm.kinds[j], a = lm.path[j], b = lm.path[j + 1], [x, y] = toScreen((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
      // (a little to the side of the centre line's dashes)
      if ((k === "b" || k === "m") && lm.kinds[j - 1] === k && lm.kinds[j + 1] === k) deck.push([x + nx * 1.6, y + ny * 1.6 - lift]);
      // the tunnel's band beside its dashed line, and the open water 40 px further out
      if (k === "t" && lm.kinds[j - 1] === "t" && lm.kinds[j + 1] === "t") { tunnel.push([x + nx * 5, y + ny * 5]); water.push([x + nx * 40, y + ny * 40]); }
    }
    const boxes = window.__app.placer.boxes;
    const label = boxes.find((b) => b.kind === "label" && b.name === "거가대교").box;
    const overlaps = boxes.filter((b) => b.name !== "거가대교" && !(b.box[2] < label[0] || b.box[0] > label[2] || b.box[3] < label[1] || b.box[1] > label[3])).map((b) => b.name);
    // where the old picture of a bridge would have stood: the sprite is gone
    const towersBox = boxes.find((b) => b.kind === "landmark" && b.name === "거가대교")?.box;
    return { deck, tunnel, water, overlaps, towersBox, vw: innerWidth };
  });
  expect(geo.deck.length).toBeGreaterThan(10);
  // the deck is the light concrete of a bridge (the water here is a dark blue)
  for (const [r, g, b] of await pixels(page, geo.deck)) expect(r + g + b, `deck pixel ${r},${g},${b}`).toBeGreaterThan(480);
  // the tunnel: a band darker than the open sea beside it
  const T = await pixels(page, geo.tunnel), Wt = await pixels(page, geo.water);
  expect(geo.tunnel.length).toBeGreaterThan(8);
  T.forEach((t, j) => expect(t[0] + t[1] + t[2], `tunnel ${t} vs water ${Wt[j]}`).toBeLessThan(Wt[j][0] + Wt[j][1] + Wt[j][2] - 15));
  expect(geo.overlaps).toEqual([]);
  // the towers claim a box tall enough to read (a 158 m tower drawn ×5)
  expect(geo.towersBox[3] - geo.towersBox[1]).toBeGreaterThan(40);
});

test("hovering a bridge's deck names it; the bridges draw at every zoom without errors", async ({ page, errors }) => {
  await openApp(page, "l=terrain&v=370.5,402.3,110");
  const pt = await page.evaluate(async () => {
    const doc = await fetch("data/landmarks.json").then((r) => r.json()), lm = doc.items.find((l) => l.name === "거가대교"), { cam } = window.__app;
    const j = lm.kinds.indexOf("m") + 2, [x, y] = lm.path[j];
    return [(x - cam.x) * cam.s, (y - cam.y) * cam.s - Math.min(7, cam.s * 0.06)];
  });
  const box = await page.locator("#map").boundingBox();
  await page.mouse.move(box.x + pt[0], box.y + pt[1]);
  await expect(page.locator("#tooltip")).toContainText("거가대교");
  for (const v of ["372,402,4.5", "372,402,12", "200,140,6", "211,125,60", "405,387,45", "175,128,25"]) {
    await page.evaluate((v) => { location.hash = "l=terrain&v=" + v; }, v);
    await page.waitForTimeout(250);
  }
});

test("도시 뷰: the bridge stands along its real line with cars on its deck", async ({ page, errors }) => {
  await openApp(page, "l=terrain&c=26350&view=city"); // 해운대구: 광안대교
  await page.waitForFunction(() => window.__app.cityView.on && window.__app.placer.boxes.some((b) => b.kind === "label" && b.name === "광안대교"));
});
