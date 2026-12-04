// 닮은 도시: the 시군구 whose profile is closest to a city's, in the manner of peer-city tools (Chicago Fed's Peer
// City Identification Tool, Data Commons' "similar places"). Each figure below is turned into a z-score across the
// 230 cities (on a log scale where the spread is skewed), and two cities are as far apart as the root mean square of
// their z-score gaps over the figures both have. Size is a figure like the others, so a big city's peers are big too.
import { lucide } from "./icons.js";
import { shortName } from "./numbers.js";

const share = (c, inds) => {
  const t = c.jobs_total || 0;
  if (!t || !c.jobs) return null;
  let s = 0;
  for (const [k, v] of Object.entries(c.jobs)) if (inds.some((p) => k.startsWith(p))) s += v;
  return s / t;
};
const pos = (v) => (v != null && v > 0 ? Math.log(v) : null);
// [label, value of a city]: a label names what two cities have in common when their gap on it is small
export const FEATURES = [
  ["인구 규모", (c) => pos(c.population)],
  ["인구밀도", (c) => pos(c.density)],
  ["중위연령", (c) => c.median_age],
  ["고령인구 비율", (c) => c.old_share],
  ["10년 인구 증감", (c) => c.pop_change_10y],
  ["출산율", (c) => c.tfr],
  ["1인당 GRDP", (c) => pos(c.grdp_per_capita_manwon)],
  ["평균 급여", (c) => pos(c.wage_avg_manwon)],
  ["아파트값", (c) => pos(c.apt_price_per_m2_manwon)],
  ["대졸 비율", (c) => c.degree_share],
  ["고용률", (c) => c.employment_rate],
  ["1인가구 비율", (c) => c.single_hh_share],
  ["제조업 비중", (c) => share(c, ["제조업"])],
  ["농림어업 비중", (c) => share(c, ["농업"])],
  ["지식산업 비중", (c) => share(c, ["정보통신", "전문과학", "금융"])],
  ["관광·음식 비중", (c) => share(c, ["숙박", "예술"])],
  ["산림 비율", (c) => c.land_forest],
];
const MIN_SHARED = 8; // figures two cities must both have to be compared at all

const cache = new WeakMap();
function zTable(cities) {
  let t = cache.get(cities);
  if (t) return t;
  const cols = FEATURES.map(([, f]) => {
    const raw = cities.map((c) => { const v = f(c); return v == null || !Number.isFinite(v) ? null : v; });
    const got = raw.filter((v) => v != null);
    if (got.length < cities.length / 2) return null; // too patchy to steer the match
    const m = got.reduce((a, b) => a + b, 0) / got.length;
    const sd = Math.sqrt(got.reduce((a, b) => a + (b - m) ** 2, 0) / got.length) || 1;
    return raw.map((v) => (v == null ? null : (v - m) / sd));
  });
  t = { cols, index: new Map(cities.map((c, k) => [c, k])) };
  cache.set(cities, t);
  return t;
}

// the k cities nearest to c: [{ city, score (0–100, higher is closer), alike: [labels of the closest figures] }]
export function similarCities(c, cities, k = 5) {
  const { cols, index } = zTable(cities);
  const a = index.get(c);
  if (a == null) return [];
  const out = [];
  cities.forEach((o, b) => {
    if (o === c) return;
    let s = 0, n = 0;
    const gaps = [];
    cols.forEach((col, j) => {
      if (!col || col[a] == null || col[b] == null) return;
      const d = col[a] - col[b];
      s += d * d; n++; gaps.push([Math.abs(d), j, col[a]]);
    });
    if (n < MIN_SHARED) return;
    out.push({ city: o, dist: Math.sqrt(s / n), gaps });
  });
  out.sort((x, y) => x.dist - y.dist);
  // a score that reads as "how alike": 100 for an identical profile, about 50 at a gap of one standard deviation
  return out.slice(0, k).map(({ city, dist, gaps }) => ({
    city, score: Math.round(100 / (1 + dist * dist)),
    // what they share is told by the figures where the city stands out (a standard deviation or more from the
    // middle) and the other city matches it, as "아파트값 높음": two downtowns both having few farms is not news
    alike: gaps.filter(([gap, , z]) => Math.abs(z) >= 1 && gap < 0.75).sort((x, y) => x[0] - y[0]).slice(0, 3)
      .map(([, j, z]) => FEATURES[j][0] + (z > 0 ? " 높음" : " 낮음")),
  }));
}

// the city panel's section; app.js wires its buttons (data-go = fly there, data-cmp = put them all in 비교)
export function similarSection(c, cities, { provShort, canCompare }) {
  const list = similarCities(c, cities);
  if (!list.length) return "";
  const rows = list.map(({ city, score, alike }) => `<li><button type="button" class="sim-go" data-go="${city.id}" title="지도에서 ${city.name} 보기">
      <span class="sim-name">${city.short || shortName(city.name)}<small>${provShort(city)}</small></span><span class="sim-score" title="닮은 정도 (100이면 같은 모습)"><i style="width:calc((100% - 30px) * ${score / 100})"></i><b>${score}</b></span>
      ${alike.length ? `<small class="sim-why">둘 다 ${alike.join(" · ")}</small>` : ""}</button></li>`).join("");
  return `<section class="cp-section" id="sec-similar"><h3>${lucide("users-round")} 닮은 도시 <small>인구·나이·소득·집값·산업 등 ${FEATURES.length}개 지표로 견줌</small></h3>
    <ol class="sim-list">${rows}</ol>
    ${canCompare ? `<button type="button" class="ghost sim-cmp" data-cmp="${[c, ...list.slice(0, 3).map((x) => x.city)].map((x) => x.id).join(",")}">${lucide("columns-3")}${c.short || shortName(c.name)}와 닮은 3곳 나란히 비교</button>` : ""}</section>`;
}
