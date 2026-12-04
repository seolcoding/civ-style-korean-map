// Lens definitions: what each map layer measures, its range and its words. Colours come from palettes.js (a lens only
// names the ramp it uses there), icons from icons.js.
import { fmt, fmtYield, quantile } from "./numbers.js";
import { YIELD_COLORS, URBAN_CLASS, BIVARIATE, CATALOG_PALETTE, LENS_PALETTE, stopsOf, lensStops, accentOf } from "./palettes.js";

export const YIELDS = {
  food: { name: "식량", color: YIELD_COLORS.food, icon: "wheat", unit: "ha", what: "경지면적", source: "farm" },
  production: { name: "생산", color: YIELD_COLORS.production, icon: "hammer", unit: "명", what: "광업·제조·에너지·건설 종사자" },
  gold: { name: "금", color: YIELD_COLORS.gold, icon: "coins", unit: "억원", what: "지역내총생산(GRDP, 당해년가격)" },
  science: { name: "과학", color: YIELD_COLORS.science, icon: "flask-conical", unit: "명", what: "정보통신·전문과학·교육 종사자" },
  culture: { name: "문화", color: YIELD_COLORS.culture, icon: "drama", unit: "명", what: "예술·여가·숙박음식 종사자" },
};

// ---- icons: one Lucide glyph per lens, a fallback per group, and a per-key table for lens_catalog.json entries ----
export const GROUP_ICONS = { 지도: "map", 사람: "users", 산출: "coins", "문화와 신앙": "landmark", 땅: "mountain", 생활: "store", 주택: "house", "시간 여행": "clock", "오가는 길": "route", "지도 표시": "layers", 장면: "clapperboard", 교과서: "graduation-cap" };
export const LENS_ICONS = {
  terrain: "mountain", political: "map", density: "users", median_age: "hourglass", old_share: "accessibility", young_share: "baby", extinction: "trending-down",
  pop_change: "arrow-right-left", food: "wheat", production: "hammer", gold: "coins", science: "flask-conical", culture: "drama", gdp_pc: "banknote", growth: "trending-up",
  heritage: "landmark", faith: "church", university: "school", elev: "mountain-snow", relief: "mountain", wage: "wallet", degree: "graduation-cap", housing: "house",
  forest: "trees", farmland: "sprout", urban: "building", disaster: "siren", wildfire: "flame", jobs_density: "briefcase", day_night: "sun-moon", urbanisation: "building",
  tfr: "baby", single_hh: "user-round", elderly_alone: "accessibility", foreign: "globe", youth_migration: "arrow-right-left", doctors: "stethoscope", employment: "briefcase",
  pir: "scale", vacant: "house", bi_price_tfr: "grid-3x3", temp: "thermometer", precip: "cloud-rain",
  t_density: "users", t_median_age: "hourglass", t_old: "accessibility", t_extinction: "trending-down", t_grdp: "coins", t_gdppc: "banknote", t_production: "hammer", t_science: "flask-conical", t_culture: "drama", t_food: "wheat",
};
export const KEY_ICONS = {
  fiscal_independence: "wallet", renter_share: "door-open", er_km: "siren", peds_km: "baby", elem_change_10y: "school", pm25: "wind",
  chicken_per10k: "drumstick", cafe_per10k: "coffee", convenience_per10k: "store", restaurant_per10k: "utensils", pub_per10k: "beer", hagwon_per10k: "book-open", hospital_per10k: "stethoscope",
  pc_room_per10k: "gamepad-2", karaoke_per10k: "mic-vocal", lodging_per10k: "bed", culture_per10k: "ticket", daycare_per_1000_kids: "blocks", health_per_1000_elderly: "heart-pulse",
  old_house_share: "house", apt_share: "building", row_house_share: "building", detached_share: "house", small_house_share: "house",
  avg_household_size: "users-round", three_gen_hh_share: "users-round", sex_ratio: "venus-and-mars", unmarried_30s_share: "user-round", car_hh_share: "car", commute_transit_share: "bus",
  religious_share: "church", buddhist_share: "flower-2", protestant_share: "church", farm_hh_share: "tractor", forestry_hh_share: "tree-pine", fishery_hh_share: "fish",
};
export const lensIcon = (L) => LENS_ICONS[L.id] || (L.catalog && KEY_ICONS[L.catalog.key]) || GROUP_ICONS[L.group] || "layers";

// `provinces` are the 시도 records with their `agg` fields spread onto them (app.js), so a lens can read the same
// field from a city or a province: that is what the 비교 단위 (시도 / 시군구 / 칸) switch relies on.
// the band a value falls in ("초고령 사회", "0.2 미만", "높음"), from a lens's or a view's `bands`
export const bandOf = (L, v) => (v == null || Number.isNaN(v) || !L.bands ? "" : (L.bands.find((b) => v < b.to) || L.bands.at(-1)).label);
export const bands = (...pairs) => pairs.map(([to, label]) => ({ to, label }));
export const UPDOWN = bands([0, "감소"], [Infinity, "증가"]);

