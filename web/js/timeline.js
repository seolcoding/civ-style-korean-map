// Time travel: city series from data/timeline.json drive a set of lenses, a year slider and a play button.
import { DIV, lensStops, accentOf } from "./palettes.js";
import { bands, UPDOWN } from "./lenses.js";
import { lucide } from "./icons.js";
import { fmt, fmtWon } from "./numbers.js";

export function makeTimeline(T, { W, cityAt, cities, provinces = [] }) {
  const ser = T.series;
  const last = T.years.length - 1;
  const t = { yi: last, change: false, baseYi: null, playing: null };
  const yIdx = (y) => T.years.indexOf(y);
  // series are keyed by city id, and by "p" + province id for the 시도 totals
  const area = Object.fromEntries([...cities.map((c) => [c.id, c.area_km2]), ...provinces.map((p) => ["p" + p.id, p.area_km2])]);
  const pids = provinces.map((p) => "p" + p.id).filter((id) => ser.pop[id]);
  const latestPop = (id) => ser.pop[id][last];

  // derived series
  const val = {
    pop: (id, k) => ser.pop[id][k],
    density: (id, k) => (ser.pop[id][k] != null ? ser.pop[id][k] / area[id] : null),
    median_age: (id, k) => ser.median_age[id][k],
    old_share: (id, k) => ser.old_share[id][k],
    extinction: (id, k) => ser.extinction[id][k],
    grdp: (id, k) => ser.grdp[id][k],
    gdppc: (id, k) => (ser.grdp[id][k] != null && ser.pop[id][k] ? (ser.grdp[id][k] * 1e4) / ser.pop[id][k] : null),
    production: (id, k) => ser.production[id][k],
    science: (id, k) => ser.science[id][k],
    culture: (id, k) => ser.culture[id][k],
    food: (id, k) => ser.food[id][k],
  };
  const pct = (v) => (v * 100).toFixed(1) + "%";
  const sign = (v, s) => (v > 0 ? "+" : "") + s;
  // colours: palettes.js (LENS_PALETTE) by lens id
  const DEFS = [
    { id: "t_density", key: "density", avail: "pop", name: "인구밀도", scale: "log",
      fmt: (v) => fmt(v) + "명/km²", kind: "count", note: "헥스마다 그해 시·군 인구 ÷ 지금 인구 비율로 현재 분포를 늘리고 줄였다.", hex: true },
    { id: "t_median_age", key: "median_age", name: "중위연령", fmt: (v) => v.toFixed(1) + "세", kind: "level", unit: "세" },
    { id: "t_old", key: "old_share", name: "고령인구", fmt: pct, kind: "share" },
    // same fixed scale as the 소멸위험 lens: 0.5 (the "at risk" line) at the dark centre
    { id: "t_extinction", key: "extinction", name: "인구 재생산 지표", sub: "지방소멸위험지수", limits: "extinction", scale: "log", range: [0.1, 2.5], fmt: (v) => v.toFixed(2), kind: "count", rev: true, note: "0.5를 가운데 두고 낮을수록 붉게, 높을수록 푸르게 밝아진다." },
    { id: "t_grdp", key: "grdp", name: "GRDP", scale: "log", fmt: fmtWon, kind: "count" },
    { id: "t_gdppc", key: "gdppc", avail: "grdp", name: "1인당 GRDP", scale: "log", fmt: (v) => fmt(v) + "만원", kind: "count" },
    { id: "t_production", key: "production", name: "생산 종사자", scale: "log", fmt: (v) => fmt(v) + "명", kind: "count" },
    { id: "t_science", key: "science", name: "과학 종사자", scale: "log", fmt: (v) => fmt(v) + "명", kind: "count" },
    { id: "t_culture", key: "culture", name: "문화 종사자", scale: "log", fmt: (v) => fmt(v) + "명", kind: "count" },
    { id: "t_food", key: "food", name: "경지면적", scale: "log", fmt: (v) => fmt(v) + " ha", kind: "count" },
  ];
  // the legend's plain-words line, direction and named bands for each series (lenses.js has the same for the others)
  const SAY = {
    density: ["그해 주민등록인구 ÷ 면적 (명/km²)", "밝을수록 사람이 빽빽하게 산다", bands([100, "농촌"], [1000, "읍·소도시"], [5000, "도시"], [Infinity, "고밀 도시"])],
    median_age: ["주민을 나이순으로 세웠을 때 한가운데 사람의 나이", "밝을수록 나이가 많다", bands([40, "40세 미만"], [50, "40대"], [60, "50대"], [Infinity, "60세 이상"])],
    old_share: ["65세 이상 인구 ÷ 전체 인구", "밝을수록 고령 인구 비율이 높다", bands([0.07, "7% 미만"], [0.14, "고령화 사회"], [0.2, "고령 사회"], [Infinity, "초고령 사회"])],
    extinction: ["20~39세 여성 수 ÷ 65세 이상 인구", "붉을수록 지수가 낮고 푸를수록 높다 (0.5가 가운데)", bands([0.2, "0.2 미만"], [0.5, "0.2~0.5"], [1, "0.5~1.0"], [1.5, "1.0~1.5"], [Infinity, "1.5 이상"])],
    grdp: ["지역내총생산 (당해년가격)", "밝을수록 생산이 많다"], gdppc: ["지역내총생산 ÷ 주민등록인구", "밝을수록 1인당 생산이 많다"],
    production: ["광업·제조·에너지·건설 종사자 수", "밝을수록 많다"], science: ["정보통신·전문과학·교육 종사자 수", "밝을수록 많다"],
    culture: ["예술·여가·숙박음식 종사자 수", "밝을수록 많다"], food: ["경지면적 (ha)", "밝을수록 넓다"],
  };
  // 변화 mode: what the two halves of the ramp are called. A count falls or rises; an age, a share or an index gets lower or higher.
  const CHANGE_WORDS = { median_age: bands([0, "낮아짐"], [Infinity, "높아짐"]), old_share: bands([0, "낮아짐"], [Infinity, "높아짐"]), extinction: bands([0, "낮아짐"], [Infinity, "높아짐"]) };
  for (const d of DEFS) d.stops = lensStops(d.id);
  const lenses = DEFS.map((d) => {
    const years = T.available[d.avail || d.key] || [];
    const idxs = years.map(yIdx);
    // fixed colour range over all years so years compare
    const all = [];
    for (const c of cities) for (const k of idxs) { const v = val[d.key](c.id, k); if (v != null && (d.scale !== "log" || v > 0)) all.push(v); }
    all.sort((a, b) => a - b);
    const q = (p) => all[Math.min(all.length - 1, Math.floor(all.length * p))];
    // symmetric colour span for change mode: the 95th percentile of |change| from the base year to the last year
    const spans = {};
    const changeSpan = () => {
      const b = t.baseYi ?? idxs[0], e = idxs.at(-1);
      if (spans[b] != null) return spans[b];
      const ch = [];
      for (const c of cities) {
        const v0 = val[d.key](c.id, b), v1 = val[d.key](c.id, e);
        if (v0 != null && v1 != null && v0 !== 0) ch.push(Math.abs(d.kind === "count" ? v1 / v0 - 1 : v1 - v0));
      }
      ch.sort((x, y) => x - y);
      // a count cannot fall by more than 100%, so the symmetric span of a growth rate stops there
      return (spans[b] = Math.min(d.kind === "count" ? 1 : Infinity, ch[Math.floor(ch.length * 0.95)] || 1));
    };
    // one value of the series for a unit (city id or "p…"), in the current year and mode
    const uval = (id, k) => {
      if (!ser[d.avail || d.key]?.[id]) return null;
      const v = val[d.key](id, k);
      if (v == null || !t.change) return v;
      const b = val[d.key](id, t.baseYi ?? idxs[0]);
      if (b == null || (d.kind === "count" && !(b > 0))) return null;
      return d.kind === "count" ? v / b - 1 : v - b;
    };
    // colour range across the 16 시도: the full spread over all years (so years compare), or in change mode a
    // symmetric span reaching the largest change; a fixed-centre scale (소멸위험, 0.5) stays centred
    const pr = {};
    const provRange = () => {
      const key = t.change ? "c" + (t.baseYi ?? idxs[0]) : "v";
      if (pr[key]) return pr[key];
      if (t.change) {
        let m = 0; const b = t.baseYi ?? idxs[0], e = idxs.at(-1);
        for (const id of pids) { const v0 = val[d.key](id, b), v1 = val[d.key](id, e); if (v0 != null && v1 != null && v0 !== 0) m = Math.max(m, Math.abs(d.kind === "count" ? v1 / v0 - 1 : v1 - v0)); }
        m = Math.min(d.kind === "count" ? 1 : Infinity, m || 1);
        return (pr[key] = [-m, m]);
      }
      const a = [];
      for (const id of pids) for (const k of idxs) { const v = val[d.key](id, k); if (v != null && (d.scale !== "log" || v > 0)) a.push(v); }
      if (!a.length) return (pr[key] = [0, 1]);
      if (d.range) { const mid = Math.sqrt(d.range[0] * d.range[1]), s = Math.max(...a.map((v) => Math.abs(Math.log(v / mid)))) || 1; return (pr[key] = [mid / Math.exp(s), mid * Math.exp(s)]); }
      const lo = Math.min(...a), hi = Math.max(...a);
      return (pr[key] = [lo, hi > lo ? hi : lo + 1]);
    };
    // a series without official thresholds is read in thirds (낮음 · 보통 · 높음), like a static lens; the cuts are taken
    // over every year of the units being compared, so a place can move between bands as the years run
    const thirds = {};
    const thirdsOf = (kind) => {
      if (kind in thirds) return thirds[kind];
      const a = [];
      for (const id of kind === "p" ? pids : cities.map((c) => c.id)) for (const k of idxs) { const v = ser[d.avail || d.key]?.[id] ? val[d.key](id, k) : null; if (v != null && !Number.isNaN(v)) a.push(v); }
      a.sort((x, y) => x - y);
      const lo = a[Math.floor(a.length / 3)], hi = a[Math.floor((2 * a.length) / 3)];
      return (thirds[kind] = a.length >= 9 && lo < hi ? bands([lo, "낮음"], [hi, "보통"], [Infinity, "높음"]) : null);
    };
    const L = {
      id: d.id, group: "시간 여행", name: d.name, sub: d.sub, limits: d.limits, accent: accentOf(d.stops), series: d, years, idxs,
      get scale() { return t.change ? null : d.scale; },
      get formula() { return t.change ? `${SAY[d.key][0]}의 ${T.years[t.baseYi ?? idxs[0]]}년 대비 ${d.kind === "count" ? "증감률" : "차이"}` : SAY[d.key][0]; },
      get dir() { return t.change ? (d.key === "old_share" || d.key === "median_age" ? "붉을수록 늘었고 푸를수록 줄었다" : "붉을수록 줄었고 푸를수록 늘었다") : SAY[d.key][1]; },
      bandsFor: (kind) => (t.change ? CHANGE_WORDS[d.key] || UPDOWN : SAY[d.key][2] || thirdsOf(kind === "p" ? "p" : "c")),
      get bands() { return L.bandsFor("c"); },
      higherIs: d.key === "old_share" || d.key === "median_age" || d.key === "density" ? "neutral" : "good",
      get min() { return t.change ? -changeSpan() : d.range?.[0] ?? q(0.02); },
      get max() { return t.change ? changeSpan() : d.range?.[1] ?? q(0.98); },
      // red = worse: ageing (older, more elderly) is red when it rises; everything else is red when it falls
      get stops() { return t.change ? (d.key === "old_share" || d.key === "median_age" ? DIV.gainLoss : DIV.lossGain) : d.stops; },
      get note() {
        const base = `${T.years[t.baseYi ?? idxs[0]]}년 대비 변화. 달라지지 않은 곳은 어둡고, ${d.key === "old_share" || d.key === "median_age" ? "늘면 붉게, 줄면 푸르게" : "줄면 붉게, 늘면 푸르게"} 밝아진다.`;
        return (t.change ? `${base} ${d.kind === "count" ? "증감률" : d.kind === "share" ? "%p 차이" : "차이"}. ` : "") +
          `시·군 단위 ${years[0]}~${years.at(-1)}년. ${d.note || ""} ${T.notes.boundaries}`;
      },
      fmt: (v) => (t.change ? (d.kind === "count" ? sign(v, pct(v)) : d.kind === "share" ? sign(v, (v * 100).toFixed(1) + "%p") : sign(v, v.toFixed(1) + (d.unit || ""))) : d.fmt(v)),
      unitVal: (r) => uval(r.isProv ? "p" + r.id : r.id, clampYi(L)),
      unitRange: (kind) => (kind === "p" ? provRange() : null),
      unitHow: "시군구 시계열을 합쳐 같은 식으로 다시 계산",
      value: (i) => {
        const c = cityAt(i);
        if (!c) return null;
        const k = clampYi(L);
        let v = val[d.key](c.id, k);
        if (v == null) return null;
        if (t.change) {
          const b = val[d.key](c.id, t.baseYi ?? idxs[0]);
          if (b == null || (d.kind === "count" && !(b > 0))) return null; // no rate of change from zero (rounded-down job counts)
          return d.kind === "count" ? v / b - 1 : v - b;
        }
        if (d.hex) { const lp = latestPop(c.id); return lp ? (W.pop[i] / W.hex_km2) * (ser.pop[c.id][k] / lp) : null; }
        return v;
      },
    };
    return L;
  }).filter((L) => L.years.length > 1);
  function clampYi(L) {
    if (L.idxs.includes(t.yi)) return t.yi;
    // nearest available year at or before the slider
    const before = L.idxs.filter((k) => k <= t.yi);
    return before.length ? before.at(-1) : L.idxs[0];
  }
  const popAt = (c) => (t.yi === last ? c.population : ser.pop[c.id][t.yi] ?? c.population);
  return { t, lenses, clampYi, popAt, years: T.years };
}

