// 한국 렌즈 다섯 (scripts/extra3.py): 재정자립도, 전월세, 응급실·소아과 거리, 초등학생 증감, 초미세먼지.
// The data contract is checked on the shipped files (every 시군구 filled, values in a sane range, catalog/sources/
// vintages agree), then each lens is opened in the app and its numbers read back for fixed places.
const fs = require("fs"), path = require("path");
const { test, expect, openApp, badTokens } = require("../fixtures");
const DATA = path.join(__dirname, "../../../web/data");
const read = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), "utf8"));

// key → [min, max] a real value can take; a value outside means a unit or mapping slip
const RANGE = {
  fiscal_independence: [3, 80], // %
  renter_share: [0.01, 0.9], // 0–1
  er_km: [0.2, 60], // km
  peds_km: [0.2, 200], // km (울릉도 has none: the mainland is ~150 km away)
  elem_change_10y: [-90, 300], // %
  pm25: [4, 40], // ㎍/㎥
};
const KEYS = Object.keys(RANGE);

test("다섯 렌즈 자료: 230개 시군구가 다 차 있고, 값이 말이 되며, 목록·출처·기준 시점이 맞다", async () => {
  const cities = read("cities.json"), catalog = read("lens_catalog.json"), sources = read("sources.json"), vint = read("vintages.json");
  const provinces = read("provinces.json"), nation = read("nation.json");
  expect(cities.length).toBe(230);
  for (const k of KEYS) {
    const e = catalog.find((x) => x.key === k);
    expect(e, `catalog entry ${k}`).toBeTruthy();
    expect(sources.map((s) => s.id), `source of ${k}`).toContain(e.source_id);
    expect(vint[k], `vintage of ${k}`).toBeTruthy();
    const bad = cities.filter((c) => !(typeof c[k] === "number" && c[k] >= RANGE[k][0] && c[k] <= RANGE[k][1])).map((c) => `${c.name}=${c[k]}`);
    expect(bad, k).toEqual([]);
    for (const p of provinces) expect(typeof p.agg[k], `${p.name} ${k}`).toBe("number");
    expect(typeof nation.agg[k]).toBe("number");
  }
  const by = Object.fromEntries(cities.map((c) => [c.name, c]));
  // a few facts that must hold whatever month the data is from
  expect(by["서울 강남구"].fiscal_independence).toBeGreaterThan(by["영양군"].fiscal_independence);
  expect(by["인천 옹진군"].er_km).toBeGreaterThan(by["서울 영등포구"].er_km * 5); // islands vs. downtown
  expect(by["서울 관악구"].renter_share).toBeGreaterThan(by["신안군"].renter_share);
  expect(by["세종특별자치시"].elem_change_10y).toBeGreaterThan(0);
  expect(by["합천군"].elem_change_10y).toBeLessThan(0);
  // 특별시·광역시: one PM2.5 value for the whole city
  expect(new Set(cities.filter((c) => c.metro === "서울").map((c) => c.pm25)).size).toBe(1);
  // the same 시군구 never sits in a different 시도 than its province record says
  for (const p of provinces) for (const id of p.cities) expect(cities.find((c) => c.id === id).province).toBe(p.id);
});

test("다섯 렌즈: 렌즈 목록에 있고, 열면 범례와 도시 값이 단위와 함께 나온다", async ({ page, errors }) => {
  await openApp(page);
  const cities = read("cities.json");
  const gangnam = cities.find((c) => c.name === "서울 강남구");
  const expected = {
    fiscal_independence: `${gangnam.fiscal_independence.toFixed(1)}%`,
    renter_share: `${(gangnam.renter_share * 100).toFixed(1)}%`,
    er_km: "km",
    peds_km: "km",
    elem_change_10y: "%",
    pm25: "㎍/㎥",
  };
  for (const k of KEYS) {
    const id = "x_" + k;
    await expect(page.locator(`#lens-dock .lens-btn[data-id="${id}"]`)).toHaveCount(1);
    await page.evaluate((id) => window.__app.setLens(id), id);
    await expect.poll(() => page.evaluate(() => window.__app.state.lens)).toBe(id);
    const shown = await page.evaluate(([id, cid]) => {
      const L = window.__app.lenses.find((l) => l.id === id);
      const c = window.__app.cities.find((x) => x.id === cid);
      return { text: L.fmt(c[L.city]), note: L.note, group: L.group };
    }, [id, gangnam.id]);
    expect(shown.text, k).toContain(expected[k]);
    expect(badTokens(shown.text + shown.note), k).toEqual([]);
    expect(shown.note.length, k).toBeGreaterThan(20);
  }
  // 증감 렌즈는 부호를 붙이고 0을 가운데 둔다
  const sign = await page.evaluate(() => {
    const L = window.__app.lenses.find((l) => l.id === "x_elem_change_10y");
    return [L.fmt(12.34), L.fmt(-5), L.min + L.max];
  });
  expect(sign[0]).toBe("+12.3%");
  expect(sign[1]).toBe("-5.0%");
  expect(Math.abs(sign[2])).toBeLessThan(1e-9);
  const legend = await page.locator("#legend").innerText().catch(() => "");
  expect(badTokens(legend)).toEqual([]);
});
