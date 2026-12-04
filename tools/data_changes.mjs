#!/usr/bin/env node
// "이달 바뀐 것": compares web/data with an earlier version of it and writes web/data/changes.json, which the map's
// 새 소식 card reads (js/changes.js). Run by the monthly data refresh (.github/workflows/data-refresh.yml) after the
// pipeline, against the commit it started from:
//
//   node tools/data_changes.mjs --base origin/dev [--date 2026-12-01]
//
// What counts as a change: a figure whose source period (vintages.json) moved, the national totals, and for those
// figures the 시군구 that moved most in the national ranking. Pure function below (computeChanges) for the tests.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const LABELS = {
  population: "인구", density: "인구 밀도", median_age: "중위연령", old_share: "65세 이상 비율", young_share: "어린이 비율", extinction_risk: "인구 재생산 지표",
  pop_change_10y: "10년 인구 증감", jobs_total: "일자리", grdp_per_capita_manwon: "1인당 지역내총생산", grdp_eok: "지역내총생산", wage_avg_manwon: "평균 임금",
  apt_price_per_m2_manwon: "아파트 ㎡당 거래가", tfr: "합계출산율", births: "출생아 수", employment_rate: "고용률", pir_years: "소득 대비 집값",
  doctors_per_1000: "인구 천 명당 의사", single_hh_share: "1인 가구 비율", vacant_share: "빈집 비율", foreign_share: "외국인 비율", degree_share: "대학 졸업 이상",
  fiscal_independence: "재정자립도", renter_share: "전월세 가구 비율", er_km: "응급실 거리", peds_km: "소아과 거리", elem_change_10y: "초등학생 10년 증감", pm25: "초미세먼지",
};
// rank direction for the movers (the data's own ranks run from the highest value down)
const LOW_FIRST = new Set(["median_age", "old_share", "pir_years", "vacant_share", "er_km", "peds_km", "pm25"]);
const has = (v) => typeof v === "number" && !Number.isNaN(v);

function rankMap(cities, key) {
  const xs = cities.filter((c) => has(c[key])).sort((a, b) => (LOW_FIRST.has(key) ? a[key] - b[key] : b[key] - a[key]));
  return new Map(xs.map((c, i) => [c.id, i + 1]));
}

export function computeChanges(prev, cur, { generated, movers = 3 } = {}) {
  const updated = [];
  for (const [key, to] of Object.entries(cur.vintages || {})) {
    const from = prev.vintages?.[key];
    if (String(from ?? "") !== String(to) && LABELS[key]) updated.push({ key, label: LABELS[key], from: from ?? null, to: String(to) });
  }
  const nation = [];
  for (const key of ["population", "jobs", "median_age"]) {
    const a = prev.nation?.[key], b = cur.nation?.[key];
    if (has(a) && has(b) && a !== b) nation.push({ key, label: LABELS[key === "jobs" ? "jobs_total" : key], from: a, to: b, delta: +(b - a).toFixed(4) });
  }
  const moved = [];
  const prevById = new Map((prev.cities || []).map((c) => [c.id, c]));
  for (const { key, label } of updated) {
    if (!(cur.cities || []).some((c) => has(c[key]))) continue;
    const ra = rankMap(prev.cities || [], key), rb = rankMap(cur.cities || [], key);
    const d = (cur.cities || []).filter((c) => ra.has(c.id) && rb.has(c.id)).map((c) => ({ id: c.id, name: c.name, from: ra.get(c.id), to: rb.get(c.id), value: c[key], before: prevById.get(c.id)?.[key] }))
      .filter((x) => x.from !== x.to);
    if (!d.length) continue;
    const up = d.slice().sort((a, b) => (b.from - b.to) - (a.from - a.to) || a.to - b.to || a.id.localeCompare(b.id)).filter((x) => x.from > x.to).slice(0, movers);
    const down = d.slice().sort((a, b) => (a.from - a.to) - (b.from - b.to) || a.to - b.to || a.id.localeCompare(b.id)).filter((x) => x.from < x.to).slice(0, movers);
    moved.push({ key, label, up, down });
  }
  return { generated, updated, nation, movers: moved, empty: !updated.length && !nation.length };
}

const loadAt = (ref, rel) => JSON.parse(ref ? execFileSync("git", ["show", `${ref}:web/data/${rel}`], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 }) : readFileSync(join(ROOT, "web/data", rel), "utf8"));
const snapshot = (ref) => ({ cities: loadAt(ref, "cities.json"), nation: loadAt(ref, "nation.json"), vintages: loadAt(ref, "vintages.json") });

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), opt = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
  const base = opt("--base");
  if (!base) { console.error("usage: node tools/data_changes.mjs --base <git ref> [--date YYYY-MM-DD]"); process.exit(2); }
  const out = computeChanges(snapshot(base), snapshot(null), { generated: opt("--date") || new Date().toISOString().slice(0, 10) });
  if (out.empty) { console.log("no data changes since", base); process.exit(0); }
  writeFileSync(join(ROOT, "web/data/changes.json"), JSON.stringify(out, null, 1) + "\n");
  console.log(`changes.json: ${out.updated.length} figures updated, ${out.movers.length} with rank movers`);
}
