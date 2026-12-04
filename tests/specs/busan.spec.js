// 해양수도 부산 (data/busan.json → busan.js): the data is sound and sourced, the 부산 시도 panel tells the port city's
// story, each 부산 자치구 says its part, the 부산 plate wears its "해양수도" tab, and the city view works the harbours.
const { test, expect, openApp, badTokens } = require("./fixtures");

test("busan.json: every figure has its source, the 자치구 and landmarks are real, the harbours are on the water", async ({ page, errors }) => {
  await openApp(page);
  const problems = await page.evaluate(async () => {
    const [doc, lms, sources, { pickHex }] = await Promise.all(["busan", "landmarks", "sources"].map((n) => fetch(`data/${n}.json`).then((r) => r.json())).concat(import("./js/world.js")));
    const { W, cities } = window.__app, byId = Object.fromEntries(cities.map((c) => [c.id, c])), names = new Set(lms.items.map((x) => x.name));
    const out = [], p = (m) => out.push(m);
    const src = (k, where) => { const s = doc.sources[k]; if (!s || !/^https:\/\/[^ ]+$/.test(s.url) || !s.name || !s.org) p(`${where}: source ${k}`); };
    if (doc.stats.length < 6) p(`only ${doc.stats.length} figures`);
    for (const s of doc.stats) { src(s.src, s.label); if (!s.value || !s.sub) p(`${s.label}: empty`); }
    for (const g of doc.gates) { for (const k of g.src) src(k, g.name); if (!names.has(g.lm)) p(`${g.name}: landmark ${g.lm}`); }
    for (const x of doc.institutions) { for (const k of x.src) src(k, x.name); if (byId[x.city]?.province !== "26") p(`${x.name}: city ${x.city}`); }
    for (const t of doc.timeline) src(t.src, String(t.year));
    if (doc.timeline.some((t, i) => i && t.year < doc.timeline[i - 1].year)) p("timeline out of order");
    for (const [id, d] of Object.entries(doc.districts)) {
      if (byId[id]?.province !== "26") p(`district ${id}`);
      for (const n of d.lm) if (!names.has(n)) p(`${id}: landmark ${n}`);
    }
    const sea = (x, y) => { const i = pickHex(W, x, y); return i < 0 || W.owner[i] < 0; };
    for (const h of doc.harbors) {
      if (byId[h.city]?.province !== "26") p(`harbour city ${h.city}`);
      if (!sea(h.x, h.y)) p(`harbour ${h.city} on land`);
      if (!sea(h.lane[0], h.lane[1]) || !sea(h.lane[2], h.lane[3])) p(`harbour ${h.city}: lane ends on land`);
      // each quay sits on the coast: land on one side of it, water on the other
      for (const [x, y, hd] of h.quays) if (sea(x - Math.cos(hd) * 0.5, y - Math.sin(hd) * 0.5) || !sea(x + Math.cos(hd) * 0.5, y + Math.sin(hd) * 0.5)) p(`harbour ${h.city}: quay ${x},${y} not on the coast`);
    }
    if (!doc.harbors.some((h) => h.kind === "container" && h.quays.length >= 3)) p("no container terminal with cranes");
    if (!sources.some((s) => s.id === "busan")) p("no line in sources.json");
    for (const n of ["부산항 신항", "김해국제공항", "가덕도신공항 (건설 중)", "부산역", "해양수산부", "영화의전당"]) {
      const lm = lms.items.find((x) => x.name === n);
      if (!lm) p(`landmark ${n} missing`); else if (byId[lm.city]?.province !== "26") p(`${n} in ${lm.city}`);
    }
    return out;
  });
  expect(problems).toEqual([]);
});

test("새 관문 그림(항만·여객선·공항·역·청사·영화관)이 그려진다", async ({ page, errors }) => {
  await openApp(page);
  const r = await page.evaluate(async () => {
    const { drawSprite, SPRITES } = await import("./js/sprites.js");
    const ctx = document.createElement("canvas").getContext("2d");
    return ["port", "ferry", "airport", "station", "ministry", "cinema"].map((k) => [k, SPRITES.includes(k) && drawSprite(ctx, k, 20, 30, 24, k === "airport" ? { accent: "build" } : {})]);
  });
  expect(r.filter(([, ok]) => !ok)).toEqual([]);
});

test("부산 이름표에만 '해양수도' 작은 둘째 줄이 붙는다", async ({ page, errors }) => {
  await openApp(page);
  const r = await page.evaluate(async () => {
    const { bannerTag, measureBanner } = await import("./js/banner.js");
    const { cities, provinces } = window.__app, ctx = document.createElement("canvas").getContext("2d");
    const plain = measureBanner(ctx, "부산", "12", true), tagged = measureBanner(ctx, "부산", "12", true, "해양수도");
    return {
      metro: bannerTag({ isMetro: true, name: "부산" }, false), seoul: bannerTag({ isMetro: true, name: "서울" }, false),
      prov: bannerTag(provinces.find((p) => p.id === "26"), true), other: bannerTag(provinces.find((p) => p.id === "11"), true),
      gu: bannerTag(cities.find((c) => c.id === "26350"), false),
      // a small second line under the name (not a tab beside it): the plate is as wide as the wider of the two lines
      compact: tagged.w === Math.max(plain.w, plain.sizeW + 12 + tagged.tagW) && tagged.h === plain.h + 8 && tagged.tagW < 60,
    };
  });
  expect(r).toEqual({ metro: "해양수도", seoul: "", prov: "해양수도", other: "", gu: "", compact: true });
});

