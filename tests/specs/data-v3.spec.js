// Data sanity for world3 (quantised), 행정동, province aggregates and province time series.
const { test, expect } = require("@playwright/test");

const get = async (request, f) => { const r = await request.get(`/data/${f}.json`); return r.ok() ? r.json() : null; };

test("world3 decodes to world.json (cells, owner, quantised values within one step)", async ({ request }) => {
  const [w, w3] = await Promise.all([get(request, "world"), get(request, "world3")]);
  test.skip(!w3, "no world3.json");
  const problems = [];
  let acc = 0; const cells = w3.cells_delta.map((d) => (acc += d));
  if (cells.length !== w.cells.length || cells.some((g, k) => g !== w.cells[k])) problems.push("cells_delta does not rebuild cells");
  for (const k of ["owner", "province", "terrain", "feature"]) if (w3[k] && w[k] && w3[k].some((v, i) => v !== w[k][i])) problems.push(`${k} differs`);
  const nullable = new Set(w3.nullable || []);
  for (const [k, sc] of Object.entries(w3.scale || {})) {
    if (!w3[k] || !w[k]) continue;
    let bad = 0, first = null;
    for (let i = 0; i < w[k].length; i++) {
      const q = w3[k][i], v = w[k][i];
      const dec = nullable.has(k) && q === -1 ? null : q / sc;
      if (v == null || dec == null) { if ((v == null) !== (dec == null)) { bad++; first ??= `${i}: ${v} vs ${dec}`; } continue; }
      if (Math.abs(dec - v) > 1 / sc + 1e-9) { bad++; first ??= `${i}: ${v} vs ${dec}`; }
    }
    if (bad) problems.push(`${k}: ${bad} cells off by more than one step (e.g. ${first})`);
  }
  const popW = w.pop.reduce((a, b) => a + (b || 0), 0), pop3 = w3.pop.reduce((a, b) => a + (b || 0), 0);
  if (Math.abs(popW - pop3) / popW > 0.005) problems.push(`pop sum ${pop3} vs ${popW}`);
  expect(problems).toEqual([]);
});

test("행정동: unique codes, valid city, populations add up to the city", async ({ request }) => {
  const [dongs, cities, w] = await Promise.all([get(request, "dongs"), get(request, "cities"), get(request, "world")]);
  test.skip(!dongs, "no dongs.json");
  const problems = [];
  expect(new Set(dongs.map((d) => d.code)).size).toBe(dongs.length);
  const city = Object.fromEntries(cities.map((c) => [c.id, c]));
  const sum = {};
  for (const d of dongs) {
    if (!city[d.city]) { problems.push(`${d.name} ${d.code}: unknown city ${d.city}`); continue; }
    if (!(d.pop >= 0) || !(d.area_km2 > 0)) problems.push(`${d.name} ${d.code}: pop ${d.pop} area ${d.area_km2}`);
    if (d.old_share != null && !(d.old_share >= 0 && d.old_share <= 1)) problems.push(`${d.name}: old_share ${d.old_share}`);
    sum[d.city] = (sum[d.city] || 0) + d.pop;
  }
  for (const c of cities) if (sum[c.id] != null && Math.abs(sum[c.id] - c.population) / c.population > 0.03) problems.push(`${c.name}: dongs ${sum[c.id]} vs city ${c.population}`);
  for (const c of cities) if (sum[c.id] == null) problems.push(`${c.name}: no dongs`);
  if (w.dong) { const max = Math.max(...w.dong.filter((v) => v != null)); if (max >= dongs.length) problems.push(`world.dong index ${max} >= ${dongs.length}`); }
  expect(problems.slice(0, 30)).toEqual([]);
});

test("시도 집계와 시도 시계열이 도시 합과 맞는다", async ({ request }) => {
  const [provinces, cities, T] = await Promise.all([get(request, "provinces"), get(request, "cities"), get(request, "timeline")]);
  const problems = [];
  for (const p of provinces) {
    const cs = cities.filter((c) => c.province === p.id), pop = cs.reduce((s, c) => s + c.population, 0);
    if (Math.abs(pop - p.population) / p.population > 0.01) problems.push(`${p.name}: cities ${pop} vs province ${p.population}`);
    const ts = T.series.pop["p" + p.id];
    if (ts) {
      const last = ts.at(-1);
      if (last != null && Math.abs(last - p.population) / p.population > 0.02) problems.push(`${p.name}: timeline p${p.id} latest ${last} vs ${p.population}`);
      if (ts.length !== T.years.length) problems.push(`p${p.id}: length ${ts.length}`);
    }
    for (const [k, v] of Object.entries(p.agg || {})) if (typeof v === "number" && !Number.isFinite(v)) problems.push(`${p.name}: agg.${k} ${v}`);
    for (const k of ["apt_share", "old_share", "single_hh_share"]) if (p.agg?.[k] != null && !(p.agg[k] >= 0 && p.agg[k] <= 1)) problems.push(`${p.name}: agg.${k} ${p.agg[k]}`);
  }
  expect(problems).toEqual([]);
});
