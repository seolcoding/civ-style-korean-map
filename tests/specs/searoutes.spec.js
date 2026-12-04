// 뱃길 (data/sea_routes.json → searoutes.js): routes start and end at their ports and keep to the sea, and on the
// terrain map the ferries draw on their own layer; on a statistics map they do not.
const { test, expect, openApp } = require("./fixtures");

test("sea_routes.json: each route joins its two ports and stays off the land", async ({ page, errors }) => {
  await openApp(page);
  const bad = await page.evaluate(async () => {
    const [d, { pickHex }] = await Promise.all([fetch("data/sea_routes.json").then((r) => r.json()), import("./js/world.js")]);
    const { W } = window.__app, out = [], port = Object.fromEntries(d.ports.map((p) => [p.name, p]));
    if (d.routes.length < 12) out.push(`only ${d.routes.length} routes`);
    for (const r of d.routes) {
      const a = port[r.from], b = port[r.to], l = r.line;
      if (!a || !b) { out.push(`${r.from}–${r.to}: unknown port`); continue; }
      if (Math.hypot(l[0][0] - a.x, l[0][1] - a.y) > 0.5 || Math.hypot(l.at(-1)[0] - b.x, l.at(-1)[1] - b.y) > 0.5) out.push(`${r.from}–${r.to}: ends off its ports`);
      let land = 0, n = 0, run = 0;
      for (let j = 1; j < l.length; j++) {
        const L = Math.hypot(l[j][0] - l[j - 1][0], l[j][1] - l[j - 1][1]);
        for (let s = 0; s < L; s += 0.5, n++) {
          const f = s / L, i = pickHex(W, l[j - 1][0] + (l[j][0] - l[j - 1][0]) * f, l[j - 1][1] + (l[j][1] - l[j - 1][1]) * f);
          if (run + s > 3 && run + s < r.km - 3 && i >= 0 && W.owner[i] >= 0) land++;
        }
        run += L;
      }
      if (land / n > 0.12) out.push( // (a narrow channel such as 통영운하 is narrower than a tile)
        `${r.from}–${r.to}: ${Math.round((100 * land) / n)}% over land`);
    }
    return out;
  });
  expect(bad).toEqual([]);
});

test("on the terrain map the ferries sail; on a statistics map they do not", async ({ page, errors }) => {
  await openApp(page, "l=terrain&v=250,440,3");
  const painted = () => page.evaluate(() => {
    const c = document.getElementById("ferry-layer");
    if (!c || !c.width) return 0;
    const a = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let n = 0; for (let k = 3; k < a.length; k += 4) if (a[k]) n++;
    return n;
  });
  await expect.poll(painted, { timeout: 8000 }).toBeGreaterThan(20);
  await page.evaluate(() => window.__app.setLens("density"));
  await expect.poll(painted, { timeout: 8000 }).toBe(0);
});
