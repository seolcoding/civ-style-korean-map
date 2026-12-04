// Data sanity on the JSON the page loads. Runs in Node via the test server.
const { test, expect } = require("@playwright/test");

let D;
test.beforeAll(async ({ request }) => {
  D = {};
  for (const f of ["cities", "world", "provinces", "nation", "timeline", "layers", "sources"]) {
    const r = await request.get(`/data/${f}.json`);
    expect(r.ok(), f).toBeTruthy();
    D[f] = await r.json();
  }
});

test("cities: unique ids, sane core fields", () => {
  const cs = D.cities, problems = [];
  expect(cs.length).toBeGreaterThan(150);
  expect(new Set(cs.map((c) => c.id)).size).toBe(cs.length);
  expect(new Set(cs.map((c) => c.name + c.province)).size).toBe(cs.length);
  const provIds = new Set(D.provinces.map((p) => p.id));
  for (const c of cs) {
    const p = (m) => problems.push(`${c.name}: ${m}`);
    if (!provIds.has(c.province)) p(`unknown province ${c.province}`);
    if (!(c.population > 0)) p(`population ${c.population}`);
    if (!(c.area_km2 > 0)) p(`area ${c.area_km2}`);
    if (Math.abs(c.density - c.population / c.area_km2) / c.density > 0.05) p(`density ${c.density} vs pop/area ${(c.population / c.area_km2).toFixed(1)}`);
    if (!(c.median_age > 25 && c.median_age < 75)) p(`median_age ${c.median_age}`);
    for (const k of ["old_share", "young_share", "degree_share", "land_forest", "land_farm", "land_urban"]) if (c[k] != null && !(c[k] >= 0 && c[k] <= 1)) p(`${k} ${c[k]}`);
    if (c.land_forest != null && c.land_farm != null && c.land_urban != null && c.land_forest + c.land_farm + c.land_urban > 1.02) p(`land shares sum ${(c.land_forest + c.land_farm + c.land_urban).toFixed(2)}`);
    if (c.age_hist?.length !== 21) p(`age_hist length ${c.age_hist?.length}`);
    if (c.age_hist && Math.abs(c.age_hist.reduce((a, b) => a + b, 0) - c.population) / c.population > 0.05) p(`age_hist sum ${c.age_hist.reduce((a, b) => a + b, 0)} vs population ${c.population}`);
    for (const k of ["food", "production", "gold", "science", "culture"]) if (!(c.yields[k] >= 0)) p(`yield ${k} ${c.yields[k]}`);
    for (const [k, r] of Object.entries(c.ranks)) if (!(Number.isInteger(r) && r >= 1 && r <= cs.length)) p(`rank ${k} ${r}`);
    if (c.extinction_risk != null && !(c.extinction_risk > 0 && c.extinction_risk < 5)) p(`extinction ${c.extinction_risk}`);
    if (c.growth != null && Math.abs(c.growth) > 0.3) p(`growth ${c.growth}`);
    if (c.pop_change_10y != null && Math.abs(c.pop_change_10y) > 1.5) p(`pop_change_10y ${c.pop_change_10y}`);
    if (c.grdp_per_capita_manwon != null && Math.abs(c.grdp_eok * 1e4 / c.population - c.grdp_per_capita_manwon) / c.grdp_per_capita_manwon > 0.05) p(`gdppc ${c.grdp_per_capita_manwon} vs grdp/pop ${(c.grdp_eok * 1e4 / c.population).toFixed(0)}`);
    if (c.wage_avg_manwon != null && !(c.wage_avg_manwon > 1000 && c.wage_avg_manwon < 20000)) p(`wage ${c.wage_avg_manwon}`);
    if (c.jobs_total != null && Math.abs(Object.values(c.jobs).reduce((a, b) => a + b, 0) - c.jobs_total) > 3000 + c.jobs_total * 0.02) p(`jobs sum ${Object.values(c.jobs).reduce((a, b) => a + b, 0)} vs jobs_total ${c.jobs_total}`);
  }
  expect(problems).toEqual([]);
});