test("부산 시도 패널: 해양수도 부분에 수치·관문·기관·연표·자치구가 출처와 함께 나온다", async ({ page, errors }) => {
  await openApp(page);
  await page.evaluate(() => window.__app.openProvince(window.__app.provinces.find((p) => p.id === "26"), true));
  const sec = page.locator("#city-panel #sec-busan");
  await expect(sec).toBeVisible();
  await expect(sec).toContainText("해양수도 부산");
  await expect(sec).toContainText("2,488만 TEU");
  await expect(sec).toContainText("세계 7위");
  await expect(sec.locator(".bsn-stat")).toHaveCount(8);
  await expect(sec.locator(".bsn-gate")).toHaveCount(3);
  await expect(sec.locator(".bsn-tl li")).toHaveCount(8);
  const refs = sec.locator("a.bsn-ref");
  expect(await refs.count()).toBeGreaterThanOrEqual(15);
  for (const a of await refs.all()) { expect(await a.getAttribute("href")).toMatch(/^https:\/\//); expect(await a.getAttribute("rel")).toContain("noopener"); }
  expect(badTokens(await sec.innerText())).toEqual([]);
  // a 자치구 chip opens that city
  await sec.locator('.bsn-chip[data-city="26440"]').click();
  await expect(page.locator("#city-panel h2")).toContainText("강서구");
  // another 시도 has no such section
  await page.evaluate(() => window.__app.openProvince(window.__app.provinces.find((p) => p.id === "11"), true));
  await expect(page.locator("#city-panel h2")).toContainText("서울");
  await expect(page.locator("#city-panel #sec-busan")).toHaveCount(0);
});

test("부산 자치구 패널: 맡은 몫과 명소, 부산 전체로 가는 단추", async ({ page, errors }) => {
  await openApp(page, "c=26440");
  const sec = page.locator("#city-panel #sec-busan");
  await expect(sec).toBeVisible();
  await expect(sec).toContainText("하늘·바다 관문");
  await expect(sec.locator(".bsn-lm")).toHaveCount(3);
  await expect(page.locator('#city-panel .cp-nav [data-to="sec-busan"]')).toHaveCount(1);
  // a landmark name flies to it
  const before = await page.evaluate(() => ({ ...window.__app.cam }));
  await sec.locator("button.bsn-lm", { hasText: "김해국제공항" }).click();
  await expect.poll(() => page.evaluate(() => window.__app.cam.x)).not.toBe(before.x);
  // the last button opens the whole story
  await sec.locator(".bsn-more").click();
  await expect(page.locator("#city-panel h2")).toContainText("부산광역시");
  await expect(page.locator("#city-panel #sec-busan .bsn-stat").first()).toBeVisible();
  // a 자치구 without a part of its own still gets the strip; a city outside 부산 does not
  await page.evaluate(() => window.__app.flyTo(window.__app.cities.find((c) => c.id === "26410")));
  await expect(page.locator("#city-panel #sec-busan")).toContainText("해양수도 부산");
  await page.evaluate(() => window.__app.flyTo(window.__app.cities.find((c) => c.id === "41110")));
  await expect(page.locator("#city-panel h2")).toContainText("수원");
  await expect(page.locator("#city-panel #sec-busan")).toHaveCount(0);
});

test("도시 뷰: 부산 남구 부두에 크레인과 배가 놓이고, 같은 도시는 늘 같은 자리다", async ({ page, errors }) => {
  await openApp(page, "l=terrain&c=26290&view=city");
  await expect.poll(() => page.evaluate(() => window.__app.life.scene?.port?.cranes.length || 0)).toBeGreaterThanOrEqual(3);
  const r = await page.evaluate(() => {
    const { life, busan } = window.__app, P = life.scene.port, H = busan.harbor("26290");
    const q = H.flatMap((h) => h.quays);
    return {
      cranesOnQuays: P.cranes.every((c, j) => c.x === q[j][0] && c.y === q[j][1]),
      berthed: P.ships.filter((s) => !s.t).length, moving: P.ships.filter((s) => s.t).length,
      first: P.ships.map((s) => [s.kind, s.seed]),
    };
  });
  expect(r.cranesOnQuays).toBe(true);
  expect(r.berthed).toBeGreaterThanOrEqual(2);
  expect(r.moving).toBeGreaterThanOrEqual(1);
  // the scene is seeded by the city: back in again, the same ships
  await page.evaluate(() => window.__app.cityView.exit({ quiet: true }));
  await page.evaluate(() => window.__app.cityView.sync(window.__app.cities.find((c) => c.id === "41110")));
  await expect.poll(() => page.evaluate(() => window.__app.life.scene?.city?.id)).toBe("41110");
  expect(await page.evaluate(() => window.__app.life.scene.port.ships.length)).toBe(0);
  await page.evaluate(() => window.__app.cityView.sync(window.__app.cities.find((c) => c.id === "26290")));
  await expect.poll(() => page.evaluate(() => window.__app.life.scene?.city?.id)).toBe("26290");
  expect(await page.evaluate(() => window.__app.life.scene.port.ships.map((s) => [s.kind, s.seed]))).toEqual(r.first);
});