export function makeLenses(W, cityAt, cities, provinces, catalog, { hexRgb, nation = {} }) {
  const nProv = provinces.length;
  const has = (k) => cities.some((c) => c[k] != null);
  // per-hex arrays: whether the grid has one at all (tiles/ fetches each on first use; W.has comes from world.js)
  const hasArr = (k) => (W.has ? W.has(k) : !!W[k]);
  const cityLens = (id, group, name, key, min, max, note, fmtv, scale) => (has(key) ? [{ id, group, name, city: key, value: (i) => cityAt(i)?.[key] ?? null, min, max, stops: lensStops(id), note, fmt: fmtv, scale }] : []);
  const pctf = (v) => (v * 100).toFixed(1) + "%";
  const signed = (v, s) => (v > 0 ? "+" : "") + s;
  // Colour range taken from the data, for fields whose spread is not known in advance: 2nd–98th percentile of the
  // cities, or (diverging lenses) a symmetric span around `mid` reaching the 95th percentile of the distance from it.
  const sorted = (k) => cities.map((c) => c[k]).filter((v) => v != null && !Number.isNaN(v)).sort((a, b) => a - b);
  const span = (k, mid, log) => {
    const a = sorted(k);
    if (!a.length) return [0, 1];
    if (mid != null) { const d = quantile(a.map((v) => Math.abs(v - mid)).sort((x, y) => x - y), 0.95) || 1; return [mid - d, mid + d]; }
    let lo = quantile(a, 0.02), hi = quantile(a, 0.98);
    if (log && lo <= 0) lo = a.find((v) => v > 0) ?? 1;
    if (!(hi > lo)) hi = lo > 0 ? lo * 1.5 : lo + 1;
    return [lo, hi];
  };
  const autoLens = (id, group, name, key, note, fmtv, scale, mid) => (has(key) ? cityLens(id, group, name, key, ...span(key, mid, scale === "log"), note, fmtv, scale) : []);
  // city fields that already have a hand-made lens: a catalog entry for one of these is skipped
  const BUILTIN_KEYS = new Set(["grdp_per_capita_manwon", "growth", "pop_change_10y", "wage_avg_manwon", "degree_share", "apt_price_per_m2_manwon", "land_forest", "land_farm", "land_urban",
    "disaster_damage_eokwon", "wildfire_10y", "tfr", "single_hh_share", "elderly_alone_share", "foreign_share", "youth_net_migration_rate", "doctors_per_1000", "employment_rate", "pir_years", "vacant_share"]);
  // 집값 × 출산율: each city falls in one of 3 × 3 classes by the terciles of both fields
  const bivariate = (id, group, name, ka, kb, la, lb, note) => {
    const colors = BIVARIATE, rgbs = colors.map((r) => r.map(hexRgb));
    // classes for any set of units (the 230 cities, or the 16 provinces in 시도 mode)
    const make = (recs) => {
      const both = recs.filter((c) => c[ka] != null && c[kb] != null);
      if (both.length < 9) return null;
      const cut = (k) => { const a = both.map((c) => c[k]).sort((x, y) => x - y); return [a[Math.floor(a.length / 3)], a[Math.floor((2 * a.length) / 3)]]; };
      const ta = cut(ka), tb = cut(kb);
      const cls = (v, t) => (v < t[0] ? 0 : v < t[1] ? 1 : 2);
      const code = (c) => (c && c[ka] != null && c[kb] != null ? cls(c[ka], ta) * 3 + cls(c[kb], tb) : null);
      const counts = new Array(9).fill(0);
      for (const c of both) counts[code(c)]++;
      return { bivar: { colors, counts, labels: [la, lb], cuts: [ta, tb], keys: [ka, kb] }, code, color: (c) => { const k = code(c); return k == null ? null : rgbs[Math.floor(k / 3)][k % 3]; } };
    };
    const m = make(cities);
    if (!m) return [];
    const lv = ["낮음", "중간", "높음"];
    return [{ id, group, name, accent: colors[2][0], note, bivar: m.bivar, cityCode: m.code, unitsView: make,
      value: (i) => m.code(cityAt(i)), color: (i) => m.color(cityAt(i)),
      fmt: (k) => `${la} ${lv[Math.floor(k / 3)]} · ${lb} ${lv[k % 3]}` }];
  };
  const km2 = W.hex_km2;
  const yl = (k) => ({
    id: k, group: "산출", name: YIELDS[k].name, scale: "log",
    value: (i) => W.yields[k][i] || null, min: (k === "food" ? 10 : k === "gold" ? 50 : 20) * (km2 / 16.2), max: (k === "food" ? 3000 : k === "gold" ? 300000 : 60000) * (km2 / 16.2),
    stops: lensStops(k),
    note: `칸마다 ${YIELDS[k].what}. 시군구 값을 ${k === "food" ? "평지 면적" : "인구"} 비율로 나눴다.${k === "gold" ? " 생산은 일터 기준이라 도심·공단은 실제보다 낮게, 주거지는 높게 보인다." : ""}`,
    fmt: (v) => fmtYield(k, v),
  });
  const gs = span("growth", 0);
  const list = [
    { id: "terrain", group: "지도", name: "지형", accent: "#8fb96a", note: `고도와 기복(DEM)으로 나눈 평원·초원·구릉·산. 짙은 회색은 ${W.urban_class ? "도시 중심(UN 도시화 분류)" : "인구밀도 1,500명/km² 이상인 시가지"}.` },
    { id: "political", group: "지도", name: "행정구역", accent: "#f2ead8", note: `${nProv}개 시도(광주·전남은 전남광주통합특별시)와 시·군·자치구 ${cities.length}곳. 색은 시도를 가를 뿐 값이 아니다. 굵은 선은 시도, 가는 선은 도시 경계.` },
    { id: "density", group: "사람", name: "인구밀도", scale: "log", value: (i) => W.pop[i] / km2 || null, min: 5, max: 30000,
      stops: lensStops("density"), note: "행정동 주민등록인구를 SGIS 2024 1km 격자 인구 분포에 맞춰 칸에 나눴다 (명/km²).", fmt: (v) => fmt(v) + "명/km²" },
    { id: "median_age", group: "사람", name: "중위연령", value: (i) => W.median_age[i], min: 30, max: 70,
      stops: lensStops("median_age"), note: "행정동 5세 연령별 인구로 계산한 중위연령.", fmt: (v) => v.toFixed(1) + "세" },
    // (per-hex shares are stored in whole percents, so they are printed without a decimal; units keep one)
    { id: "old_share", group: "사람", name: "고령인구", value: (i) => W.old_share[i], min: 0.05, max: 0.7,
      stops: lensStops("old_share"), note: "65세 이상 인구 비율.", fmt: (v) => (v * 100).toFixed(0) + "%" },
    { id: "young_share", group: "사람", name: "어린이", value: (i) => W.young_share[i], min: 0.03, max: 0.2,
      stops: lensStops("young_share"), note: "0~14세 인구 비율.", fmt: (v) => (v * 100).toFixed(0) + "%" },
    ...["food", "production", "gold", "science", "culture"].map(yl),
    { id: "gdp_pc", group: "산출", name: "1인당 GRDP", scale: "log", city: "grdp_per_capita_manwon", value: (i) => cityAt(i)?.grdp_per_capita_manwon, min: 2000, max: 15000,
      stops: lensStops("gdp_pc"), note: "시·군 단위 GRDP를 주민등록인구로 나눈 값(만원). 공단·발전소가 있는 곳이 높다.", fmt: (v) => fmt(v) + "만원" },
    { id: "growth", group: "산출", name: "성장률", city: "growth", value: (i) => cityAt(i)?.growth, min: gs[0], max: gs[1],
      stops: lensStops("growth"), note: "시·군 실질 GRDP 연평균 성장률 (2020년 기준년가격, 가장 이른 연도부터). 0을 가운데 두고 줄면 붉게, 늘면 푸르게 밝아진다.", fmt: (v) => (v > 0 ? "+" : "") + (v * 100).toFixed(1) + "%" },
    { id: "heritage", group: "문화와 신앙", name: "국가유산", scale: "log", value: (i) => W.heritage[i] || null, min: 1, max: 40,
      stops: lensStops("heritage"), note: "칸 안의 국가지정 국가유산(국보·보물·사적·명승·천연기념물·민속) 수. 좌표가 있는 것만.", fmt: (v) => fmt(v) + "건" },
    { id: "faith", group: "문화와 신앙", name: "교회와 절", value: (i) => { const c = W.christian[i], b = W.buddhist[i]; return c + b ? c / (c + b) : null; }, min: 0, max: 1,
      stops: lensStops("faith"), note: "OSM에 등록된 종교시설 중 교회의 비율. 반반이면 어둡고, 절이 많을수록 초록으로, 교회가 많을수록 분홍으로 밝아진다. OSM 등록 정도가 지역마다 달라 경향만 본다.", fmt: (v) => "교회 " + Math.round(v * 100) + "%" },
    { id: "university", group: "문화와 신앙", name: "대학", value: (i) => W.university[i] || null, min: 0, max: 6,
      stops: lensStops("university"), note: "OSM의 대학 캠퍼스 수 (대학원대학·병원 제외).", fmt: (v) => fmt(v) + "곳" },
    { id: "elev", group: "땅", name: "고도", value: (i) => (W.terrain[i] >= 2 ? W.elev[i] : null), min: 0, max: 1300,
      stops: lensStops("elev"), note: "칸 안 37개 지점의 평균 고도 (Terrarium/SRTM).", fmt: (v) => fmt(v) + " m" },
    // 0.5 is the usual "at risk" line, so it sits at the dark centre of the scale (log, ×5 either way)
    { id: "extinction", group: "사람", name: "인구 재생산 지표", sub: "지방소멸위험지수", limits: "extinction", value: (i) => W.extinction_risk[i], min: 0.1, max: 2.5, scale: "log",
      stops: lensStops("extinction"), note: "20~39세 여성 수 ÷ 65세 이상 인구 (행정동 주민등록인구, 한국고용정보원의 지방소멸위험지수 산식). 0.5를 가운데 두고 그보다 낮을수록 붉게, 높을수록 푸르게 밝아진다.", fmt: (v) => v.toFixed(2) },
    { id: "pop_change", group: "사람", name: "10년 인구 증감", city: "pop_change_10y", value: (i) => cityAt(i)?.pop_change_10y, min: -0.25, max: 0.25,
      stops: lensStops("pop_change"), note: "시·군 주민등록인구의 10년 변화율. 줄면 붉게, 늘면 푸르게 밝아진다.", fmt: (v) => (v > 0 ? "+" : "") + (v * 100).toFixed(1) + "%" },
    ...cityLens("wage", "산출", "평균 급여", "wage_avg_manwon", 3000, 6000, "근로소득 연말정산 주소지 기준 1인당 총급여(만원, 국세청).", (v) => fmt(v) + "만원"),
    ...cityLens("degree", "사람", "대졸 이상", "degree_share", 0.15, 0.6, "인구총조사 교육정도: 대학(4년제) 이상 비율.", pctf),
    ...cityLens("housing", "산출", "아파트값", "apt_price_per_m2_manwon", 150, 2000, "아파트 매매 실거래 전용면적 ㎡당 중위가격(만원, 국토교통부).", (v) => fmt(v) + "만원/㎡", "log"),
    ...cityLens("forest", "땅", "산림", "land_forest", 0.1, 0.9, "지목상 임야 비율 (국토교통부 지적통계).", pctf),
    ...cityLens("farmland", "땅", "농지", "land_farm", 0.0, 0.5, "지목상 전·답·과수원 비율.", pctf),
    ...cityLens("urban", "땅", "시가지", "land_urban", 0.01, 0.6, "지목상 대지·공장용지·도로 등 개발된 땅의 비율.", pctf, "log"),
    ...cityLens("disaster", "땅", "재해 피해", "disaster_damage_eokwon", 1, 3000, "2020~2024년 우심 자연재해 피해액 합계(억원, 행정안전부 재난연감). 기록이 없는 곳은 0.", (v) => fmt(v) + "억원", "log"),
    ...cityLens("wildfire", "땅", "산불", "wildfire_10y", 1, 300, "최근 10년 산불 발생 건수(산림청).", (v) => fmt(v) + "건", "log"),
    ...(hasArr("jobs") ? [
      { id: "jobs_density", group: "산출", name: "일자리 밀도", scale: "log", value: (i) => W.jobs[i] / km2 || null, min: 2, max: 20000,
        stops: lensStops("jobs_density"), note: "칸 안 사업체 종사자 수 ÷ 면적 (명/km², 통계청 SGIS 전국사업체조사). 사는 곳이 아니라 일하는 곳 기준이다.", fmt: (v) => fmt(v) + "명/km²" },
      { id: "day_night", group: "산출", name: "낮과 밤", scale: "log", min: 1 / 32, max: 32,
        // jobs ÷ residents; cells with jobs but nobody living there sit at the top of the scale
        value: (i) => { const j = W.jobs[i], p = W.pop[i]; return j + p < 10 ? null : p < 1 ? 99 : Math.max(j / p, 0.01); },
        stops: lensStops("day_night"), note: "칸 안 일자리 ÷ 주민 수. 1이면 어둡고, 1보다 클수록 낮에 사람이 모이는 일터(주황), 작을수록 밤에 돌아오는 주거지(파랑)로 밝아진다. 주민과 일자리를 더해 10명이 안 되는 칸은 뺐다.",
        fmt: (v) => (v >= 99 ? "일터뿐" : v.toFixed(2)) },
    ] : []),
    ...(W.urban_class ? (() => { // UN degree of urbanisation: an ordered three-class lens
      const cats = [{ v: 2, name: "도시 중심", color: URBAN_CLASS[2] }, { v: 1, name: "준도시", color: URBAN_CLASS[1] }, { v: 0, name: "농촌", color: URBAN_CLASS[0] }];
      const rgbs = Object.fromEntries(cats.map((c) => [c.v, hexRgb(c.color)]));
      // tiles and people per class, counted when the legend first asks (W.pop arrives after the core grid)
      let popAll = 0, counted = false;
      const count = () => {
        if (counted || !W.pop) return counted;
        for (const c of cats) { c.cells = 0; c.pop = 0; }
        for (let i = 0; i < W.owner.length; i++) if (W.owner[i] >= 0) { const c = cats.find((x) => x.v === W.urban_class[i]); if (c) { c.cells++; c.pop += W.pop[i]; popAll += W.pop[i]; } }
        return (counted = true);
      };
      for (const c of cats) Object.defineProperty(c, "detail", { enumerable: true, get: () => (count() ? `${fmt(c.cells)}칸 · 인구의 ${((100 * c.pop) / (popAll || 1)).toFixed(0)}%` : "") });
      return [{ id: "urbanisation", group: "땅", name: "도시화", accent: URBAN_CLASS[1], cats,
        note: "UN 도시화 분류(DEGURBA)를 1 km 격자 인구에 적용했다. 1,500명 이상인 칸이 이어져 합이 5만 명을 넘으면 도시 중심, 300명 이상인 칸이 이어져 합이 5천 명을 넘으면 준도시, 나머지는 농촌. 밝을수록 도시다.",
        value: (i) => W.urban_class[i], color: (i) => rgbs[W.urban_class[i]] || null, fmt: (v) => cats.find((c) => c.v === v)?.name || "–" }];
    })() : []),
    // ---- lenses from data/lens_catalog.json: one city-level lens per entry whose field exists ----
    ...catalog.flatMap((e) => {
      if (!e || !e.key || !has(e.key) || BUILTIN_KEYS.has(e.key)) return [];
      const log = e.scale === "log";
      const unit = e.unit && e.unit !== "%" ? (/^[%‰℃]/.test(e.unit) ? e.unit : " " + e.unit) : "";
      const pct100 = e.kind === "share" && sorted(e.key).at(-1) > 1.5; // share already given in percent
      const plain = (v) => fmt(v, Math.abs(v) < 100 ? (Math.abs(v) < 10 ? 2 : 1) : 0) + unit;
      // "change": a signed figure around `center` (초등학생 10년 증감 −53% … +119%)
      const f = e.kind === "share" ? (v) => (pct100 ? v : v * 100).toFixed(1) + "%" : e.kind === "change" ? (v) => signed(v, v.toFixed(1) + (e.unit === "%" ? "%" : unit)) : plain;
      const mid = typeof e.center === "number" ? e.center : undefined;
      const L = autoLens("x_" + e.key, e.group || "생활", e.name || e.key, e.key, e.note || `${e.name || e.key}${e.unit ? ` (${e.unit})` : ""}.`, f, log ? "log" : undefined, mid);
      const num = e.kind === "share" ? f : (v) => fmt(v, Math.abs(v) < 100 ? (Math.abs(v) < 10 ? 2 : 1) : 0); // ticks and tables: no unit
      for (const l of L) { l.sources = e.source_id ? [].concat(e.source_id) : []; l.catalog = e; l.tick = num; l.stops = stopsOf(mid != null ? "lossGain" : CATALOG_PALETTE[e.higher_is] || CATALOG_PALETTE.neutral); }
      return L;
    }),
    // ---- lenses that appear once build.py has merged the fields (scripts/extra2.py) ----
    ...autoLens("tfr", "사람", "합계출산율", "tfr", "여성 한 명이 평생 낳을 것으로 기대되는 아이 수(통계청 인구동향조사). 1.0을 가운데 두고 그보다 낮을수록 붉게, 높을수록 푸르게 밝아진다.", (v) => v.toFixed(2) + "명", null, 1.0),
    ...autoLens("single_hh", "사람", "1인가구", "single_hh_share", "일반가구 가운데 혼자 사는 가구의 비율(인구주택총조사).", pctf),
    ...autoLens("elderly_alone", "사람", "독거노인", "elderly_alone_share", "일반가구 가운데 65세 이상이 혼자 사는 가구의 비율(인구주택총조사).", pctf),
    ...autoLens("foreign", "사람", "외국인 주민", "foreign_share", "총인구 가운데 외국인 주민(외국 국적자·귀화자·그 자녀)의 비율(행정안전부).", pctf, "log"),
    ...autoLens("youth_migration", "사람", "청년 순이동", "youth_net_migration_rate", "20~34세 순이동(전입−전출) ÷ 20~34세 주민등록인구, 천 명당(‰). 청년이 떠날수록 붉게, 모일수록 푸르게 밝아진다.", (v) => signed(v, v.toFixed(1)) + "‰", null, 0),
    ...autoLens("doctors", "사람", "의사 수", "doctors_per_1000", "주민등록인구 천 명당 의사 수(건강보험심사평가원). 대학병원이 있는 곳이 두드러진다.", (v) => v.toFixed(2) + "명", "log"),
    ...autoLens("employment", "산출", "고용률", "employment_rate", "15세 이상 인구 가운데 취업자의 비율(통계청 지역별고용조사).", (v) => v.toFixed(1) + "%"),
    ...autoLens("pir", "산출", "집값÷연봉", "pir_years", "전용 84㎡ 아파트 중위가격 ÷ 1인당 평균 총급여. 한 푼도 쓰지 않고 모을 때 걸리는 햇수.", (v) => v.toFixed(1) + "년", "log"),
    ...autoLens("vacant", "땅", "빈집", "vacant_share", "전체 주택 가운데 사람이 살지 않는 주택의 비율(인구주택총조사).", pctf),
    ...(has("apt_price_per_m2_manwon") && has("tfr") ? bivariate("bi_price_tfr", "사람", "집값 × 출산율", "apt_price_per_m2_manwon", "tfr", "집값", "출산율",
      "아파트 ㎡당 중위가격과 합계출산율을 각각 세 무리(3분위)로 나눠 겹쳤다. 주황은 집값만 높은 곳, 파랑은 출산율만 높은 곳, 밝은 색은 둘 다 높은 곳, 어두운 회색은 둘 다 낮은 곳.") : []),
    ...(hasArr("temp") ? [{ id: "temp", group: "땅", name: "연평균 기온", value: (i) => W.temp[i], min: 6, max: 17, stops: lensStops("temp"), note: W.climate_note || "관측소 연평균 기온을 칸으로 보간.", fmt: (v) => v.toFixed(1) + "℃" },
      { id: "precip", group: "땅", name: "연강수량", value: (i) => W.precip[i], min: 900, max: 1900, stops: lensStops("precip"), note: W.climate_note || "관측소 연강수량을 칸으로 보간.", fmt: (v) => fmt(v) + " mm" }] : []),
    { id: "relief", group: "땅", name: "기복", value: (i) => (W.terrain[i] >= 2 ? W.relief[i] : null), min: 0, max: 250,
      stops: lensStops("relief"), note: "칸 안 고도의 표준편차. 클수록 험한 땅.", fmt: (v) => fmt(v) + " m" },
  ];
  // the per-hex arrays a lens reads (its value, colour and unit figures): fetched before it is drawn (app.js ensure)
  const NEEDS = { terrain: ["elev", "pop", "park"], density: ["pop"], median_age: ["median_age"], old_share: ["old_share"], young_share: ["young_share"],
    extinction: ["extinction_risk"], heritage: ["heritage"], faith: ["christian", "buddhist"], university: ["university"], elev: ["elev"], relief: ["relief"],
    temp: ["temp"], precip: ["precip"], jobs_density: ["jobs"], day_night: ["jobs", "pop"], urbanisation: ["pop"],
    ...Object.fromEntries(["food", "production", "gold", "science", "culture"].map((k) => [k, ["yields." + k]])) };
  for (const l of list) l.needs = NEEDS[l.id] || [];
  // an empty cell of these lenses is a true zero (nobody lives there, nothing stands there), not missing data
  for (const l of list) if (["density", "food", "production", "gold", "science", "culture", "heritage", "university", "jobs_density"].includes(l.id)) l.zero = true;
  // ---- 비교 단위: what a per-hex lens is worth for a whole 시군구 or 시도, and how that was made ----
  // City-level lenses read the same field from the unit record. Per-hex lenses get an equivalent here; a lens
  // without one (도시화) stays per-hex at every zoom.
  const cIdx = Object.fromEntries(cities.map((c) => c.id).sort().map((id, k) => [id, k]));
  const pIdx = Object.fromEntries(provinces.map((p) => p.id).sort().map((id, k) => [id, k]));
  const stats = {};
  // sum and count of a per-hex array by city and by province, one pass, on first use (read off W when asked, so an array
  // fetched later is picked up; nothing is counted while it is still on its way)
  const cellStat = (name) => { const arr = W[name]; return arr ? (stats[name] ||= (() => {
    const mk = (n) => ({ sum: new Float64Array(n), n: new Uint32Array(n) }), c = mk(cities.length), p = mk(provinces.length);
    for (let i = 0; i < W.owner.length; i++) {
      const o = W.owner[i], v = arr[i];
      if (o < 0 || v == null || Number.isNaN(v)) continue;
      c.sum[o] += v; c.n[o]++;
      const q = W.province[i]; if (q >= 0) { p.sum[q] += v; p.n[q]++; }
    }
    return { c, p };
  })()) : null; };
  const slot = (name, r) => { const s = cellStat(name); return !s ? [null, null] : r.isProv ? [s.p, pIdx[r.id]] : [s.c, cIdx[r.id]]; };
  const cSum = (name) => (r) => { const [s, j] = slot(name, r); return j == null ? null : s.sum[j]; };
  const cMean = (name) => (r) => { const [s, j] = slot(name, r); return j != null && s.n[j] ? s.sum[j] / s.n[j] : null; };
  const perKm2 = (get) => (r) => { const v = get(r); return v != null && r.area_km2 ? v / r.area_km2 : null; };
  const f1 = (v) => fmt(v, Math.abs(v) < 10 ? 1 : 0);
  const churches = cSum("christian"), temples = cSum("buddhist");
  const AGG = {
    density: { val: (r) => r.density ?? null, how: "인구 ÷ 면적" },
    median_age: { val: (r) => r.median_age ?? null, how: "5세 연령별 인구를 합쳐 다시 구한 중위연령" },
    old_share: { val: (r) => r.old_share ?? null, how: "65세 이상 인구 ÷ 전체 인구", fmt: pctf },
    young_share: { val: (r) => r.young_share ?? null, how: "0~14세 인구 ÷ 전체 인구", fmt: pctf },
    extinction: { val: (r) => r.extinction_risk ?? null, how: "20~39세 여성 ÷ 65세 이상 인구" },
    ...Object.fromEntries(["food", "production", "gold", "science", "culture"].map((k) => [k, { val: perKm2((r) => r.yields?.[k]),
      how: `${YIELDS[k].what.split("(")[0]} 합계 ÷ 면적 (km²당)`,
      fmt: k === "food" ? (v) => fmt(v, 1) + " ha/km²" : k === "gold" ? (v) => f1(v) + "억원/km²" : (v) => f1(v) + "명/km²",
      tick: k === "food" ? (v) => fmt(v, 1) : k === "gold" ? (v) => f1(v) + "억" : f1 }])),
    heritage: { val: (r) => r.heritage_total ?? null, how: "국가지정 국가유산 수 합계" },
    faith: { val: (r) => { const c = churches(r), b = temples(r); return c + b ? c / (c + b) : null; }, how: "칸의 시설 수를 합쳐 교회 ÷ (교회 + 절)" },
    university: { val: cSum("university"), how: "대학 캠퍼스 수 합계" },
    elev: { val: cMean("elev"), how: "칸 평균 고도의 면적 평균" },
    relief: { val: cMean("relief"), how: "칸 기복의 면적 평균" },
    temp: { val: hasArr("temp") ? cMean("temp") : null, how: "칸 기온의 면적 평균" },
    precip: { val: hasArr("precip") ? cMean("precip") : null, how: "칸 강수량의 면적 평균" },
    jobs_density: { val: perKm2((r) => r.workers_here), how: "일터 종사자 ÷ 면적" },
    day_night: { val: (r) => (r.workers_here != null && r.population ? Math.max(r.workers_here / r.population, 0.01) : null), how: "일터 종사자 ÷ 주민 수" },
  };
  // diverging lenses: the value that sits at the dark centre of the ramp at every unit
  const MID = { growth: 0, pop_change: 0, tfr: 1, youth_migration: 0, extinction: 0.5, day_night: 1, faith: 0.5 };
  for (const l of list) {
    if (MID[l.id] != null) l.mid = MID[l.id];
    if (l.city) { const k = l.city; l.unitVal = (r) => r[k] ?? null; }
    else if (AGG[l.id]?.val) { const a = AGG[l.id]; l.unitVal = a.val; l.unitHow = a.how; if (a.fmt) { l.unitFmt = a.fmt; l.unitTick = a.tick; } }
  }
  // ---- what a legend must say: the formula in plain words, which way the colours run, named bands on the ramp
  // (official thresholds where they exist) and the national value to mark on it ----
  const tot = (f) => cities.reduce((a, c) => a + (f(c) || 0), 0);
  const natPop = tot((c) => c.population), natArea = tot((c) => c.area_km2), natWork = tot((c) => c.workers_here);
  const ages = cities.reduce((a, c) => { c.age_hist?.forEach((v, k) => { a[k] = (a[k] || 0) + v; }); return a; }, []), ageAll = ages.reduce((a, b) => a + b, 0) || 1;
  const nat = (v) => (v != null && Number.isFinite(v) ? { v, label: "전국" } : null);
  const yieldMeta = Object.fromEntries(Object.entries(YIELDS).map(([k, Y]) => [k, { formula: `${Y.what.split("(")[0].trim()}${k === "gold" ? " (지역내총생산, 억원)" : k === "food" ? " (ha)" : " 수"}`, dir: "밝을수록 많다", higherIs: "neutral" }]));
  const META = {
    terrain: { formula: "고도와 기복으로 나눈 평원·초원·구릉·산" }, political: { formula: "시도와 시·군·자치구의 경계" },
    density: { formula: "주민등록인구 ÷ 면적 (명/km²)", dir: "밝을수록 사람이 빽빽하게 산다", higherIs: "neutral", ref: nat(natPop / natArea),
      bands: bands([100, "농촌"], [1000, "읍·소도시"], [5000, "도시"], [Infinity, "고밀 도시"]) },
    median_age: { formula: "주민을 나이순으로 세웠을 때 한가운데 사람의 나이", dir: "밝을수록 나이가 많다", higherIs: "neutral", ref: nat(nation.median_age),
      bands: bands([40, "40세 미만"], [50, "40대"], [60, "50대"], [Infinity, "60세 이상"]) },
    old_share: { formula: "65세 이상 인구 ÷ 전체 인구", dir: "밝을수록 고령 인구 비율이 높다", higherIs: "neutral", ref: nat(ages.slice(13).reduce((a, b) => a + b, 0) / ageAll),
      bands: bands([0.07, "7% 미만"], [0.14, "고령화 사회"], [0.2, "고령 사회"], [Infinity, "초고령 사회"]) },
    young_share: { formula: "0~14세 인구 ÷ 전체 인구", dir: "밝을수록 어린이 비율이 높다", higherIs: "neutral", ref: nat(ages.slice(0, 3).reduce((a, b) => a + b, 0) / ageAll) },
    ...yieldMeta,
    gdp_pc: { formula: "지역내총생산(GRDP) ÷ 주민등록인구", dir: "밝을수록 1인당 생산이 많다 (일터 기준)", higherIs: "good", ref: nat((tot((c) => c.grdp_eok) * 1e4) / natPop) },
    growth: { formula: "실질 GRDP가 한 해 평균 몇 % 늘었나", dir: "붉을수록 줄었고 푸를수록 늘었다", higherIs: "good", bands: UPDOWN },
    heritage: { formula: "국가지정 국가유산 수", dir: "밝을수록 많다", higherIs: "neutral" },
    faith: { formula: "교회 ÷ (교회 + 절), 지도에 등록된 시설 수", dir: "분홍일수록 교회가, 초록일수록 절이 많다", higherIs: "neutral", bands: bands([0.4, "절이 더 많음"], [0.6, "비슷함"], [Infinity, "교회가 더 많음"]) },
    university: { formula: "대학 캠퍼스 수", dir: "밝을수록 많다", higherIs: "neutral" },
    elev: { formula: "평균 고도 (해발 m)", dir: "밝을수록 높은 땅", higherIs: "neutral", bands: bands([100, "저지대"], [300, "구릉"], [700, "산지"], [Infinity, "고산지"]) },
    relief: { formula: "칸 안에서 고도가 들쭉날쭉한 정도 (표준편차, m)", dir: "밝을수록 험한 땅", higherIs: "neutral" },
    extinction: { formula: "20~39세 여성 수 ÷ 65세 이상 인구", dir: "붉을수록 지수가 낮고 푸를수록 높다 (0.5가 가운데)", higherIs: "good",
      bands: bands([0.2, "0.2 미만"], [0.5, "0.2~0.5"], [1, "0.5~1.0"], [1.5, "1.0~1.5"], [Infinity, "1.5 이상"]) },
    pop_change: { formula: "지금 인구 ÷ 10년 전 인구 − 1", dir: "붉을수록 줄었고 푸를수록 늘었다", higherIs: "good", bands: UPDOWN },
    wage: { formula: "근로소득자 한 사람의 한 해 총급여 (사는 곳 기준)", dir: "밝을수록 급여가 높다", higherIs: "good" },
    degree: { formula: "4년제 대학 졸업 이상 ÷ 성인 인구", dir: "밝을수록 대졸 비율이 높다", higherIs: "neutral" },
    housing: { formula: "아파트 실거래가 ÷ 전용면적 (㎡당 중위값)", dir: "밝을수록 비싸다", higherIs: "neutral" },
    forest: { formula: "임야 면적 ÷ 전체 면적", dir: "밝을수록 숲이 많다", higherIs: "neutral" },
    farmland: { formula: "논·밭·과수원 면적 ÷ 전체 면적", dir: "밝을수록 농지가 많다", higherIs: "neutral" },
    urban: { formula: "대지·공장·도로 등 개발된 땅 ÷ 전체 면적", dir: "밝을수록 개발된 땅이 많다", higherIs: "neutral" },
    disaster: { formula: "2020~2024년 자연재해 피해액 합계", dir: "밝을수록 피해가 컸다", higherIs: "bad" },
    wildfire: { formula: "최근 10년 산불 발생 건수", dir: "밝을수록 잦았다", higherIs: "bad" },
    jobs_density: { formula: "사업체 종사자 수 ÷ 면적 (일하는 곳 기준)", dir: "밝을수록 일자리가 몰려 있다", higherIs: "neutral", ref: nat(natWork / natArea) },
    day_night: { formula: "일자리 수 ÷ 주민 수", dir: "1이면 주민과 일자리가 같다. 주황일수록 일터, 파랑일수록 주거지", higherIs: "neutral", bands: bands([0.67, "주거지"], [1.5, "비슷함"], [Infinity, "일터"]) },
    urbanisation: { formula: "UN 도시화 분류 3단계 (1 km 격자 인구로 판정)", dir: "밝을수록 도시", higherIs: "neutral" },
    tfr: { formula: "여성 한 명이 평생 낳을 것으로 기대되는 아이 수", dir: "붉을수록 1명에 못 미치고 푸를수록 넘는다", higherIs: "good",
      bands: bands([1, "1명 미만"], [1.3, "초저출산 (1.3 미만)"], [2.1, "대체수준 미만"], [Infinity, "대체수준 (2.1) 이상"]) },
    single_hh: { formula: "혼자 사는 가구 ÷ 일반가구", dir: "밝을수록 1인가구가 많다", higherIs: "neutral" },
    elderly_alone: { formula: "65세 이상이 혼자 사는 가구 ÷ 일반가구", dir: "밝을수록 비율이 높다", higherIs: "neutral" },
    foreign: { formula: "외국인 주민 ÷ 총인구", dir: "밝을수록 외국인 주민이 많다", higherIs: "neutral" },
    youth_migration: { formula: "20~34세 (전입 − 전출) ÷ 20~34세 인구, 천 명당", dir: "붉을수록 나간 청년이, 푸를수록 들어온 청년이 많다", higherIs: "good", bands: bands([0, "순유출"], [Infinity, "순유입"]) },
    doctors: { formula: "의사 수 ÷ 주민 천 명", dir: "밝을수록 의사가 많다", higherIs: "good" },
    employment: { formula: "취업자 ÷ 15세 이상 인구", dir: "밝을수록 고용률이 높다", higherIs: "good" },
    pir: { formula: "전용 84㎡ 아파트 중위가격 ÷ 평균 연봉", dir: "밝을수록 집 사는 데 오래 걸린다", higherIs: "bad",
      bands: bands([5, "연봉 5년치 미만"], [10, "5~10년치"], [20, "10~20년치"], [Infinity, "20년치 이상"]) },
    vacant: { formula: "사람이 살지 않는 주택 ÷ 전체 주택", dir: "밝을수록 빈집 비율이 높다", higherIs: "neutral" },
    bi_price_tfr: { formula: "아파트값과 출산율을 각각 세 무리로 나눠 겹쳤다", dir: "주황은 집값만, 파랑은 출산율만 높은 곳" },
    temp: { formula: "한 해 평균 기온 (℃)", dir: "밝을수록 따뜻하다", higherIs: "neutral" },
    precip: { formula: "한 해 강수량 (mm)", dir: "밝을수록 비가 많이 온다", higherIs: "neutral" },
  };
  for (const l of list) {
    const m = META[l.id] || (l.catalog ? { formula: String(l.catalog.note || l.name).split(/, |\. |\.$/)[0], higherIs: l.catalog.higher_is || "neutral",
      dir: `밝을수록 ${l.catalog.kind === "share" ? "비율이 높다" : "많다"}` } : null);
    if (m) Object.assign(l, m);
  }
  // the mark on the ramp: the national value of the field (nation.json `agg`) wherever build.py gives one; a lens
  // without one falls back to the median of what is compared (legend.js)
  const NAT_KEY = { extinction: "extinction_risk" };
  for (const l of list) { const k = l.city || NAT_KEY[l.id], v = k ? nation.agg?.[k] : null; if (!l.ref && l.stops && !l.bivar && v != null && Number.isFinite(v) && !(l.scale === "log" && v <= 0)) l.ref = nat(v); }
  for (const l of list) { if (!l.accent && l.stops) l.accent = accentOf(l.stops); if (!l.catalog && l.stops && !LENS_PALETTE[l.id]) console.warn("lens without a palette entry:", l.id); }
  return list;
}