export function initTimebar(TL, { onChange, getLens }) {
  const bar = document.getElementById("timebar");
  const range = bar.querySelector("input[type=range]");
  range.max = TL.years.length - 1; range.value = range.max;
  const label = bar.querySelector(".year");
  const play = bar.querySelector(".play");
  const chg = bar.querySelector("#tb-change");
  const sub = bar.querySelector(".sub");
  const { t } = TL;
  let atEnd = true, lastId = null; // the slider sits on the latest year: stay on "latest" when the next lens has other years
  let pending = null; // { year, change } to apply on the next sync (restoring a shared link)
  function sync() {
    const L = getLens();
    bar.hidden = !L.series;
    if (!L.series) { stop(); return; }
    range.min = L.idxs[0]; range.max = L.idxs.at(-1);
    if (pending) {
      const k = pending.year == null ? -1 : TL.years.indexOf(pending.year);
      range.value = k < 0 ? range.max : Math.min(+range.max, Math.max(+range.min, k));
      t.change = !!pending.change; chg.checked = t.change; pending = null;
    } else if ((atEnd && L.id !== lastId) || +range.value < +range.min || +range.value > +range.max) range.value = range.max;
    atEnd = +range.value >= +range.max; lastId = L.id;
    t.yi = +range.value;
    if (t.baseYi == null || !L.idxs.includes(t.baseYi)) t.baseYi = L.idxs[0];
    label.textContent = TL.years[TL.clampYi(L)];
    range.setAttribute("aria-valuetext", `${TL.years[TL.clampYi(L)]}년${t.change ? `, ${TL.years[t.baseYi]}년 대비 변화` : ""}`);
    sub.textContent = t.change ? `${TL.years[t.baseYi]}년 대비` : `${L.years[0]}–${L.years.at(-1)}`;
  }
  range.oninput = () => { t.yi = +range.value; sync(); onChange(); };
  chg.onchange = () => { t.change = chg.checked; sync(); onChange(true); };
  const icon = (on) => { play.innerHTML = lucide(on ? "pause" : "play", "currentColor", 16); play.setAttribute("aria-label", on ? "멈춤" : "재생"); };
  icon(false);
  function stop() { clearInterval(t.playing); t.playing = null; icon(false); }
  play.onclick = () => {
    if (t.playing) return stop();
    const L = getLens();
    if (+range.value >= +range.max) range.value = range.min;
    icon(true);
    t.playing = setInterval(() => {
      if (+range.value >= +range.max) return stop();
      range.value = +range.value + 1;
      while (!L.idxs.includes(+range.value) && +range.value < +range.max) range.value = +range.value + 1;
      t.yi = +range.value; sync(); onChange();
    }, 650);
  };
  function step(d) { // previous / next available year of the active lens
    const L = getLens();
    if (!L.series) return;
    const pos = Math.min(L.idxs.length - 1, Math.max(0, L.idxs.indexOf(TL.clampYi(L)) + d));
    if (L.idxs[pos] === +range.value) return;
    range.value = L.idxs[pos]; t.yi = +range.value; sync(); onChange();
  }
  return { sync, step, toggle: () => { if (getLens().series) play.onclick(); }, set: (year, change) => { pending = { year, change }; } };
}