test("ranks agree with values", () => {
  const cs = D.cities, problems = [];
  const keyOf = { population: (c) => c.population, density: (c) => c.density, food: (c) => c.yields.food, production: (c) => c.yields.production, gold: (c) => c.yields.gold, science: (c) => c.yields.science, culture: (c) => c.yields.culture };
  for (const [k, f] of Object.entries(keyOf)) {
    const sorted = [...cs].sort((a, b) => f(b) - f(a));
    sorted.forEach((c, i) => { if (c.ranks[k] != null && Math.abs(c.ranks[k] - (i + 1)) > 0 && f(c) !== f(sorted[c.ranks[k] - 1])) problems.push(`${c.name}: rank ${k} ${c.ranks[k]}, value order ${i + 1}`); });
  }
  expect(problems.slice(0, 20)).toEqual([]);
});

test("nation totals match city sums", () => {
  const sum = (f) => D.cities.reduce((s, c) => s + (f(c) || 0), 0);
  const close = (a, b, tol, label) => expect(Math.abs(a - b) / b, `${label}: cities ${a} vs nation ${b}`).toBeLessThan(tol);
  close(sum((c) => c.population), D.nation.population, 0.01, "population");
  for (const k of ["food", "production", "gold", "science", "culture"]) if (D.nation[k] != null) close(sum((c) => c.yields[k]), D.nation[k], 0.02, k);
});

test("world grid: arrays sized, owners valid, city centres owned by the city", () => {
  const W = D.world, problems = [];
  // v1: dense cols*rows arrays; v2: arrays hold land cells only, W.cells maps each to its grid index (app.js expands them)
  const sparse = Array.isArray(W.cells);
  const m = sparse ? W.cells.length : W.cols * W.rows;
  const pos = sparse ? new Map(W.cells.map((g, k) => [g, k])) : null;
  const at = (arr, g) => (sparse ? (pos.has(g) ? arr[pos.get(g)] : undefined) : arr[g]);
  const PER_CELL = ["terrain", "feature", "owner", "province", "elev", "pop", "median_age", "old_share", "young_share"];
  for (const k of PER_CELL) if (Array.isArray(W[k]) && W[k].length !== m) problems.push(`${k} length ${W[k].length} != ${m}`);
  for (const [k, v] of Object.entries(W.yields || {})) if (v.length !== m) problems.push(`yields.${k} length ${v.length}`);
  for (const o of W.owner) if (o != null && o >= D.cities.length) { problems.push(`owner index ${o} out of range`); break; }
  const owned = new Map(); for (const o of W.owner) if (o != null && o >= 0) owned.set(o, (owned.get(o) || 0) + 1);
  D.cities.forEach((c, k) => { if (!owned.get(k)) problems.push(`${c.name}: owns no cells`); });
  D.cities.forEach((c, k) => {
    if (at(W.owner, c.centre) !== k) problems.push(`${c.name}: centre hex ${c.centre} owner ${at(W.owner, c.centre)} != ${k}`);
    if (Array.isArray(c.cells)) {
      if (!c.cells.length) problems.push(`${c.name}: no cells`);
      const wrong = c.cells.filter((g) => at(W.owner, g) !== k);
      if (wrong.length) problems.push(`${c.name}: ${wrong.length} cells owned by another city`);
    }
  });
  const popSum = W.pop.reduce((a, b) => a + (b || 0), 0);
  if (Math.abs(popSum - D.nation.population) / D.nation.population > 0.02) problems.push(`hex pop sum ${popSum} vs nation ${D.nation.population}`);
  // each city's hexes hold its own population (a 행정동 across a city border must not land on the neighbour's hexes)
  const byOwner = new Map(); W.owner.forEach((o, j) => { if (o != null && o >= 0) byOwner.set(o, (byOwner.get(o) || 0) + (W.pop[j] || 0)); });
  D.cities.forEach((c, k) => { const h = byOwner.get(k) || 0; if (Math.abs(h - c.population) / c.population > 0.005) problems.push(`${c.name}: hex pop ${Math.round(h)} vs ${c.population}`); });
  expect(problems).toEqual([]);
});

