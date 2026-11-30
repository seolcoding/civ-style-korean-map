// 장면: curated one-click views for people who share screenshots. A scene is plain hash state (lens, city, province,
// year, change mode, trade route) plus a frame for the camera, an optional set of cities to highlight, a title and a
// one-line caption. Captions are computed from the loaded data, so the numbers in them are the ones on the map.
// Each scene has a stable id for links: #s=gangnam-commute
// A scene may pin the 비교 단위 with `u` ("p" 시도, "c" 시군구, "h" 칸); without it the unit follows the zoom.
import { neutral } from "./words.js";
import { fmt, fmtKo, shortName } from "./numbers.js";
export function makeScenes({ cities, provinces = [], lenses, flowModes, FL, T }) {
  const lens = (id) => lenses.find((l) => l.id === id);
  const short = (c) => shortName(c.name).trim();
  const ranked = (key, list = cities) => list.filter((c) => c[key] != null && !Number.isNaN(c[key])).sort((a, b) => b[key] - a[key]);
  const ids = (list) => list.map((c) => c.id);
  const byId = Object.fromEntries(cities.map((c) => [c.id, c]));
  const seoul = cities.filter((c) => c.province === "11");
  const capital = cities.filter((c) => ["11", "28", "41"].includes(c.province));
  const out = [];
  const add = (ok, make) => { if (ok) { const s = make(); if (s) out.push(s); } };

  // 시도 단위: 16 colours, read at a glance (provinces carry the aggregate of every city field)
  const provRank = (key) => provinces.filter((p) => p[key] != null).sort((a, b) => b[key] - a[key]);
  const pv = (id) => provinces.find((p) => p.id === id);
  add(lens("gdp_pc") && provRank("grdp_per_capita_manwon").length > 9, () => {
    const r = provRank("grdp_per_capita_manwon"), a = r[0], b = r.at(-1), seoulP = pv("11"), cn = pv("44");
    const k = (p) => r.indexOf(p) + 1, won = (p) => `${fmt(p.grdp_per_capita_manwon)}만원`;
    const vs = seoulP && cn ? ` 충남 ${won(cn)}(${k(cn)}위)과 서울 ${won(seoulP)}(${k(seoulP)}위)을 한눈에 견준다.` : "";
    return { id: "sido-gdp", icon: "banknote", title: "시도별 1인당 GRDP", state: { l: "gdp_pc", u: "p" },
      caption: `시도 ${r.length}곳을 한 색씩 칠했다. ${a.short} ${won(a)}이 가장 높고 ${b.short} ${won(b)}이 가장 낮다.${vs}` };
  });
  add(lens("tfr") && provRank("tfr").length > 9, () => {
    const r = provRank("tfr"), a = r[0], b = r.at(-1), over = r.filter((p) => p.tfr >= 1), cb = pv("43"), cn = pv("44"), seoulP = pv("11");
    const chung = cb && cn && seoulP ? ` 충북 ${cb.tfr.toFixed(2)}명·충남 ${cn.tfr.toFixed(2)}명은 서울 ${seoulP.tfr.toFixed(2)}명의 ${((cb.tfr + cn.tfr) / 2 / seoulP.tfr).toFixed(1)}배쯤이다.` : "";
    return { id: "sido-tfr", icon: "baby", title: "시도별 합계출산율", state: { l: "tfr", u: "p" },
      caption: `1명을 넘는 시도는 ${over.length ? over.map((p) => p.short).join("·") + ` ${over.length}곳뿐` : "없다"}. ${a.short} ${a.tfr.toFixed(2)}명이 가장 높고 ${b.short} ${b.tfr.toFixed(2)}명이 가장 낮다.${chung}` };
  });

  add(lens("housing") && seoul.length, () => {
    const r = ranked("apt_price_per_m2_manwon", seoul);
    if (r.length < 2) return null;
    const a = r[0], b = r.at(-1);
    return { id: "seoul-apt", icon: "house", title: `서울 ${seoul.length}개 구 아파트값`, state: { l: "housing", u: "c" }, frame: ids(seoul),
      caption: `㎡당 중위 실거래가는 ${short(a).replace("서울 ", "")} ${fmt(a.apt_price_per_m2_manwon)}만원에서 ${short(b).replace("서울 ", "")} ${fmt(b.apt_price_per_m2_manwon)}만원까지, ${(a.apt_price_per_m2_manwon / b.apt_price_per_m2_manwon).toFixed(1)}배 차이.` };
  });

  add(lens("extinction"), () => {
    const r = ranked("extinction_risk"), risk = r.filter((c) => c.extinction_risk < 0.5), high = r.filter((c) => c.extinction_risk < 0.2), low = r.at(-1);
    return { id: "extinction-risk", icon: "trending-down", title: "인구 재생산 지표 지도", state: { l: "extinction", u: "c" },
      caption: `20~39세 여성 ÷ 65세 이상(한국고용정보원 산식). 도시 ${r.length}곳 가운데 지수 0.5 미만이 ${risk.length}곳, 그중 0.2 미만이 ${high.length}곳. 가장 낮은 곳은 ${short(low)} ${low.extinction_risk.toFixed(2)}.` };
  });

  add(lens("production"), () => {
    const chip = cities.filter((c) => c.title?.name === "반도체·전자 도시").sort((a, b) => b.population - a.population);
    if (!chip.length) return null;
    return { id: "chip-cities", icon: "factory", title: "반도체·전자 도시들", state: { l: "production", u: "h" }, highlight: ids(chip), frame: ids(chip),
      caption: `반도체·전자 제조 종사자가 일자리의 5% 이상이고 전국 비중의 두 배를 넘는 ${chip.length}곳: ${chip.map(short).join(", ")}. 나머지는 흐리게 했다.` };
  });

  add(flowModes.commute && byId["11680"], () => {
    const into = FL.commute.flows.filter((f) => f[1] === "11680").sort((a, b) => b[2] - a[2]);
    if (into.length < 3) return null;
    return { id: "gangnam-commute", icon: "briefcase", title: "강남으로 출근하는 길", state: { l: "density", c: "11680", f: "commute", u: "h" }, frame: ["11680", ...into.slice(0, 14).map((f) => f[0])],
      caption: `매일 강남구로 통근·통학하는 사람은 ${into.slice(0, 3).map((f) => `${short(byId[f[0]])} ${fmtKo(f[2])}명`).join(", ")} 순으로 많다 (${FL.commute.year} 인구총조사).` };
  });

  add(lens("day_night") && seoul.length, () => {
    const r = seoul.filter((c) => c.workers_here != null && c.population).map((c) => [c, c.workers_here / c.population]).sort((a, b) => b[1] - a[1]);
    if (r.length < 2) return null;
    return { id: "seoul-day-night", icon: "sun-moon", title: "낮의 서울, 밤의 서울", state: { l: "day_night", u: "c" }, frame: ids(seoul),
      caption: `주황은 낮에 붐비는 일터, 파랑은 밤에 돌아오는 집. 주민 한 명당 일자리는 ${short(r[0][0]).replace("서울 ", "")} ${r[0][1].toFixed(2)}개가 가장 많고 ${short(r.at(-1)[0]).replace("서울 ", "")} ${r.at(-1)[1].toFixed(2)}개가 가장 적다.` };
  });

  add(lens("x_chicken_per10k"), () => {
    const r = ranked("chicken_per10k"), a = r[0], b = r.at(-1);
    return { id: "chicken", icon: "drumstick", title: "치킨집이 많은 동네", state: { l: "x_chicken_per10k", u: "c" },
      caption: `인구 1만 명당 치킨집 수. ${short(a)} ${a.chicken_per10k.toFixed(1)}곳이 가장 많고 ${short(b)} ${b.chicken_per10k.toFixed(1)}곳이 가장 적다.` };
  });

  add(lens("bi_price_tfr"), () => {
    const n = lens("bi_price_tfr").bivar.counts;
    return { id: "tfr-price", icon: "grid-3x3", title: "출산율과 집값", state: { l: "bi_price_tfr", u: "c" },
      caption: `집값은 상위 3분의 1인데 출산율은 하위 3분의 1인 곳이 ${n[6]}곳(주황), 집값은 낮고 출산율은 높은 곳이 ${n[2]}곳(파랑).` };
  });

  add(lens("t_extinction") && T?.series?.extinction, () => {
    const L = lens("t_extinction"), k0 = L.idxs[0], k1 = L.idxs.at(-1), e = Object.values(T.series.extinction).filter((v) => v[k0] != null && v[k1] != null);
    const n0 = e.filter((v) => v[k0] < 0.5).length, n1 = e.filter((v) => v[k1] < 0.5).length, up = e.filter((v) => v[k1] > v[k0]).length;
    return { id: "extinction-change", icon: "clock", title: `인구 재생산 지표 ${L.years[0]}→${L.years.at(-1)}`, state: { l: "t_extinction", m: true, u: "c" },
      caption: `지수(20~39세 여성 ÷ 65세 이상)가 0.5 미만인 도시가 ${L.years[0]}년 ${n0}곳에서 ${L.years.at(-1)}년 ${n1}곳으로 늘었다. 그동안 지수가 오른 곳은 ${up}곳${up <= 3 ? "뿐" : ""}.` };
  });

  add(flowModes.freight, () => {
    const top = [...FL.freight.flows].sort((a, b) => b.tons - a.tons)[0];
    if (!top) return null;
    return { id: "rail-freight", icon: "package", title: "철도 화물이 흐르는 길", state: { l: "terrain", f: "freight" },
      caption: `${FL.freight.year}년 가장 굵은 줄기는 ${top.from}→${top.to}, ${top.cargo} ${fmtKo(top.tons)}톤. 선의 색은 가장 많이 실은 화물이다.` };
  });

  add(flowModes.commute && capital.length, () => {
    const cap = new Set(ids(capital)), isSeoul = (id) => byId[id]?.province === "11";
    let toSeoul = 0, within = 0, all = 0;
    for (const [a, b, v] of FL.commute.flows) { all += v; if (cap.has(a) && cap.has(b)) within += v; if (!isSeoul(a) && cap.has(a) && isSeoul(b)) toSeoul += v; }
    return { id: "capital-one-city", icon: "route", title: "수도권은 한 도시인가", state: { l: "density", f: "commute", u: "h" }, frame: ids(capital),
      caption: `매일 경기·인천에서 서울로 ${fmtKo(toSeoul)}명이 건너간다. 지도에 그린 시·군 간 통근의 ${Math.round((100 * within) / all)}%가 수도권 안에서 일어난다.` };
  });

  add(lens("single_hh"), () => {
    const r = ranked("single_hh_share"), a = r[0], b = r.at(-1);
    return { id: "single-household", icon: "user-round", title: "1인가구의 도시", state: { l: "single_hh", u: "c" },
      caption: `혼자 사는 가구의 비율은 ${short(a)} ${(a.single_hh_share * 100).toFixed(1)}%가 가장 높고 ${short(b)} ${(b.single_hh_share * 100).toFixed(1)}%가 가장 낮다.` };
  });
  for (const sc of out) { sc.title = neutral(sc.title); sc.caption = neutral(sc.caption); }
  return out;
}
