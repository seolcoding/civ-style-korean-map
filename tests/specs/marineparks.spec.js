// 해상·해안 국립공원의 바다 구역 (data/marine_parks.json → marineparks.js): four parks, sea tiles only, each next to
// its park, and hovering one names the park.
const { test, expect, openApp, badTokens } = require("./fixtures");

test("marine_parks.json: the four sea parks, their sea tiles off the land and touching the park", async ({ page, errors }) => {
  await openApp(page);
  const r = await page.evaluate(async () => {
    const d = await fetch("data/marine_parks.json").then((x) => x.json());
    const { W, G } = window.__app, out = [];
    const names = d.parks.map((p) => p.name).sort();
    for (const p of d.parks) {
      if (!p.sea_cells.length) out.push(`${p.name}: no sea`);
      if (!(p.designated > 1960 && p.designated < 2000)) out.push(`${p.name}: year ${p.designated}`);
      const own = new Set(p.sea_cells);
      for (const c of p.sea_cells) if (W.owner[c] >= 0) { out.push(`${p.name}: ${c} is land`); break; }
      // every sea tile reaches the park through its own sea tiles
      const seen = new Set(), q = p.sea_cells.filter((c) => G.nb(c).some((j) => W.park[j] === p.park));
      q.forEach((c) => seen.add(c));
      while (q.length) for (const j of G.nb(q.pop())) if (own.has(j) && !seen.has(j)) { seen.add(j); q.push(j); }
      if (seen.size !== own.size) out.push(`${p.name}: ${own.size - seen.size} sea tiles cut off`);
    }
    return { out, names };
  });
  expect(r.out).toEqual([]);
  expect(r.names).toEqual(["다도해해상 국립공원", "변산반도 국립공원", "태안해안 국립공원", "한려해상 국립공원"]);
});

test("hovering a park's sea names the park", async ({ page, errors }) => {
  await openApp(page, "l=terrain&v=200,470,4");
  const pt = await page.evaluate(async () => {
    const d = await fetch("data/marine_parks.json").then((x) => x.json());
    const { G, cam, W } = window.__app, p = d.parks.find((q) => q.name.startsWith("다도해"));
    // a sea tile whose neighbours are all park sea too, on screen
    const own = new Set(p.sea_cells);
    const c = p.sea_cells.find((i) => G.nb(i).every((j) => own.has(j)) && (G.cx[i] - cam.x) * cam.s > 300 && (G.cx[i] - cam.x) * cam.s < 1000 && (G.cy[i] - cam.y) * cam.s > 150 && (G.cy[i] - cam.y) * cam.s < 700);
    return c == null ? null : [(G.cx[c] - cam.x) * cam.s, (G.cy[c] - cam.y) * cam.s];
  });
  expect(pt).toBeTruthy();
  const box = await page.locator("#map").boundingBox();
  await page.mouse.move(box.x + pt[0], box.y + pt[1]);
  const tip = page.locator("#tooltip");
  await expect(tip).toBeVisible();
  await expect(tip).toContainText("다도해해상 국립공원");
  await expect(tip).toContainText("1981년 지정");
  expect(badTokens(await tip.innerText())).toEqual([]);
});