test("timeline: series shape, latest year matches cities, no wild jumps", () => {
  const T = D.timeline, ny = T.years.length, problems = [];
  expect(T.years).toEqual([...T.years].sort((a, b) => a - b));
  const ids = new Set(D.cities.map((c) => c.id));
  for (const [key, byCity] of Object.entries(T.series)) {
    for (const id of ids) if (!(id in byCity)) problems.push(`${key}: missing city ${id}`);
    for (const [id, arr] of Object.entries(byCity)) {
      if (!Array.isArray(arr)) continue;
      if (arr.length !== ny) { problems.push(`${key}/${id}: length ${arr.length}`); continue; }
      if (arr.some((v) => v != null && !Number.isFinite(v))) problems.push(`${key}/${id}: non-finite`);
      if (["pop", "grdp", "production", "science", "culture", "food"].includes(key) && arr.some((v) => v != null && v < 0)) problems.push(`${key}/${id}: negative`);
    }
    const avail = T.available?.[key];
    // food: KOSIS farmland table has no rows for some districts (옹진군, 광주 자치구), so nulls there are by design
    if (avail && key !== "food") for (const id of ids) { const arr = byCity[id]; if (!Array.isArray(arr)) continue; for (const y of avail) { const v = arr[T.years.indexOf(y)]; if (v == null) { problems.push(`${key}/${id}: null in available year ${y}`); break; } } }
  }
  const name = Object.fromEntries(D.cities.map((c) => [c.id, c.name]));
  for (const c of D.cities) {
    const pop = T.series.pop[c.id];
    if (!pop) continue;
    const last = pop[ny - 1];
    if (last != null && Math.abs(last - c.population) / c.population > 0.02) problems.push(`pop/${c.name}: latest ${last} vs cities.json ${c.population}`);
    for (let k = 1; k < ny; k++) if (pop[k] != null && pop[k - 1] != null && Math.abs(pop[k] / pop[k - 1] - 1) > 0.4) problems.push(`pop/${name[c.id]}: ${T.years[k - 1]}→${T.years[k]} ${pop[k - 1]}→${pop[k]}`);
    const oa = T.series.old_share?.[c.id];
    if (oa?.some((v) => v != null && !(v >= 0 && v <= 1))) problems.push(`old_share/${c.name}: out of [0,1]`);
  }
  expect(problems.slice(0, 40)).toEqual([]);
});

test("layers: wonders and points inside the map", () => {
  const L = D.layers, problems = [];
  expect(L.wonders?.length).toBeGreaterThan(10);
  for (const [k, v] of Object.entries(L)) if (Array.isArray(v)) for (const it of v) {
    const lon = it.lon ?? it.x, lat = it.lat ?? it.y;
    if (lon != null && !(lon > 124 && lon < 132 && lat > 33 && lat < 39)) problems.push(`${k}/${it.name}: ${lon},${lat}`);
  }
  expect(problems.slice(0, 20)).toEqual([]);
});

test("newer fields: urban_class, jobs, tfr, pir, treasury in range when present", () => {
  const W = D.world, problems = [];
  const m = Array.isArray(W.cells) ? W.cells.length : W.cols * W.rows;
  if (W.urban_class) { if (W.urban_class.length !== m) problems.push(`urban_class length ${W.urban_class.length}`); if (W.urban_class.some((v) => ![0, 1, 2, null].includes(v))) problems.push("urban_class outside 0/1/2"); }
  if (W.jobs) { if (W.jobs.length !== m) problems.push(`jobs length ${W.jobs.length}`); if (W.jobs.some((v) => v != null && v < 0)) problems.push("negative jobs"); }
  for (const c of D.cities) {
    if (c.tfr != null && !(c.tfr > 0.3 && c.tfr < 3)) problems.push(`${c.name}: tfr ${c.tfr}`);
    if (c.pir_years != null && !(c.pir_years > 0.5 && c.pir_years < 60)) problems.push(`${c.name}: pir_years ${c.pir_years}`);
    if (c.workers_here != null && !(c.workers_here >= 0)) problems.push(`${c.name}: workers_here ${c.workers_here}`);
  }
  for (const p of D.provinces) if (p.treasury != null) for (const [k, v] of Object.entries(p.treasury)) if (typeof v === "number" && !Number.isFinite(v)) problems.push(`${p.name}: treasury.${k} ${v}`);
  expect(problems.slice(0, 30)).toEqual([]);
});
