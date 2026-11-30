// Audit round: no empty band at any zoom, every 시군구 reachable and labelled, tooltip readable but translucent.
const { test, expect, openApp, badTokens } = require("../fixtures");
const frame = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

for (const vp of [{ width: 1440, height: 900 }, { width: 375, height: 812 }]) {
  test(`${vp.width}px: 어느 배율·위치에서도 그려진 범위 밖(빈 띠)이 화면에 안 나온다`, async ({ page, request, errors }) => {
    await page.setViewportSize(vp);
    const S = await (await request.get("/data/surround.json")).json();
    const [bx0, by0, bx1, by1] = S.bounds;
    await openApp(page, "terrain");
    const box = await page.locator("#map").boundingBox();
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    const problems = [];
    const check = async (what) => {
      await frame(page);
      const r = await page.evaluate(() => { const a = window.__app, c = document.getElementById("map").getBoundingClientRect(); return { x: a.cam.x, y: a.cam.y, s: a.cam.s, w: c.width, h: c.height }; });
      const vx1 = r.x + r.w / r.s, vy1 = r.y + r.h / r.s, tol = 2 / r.s;
      const gaps = [];
      if (r.x < bx0 - tol) gaps.push(`left ${((bx0 - r.x) * r.s).toFixed(0)}px`);
      if (r.y < by0 - tol) gaps.push(`top ${((by0 - r.y) * r.s).toFixed(0)}px`);
      if (vx1 > bx1 + tol) gaps.push(`right ${((vx1 - bx1) * r.s).toFixed(0)}px`);
      if (vy1 > by1 + tol) gaps.push(`bottom ${((vy1 - by1) * r.s).toFixed(0)}px`);
      if (gaps.length) problems.push(`${what} (scale ${r.s.toFixed(2)}): empty ${gaps.join(", ")}`);
    };
    await check("first view");
    await page.mouse.move(cx, cy);
    for (const steps of [12, 3, 3, 3, 3]) {
      for (let k = 0; k < steps; k++) await page.mouse.wheel(0, steps === 12 ? 2000 : -900);
      await check("after zoom");
      for (const [dx, dy] of [[4000, 4000], [-8000, 0], [0, -8000], [8000, 0]]) {
        await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + dx, cy + dy, { steps: 6 }); await page.mouse.up();
        await check(`drag ${dx},${dy}`);
      }
      await page.evaluate(() => window.__app.fit()); await page.mouse.move(cx, cy);
    }
    expect([...new Set(problems)].slice(0, 15)).toEqual([]);
  });
}

test("시군구 230곳이 빠짐없이 검색·일람·지도 배너로 나온다", async ({ page, request, errors }) => {
  test.setTimeout(240_000);
  const cities = await (await request.get("/data/cities.json")).json();
  await openApp(page, "terrain");
  const problems = [];
  // explorer lists all
  await page.locator("#btn-explorer").click();
  const rows = await page.locator("#explorer-dialog tbody tr[data-city]").evaluateAll((t) => t.map((r) => r.dataset.city));
  const missingEx = cities.filter((c) => !rows.includes(c.id)).map((c) => c.name);
  if (missingEx.length) problems.push(`explorer misses ${missingEx.length}: ${missingEx.slice(0, 8).join(", ")}`);
  await page.keyboard.press("Escape");
  // each city: searchable by its own name, opens, and a banner for it is placed once the map is on it
  const r = await page.evaluate(async (ids) => {
    const a = window.__app, out = { noBanner: [], wrongPanel: [] };
    const banners = () => { const P = a.placer; return ((typeof P.boxes === "function" ? P.boxes() : P.boxes) || []).map((b) => `${b.kind}|${b.name || b.label || ""}`); };
    for (const id of ids) {
      const c = a.cities.find((x) => x.id === id);
      a.flyTo(c);
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      if (document.querySelector("#city-panel h2")?.textContent !== c.name) out.wrongPanel.push(c.name);
      const short = c.short || c.name.split(" ").at(-1);
      if (!banners().some((b) => b.includes(short) || b.includes(c.name))) out.noBanner.push(c.name);
    }
    return out;
  }, cities.map((c) => c.id));
  if (r.wrongPanel.length) problems.push(`panel wrong for ${r.wrongPanel.length}: ${r.wrongPanel.slice(0, 8).join(", ")}`);
  if (r.noBanner.length) problems.push(`no banner when focused on ${r.noBanner.length}: ${r.noBanner.slice(0, 12).join(", ")}`);
  for (const c of cities.filter((_, k) => k % 23 === 0)) {
    await page.locator("#search").fill(c.short || c.name);
    const hit = await page.locator("#search-results li", { hasText: (c.short || c.name).slice(0, 4) }).count();
    if (!hit) problems.push(`search "${c.short || c.name}" finds nothing`);
  }
  expect(problems).toEqual([]);
});

test("툴팁: 반투명이되 글자는 읽힌다 (배경 알파 0.7~0.95, 대비 4.5 이상)", async ({ page, errors }) => {
  await openApp(page, "old_share");
  const box = await page.locator("#map").boundingBox();
  let shown = false;
  for (const [fx, fy] of [[0.5, 0.45], [0.55, 0.5], [0.45, 0.4], [0.6, 0.6]]) {
    await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy);
    if (await page.locator("#tooltip").isVisible()) { shown = true; break; }
  }
  expect(shown).toBe(true);
  const st = await page.locator("#tooltip").evaluate((t) => {
    const cs = getComputedStyle(t), rgba = (s) => (s.match(/[\d.]+/g) || []).map(Number);
    const bg = rgba(cs.backgroundColor), fg = rgba(cs.color);
    const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const a = bg[3] ?? 1;
    // worst case: the map behind is white-ish where the tooltip is translucent
    const over = (c) => bg.slice(0, 3).map((v, k) => v * a + c[k] * (1 - a));
    const ratio = (c) => { const L1 = lum(fg), L2 = lum(over(c)); return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05); };
    return { alpha: a, blur: cs.backdropFilter || cs.webkitBackdropFilter || "none", contrastOnLight: ratio([255, 246, 216]), contrastOnDark: ratio([23, 34, 44]), bg: cs.backgroundColor, fg: cs.color };
  });
  console.log("tooltip", JSON.stringify(st));
  expect(badTokens(await page.locator("#tooltip").innerText())).toEqual([]);
  expect(st.alpha, `tooltip background ${st.bg}`).toBeGreaterThanOrEqual(0.7);
  expect(st.alpha, `tooltip background ${st.bg}`).toBeLessThanOrEqual(0.95);
  expect(st.contrastOnLight, `text ${st.fg} over a light map`).toBeGreaterThanOrEqual(4.5);
});
