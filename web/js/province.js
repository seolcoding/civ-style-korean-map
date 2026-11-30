// 시도 패널: the side panel for a province — totals, the "금고" (treasury, 한국은행 ECOS), largest cities, wonders.
import { lucide } from "./icons.js";
import { fmt, fmtYield } from "./numbers.js";

const jo = (v) => (v >= 100 ? Math.round(v).toLocaleString("ko-KR") : v.toLocaleString("ko-KR", { maximumFractionDigits: 1 })) + "조원";
// 만원 → "8.4억원" / "8,164만원"
const manwon = (v) => (v >= 1e4 ? (v / 1e4).toFixed(1).replace(/\.0$/, "") + "억원" : Math.round(v).toLocaleString("ko-KR") + "만원");

// ---- 견주어 보기: eight figures of a 시도, each with its rank among the 시도 and a bar against a reference value ----
// The reference is the national figure (nation.json: `agg` for the non-additive fields, median_age); population is set
// against the average 시도. A field missing from `agg` is rebuilt from the 시도 sums where that is exact (density, GRDP
// per head, wage), else set against the median 시도, and the row says which.
function compareRows(p, { provinces, nation, band, VT = {} }) {
  const sum = (f) => provinces.reduce((a, q) => a + (f(q) || 0), 0);
  const median = (k) => { const a = provinces.map((q) => q[k]).filter((v) => v != null && !Number.isNaN(v)).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };
  const natPop = nation.population || sum((q) => q.population), workers = sum((q) => q.wage_workers);
  const A = nation.agg || {};
  const nat = (v) => [v, "전국"], mid = (k) => (A[k] != null && Number.isFinite(A[k]) ? nat(A[k]) : [median(k), "시도 중앙값"]); // national value from nation.json, else the median 시도
  const ROWS = [
    ["population", "인구", (v) => fmt(v) + "명", [natPop / provinces.length, "시도 평균"]],
    ["density", "인구밀도", (v) => fmt(v) + "명/km²", A.density != null ? nat(A.density) : nat(natPop / sum((q) => q.area_km2))],
    ["median_age", "중위연령", (v) => v.toFixed(1) + "세", nation.median_age != null ? nat(nation.median_age) : mid("median_age")],
    ["grdp_per_capita_manwon", "1인당 GRDP", (v) => fmt(v) + "만원", A.grdp_per_capita_manwon != null ? nat(A.grdp_per_capita_manwon) : nat((sum((q) => q.grdp_eok) * 1e4) / natPop)],
    ["tfr", "합계출산율", (v) => v.toFixed(2) + "명", mid("tfr")],
    ["extinction_risk", "인구 재생산 지표", (v) => v.toFixed(2), mid("extinction_risk"), "지방소멸위험지수"],
    ["wage_avg_manwon", "평균 급여", (v) => fmt(v) + "만원", A.wage_avg_manwon == null && workers ? nat(sum((q) => (q.wage_avg_manwon || 0) * (q.wage_workers || 0)) / workers) : mid("wage_avg_manwon")],
    ["apt_price_per_m2_manwon", "아파트값", (v) => fmt(v) + "만원/㎡", mid("apt_price_per_m2_manwon")],
  ];
  return ROWS.map(([k, label, f, [ref, refLabel], sub]) => {
    const v = p[k];
    if (v == null || Number.isNaN(v)) return "";
    const peers = provinces.map((q) => q[k]).filter((x) => x != null && !Number.isNaN(x)), rank = 1 + peers.filter((x) => x > v).length;
    const ok = ref != null && Number.isFinite(ref) && ref > 0, w = ok ? Math.max(1.5, Math.min(100, (50 * v) / ref)) : 0; // the reference sits at the middle of the track
    const b = k === "extinction_risk" && band ? band(v) : "";
    return `<div class="cmp-row"><span class="name">${label}<small>${[sub, ok ? `${refLabel} ${f(ref)}` : ""].filter(Boolean).join(" · ")}</small></span>
      <span class="val">${f(v)}<small>${[b ? `구간 ${b}` : "", `${peers.length}곳 중 ${rank}위`, VT[k] != null ? VT[k] : ""].filter(Boolean).join(" · ")}</small></span>
      ${ok ? `<div class="bar cmp" role="img" aria-label="${refLabel} ${f(ref)}의 ${Math.round((100 * v) / ref)}%"><i style="width:${w.toFixed(1)}%"></i><b></b></div>` : ""}</div>`;
  }).join("");
}

export function provincePanelHtml(p, { cities, provinces = [], nation, YIELDS, ICON, ecosVintage, band, VT }) {
  // the card series may cover only part of a year: say which months
  const cm = /card_spend_jo (\d{4})(\d{2})~(\d{4})(\d{2})/.exec(String(ecosVintage || ""));
  const cardPeriod = cm ? (cm[1] === cm[3] ? `${cm[1]}년 ${+cm[2]}~${+cm[4]}월` : `${cm[1]}.${+cm[2]}~${cm[3]}.${+cm[4]}`) : "";
  const mine = cities.filter((c) => c.province === p.id).sort((a, b) => b.population - a.population);
  const short = (c) => (c.metro ? c.short || c.name : c.name);
  const share = (v, tot) => (tot ? `전국의 ${((100 * v) / tot).toFixed(1)}%` : "");
  const yrows = Object.entries(YIELDS).filter(([k]) => p.yields?.[k] != null).map(([k, Y]) => {
    const v = p.yields[k], tot = nation[k];
    return `<div class="yield-row"><span>${ICON[k]}</span><span class="name">${Y.name}<small>${Y.what}</small></span>
      <span class="val">${fmtYield(k, v)}<small>${share(v, tot)}</small></span>
      <div class="bar"><i style="width:${tot ? Math.min(100, (100 * v) / tot).toFixed(1) : 0}%;background:${Y.color}"></i></div></div>`;
  }).join("");
  const t = p.treasury || {};
  const row = (ico, label, v, f, sub = "") => (v == null ? "" : `<div class="trs-row"><span class="k">${ico}${label}</span><b>${f(v)}</b>${sub ? `<small>${sub}</small>` : "<small></small>"}</div>`);
  const dim = "#a9b8b4", coin = lucide("coins", dim), bank = lucide("landmark", dim), house = lucide("house", dim), card = lucide("credit-card", dim);
  const perHead = (v) => (v != null && p.population ? `1인당 ${manwon((v * 1e8) / p.population)}` : "");
  const bankRows = row(bank, "예금", t.deposits_jo, jo, perHead(t.deposits_jo)) + row(bank, "대출", t.loans_jo, jo, t.deposits_jo ? `예금의 ${Math.round((100 * t.loans_jo) / t.deposits_jo)}%` : "")
    + row(coin, "가계대출", t.household_loans_jo, jo, perHead(t.household_loans_jo)) + row(house, "주택 시가총액", t.housing_value_jo, jo, perHead(t.housing_value_jo))
    + row(card, "카드 사용액", t.card_spend_jo, jo, cardPeriod || "개인 신용카드");
  const hhRows = row(house, "자산", t.hh_assets_manwon, manwon) + row(coin, "부채", t.hh_debt_manwon, manwon, t.hh_assets_manwon ? `자산의 ${Math.round((100 * t.hh_debt_manwon) / t.hh_assets_manwon)}%` : "")
    + row(coin, "순자산", t.hh_networth_manwon, manwon) + row(coin, "소득", t.hh_income_manwon, manwon, "한 해");
  const treasury = bankRows || hhRows ? `<section class="cp-section"><h3>${ICON.gold} 금고</h3>
      ${bankRows ? `<div class="trs">${bankRows}</div>` : ""}
      ${hhRows ? `<h4>가구 평균</h4><div class="trs">${hhRows}</div>` : ""}
      <p class="trs-note muted">한국은행 ECOS. 시점은 알마낙의 모든 출처 참고.</p></section>` : "";
  const top = mine.slice(0, 5).map((c, k) => `<li><button type="button" data-city="${c.id}"><span class="n">${k + 1}</span><span class="nm">${short(c)}</span><span class="v">${fmt(c.population)}명</span></button></li>`).join("");
  const wonders = [...new Set(mine.flatMap((c) => c.wonders || []))];
  const cmp = provinces.length ? compareRows(p, { provinces, nation, band, VT }) : "";
  return `
    <button type="button" class="sheet-grip" aria-label="패널 펼치기 · 접기"></button>
    <header class="cp-banner"><div class="cp-head"><div class="cp-id"><h2>${p.name}</h2><div class="prov">시도 · 도시 ${mine.length}곳</div></div>
      <button type="button" class="cp-close icon-btn" aria-label="닫기">${lucide("x", "currentColor", 18)}</button></div></header>
    <section class="cp-section"><div class="stat-grid">
      <div class="stat"><div class="v">${fmt(p.population)}</div><div class="k">인구 · ${share(p.population, nation.population)}</div></div>
      <div class="stat"><div class="v">${fmt(p.area_km2, 1)} km²</div><div class="k">면적</div></div>
      <div class="stat"><div class="v">${mine.length}곳</div><div class="k">시·군·자치구</div></div>
    </div></section>
    ${cmp ? `<section class="cp-section" id="sec-compare"><h3>${ICON.people} 견주어 보기 <small>순위는 값이 큰 순 · 막대 가운데 선이 기준값</small></h3><div class="cmp-rows">${cmp}</div></section>` : ""}
    <section class="cp-section"><h3>산출 <small>도시 합계</small></h3><div class="yield-rows">${yrows}</div></section>
    ${treasury}
    <section class="cp-section"><h3>${ICON.people} 큰 도시</h3><ol class="top-cities">${top}</ol></section>
    ${wonders.length ? `<section class="cp-section"><h3>${ICON.heritage} 불가사의 <small>${wonders.length}곳</small></h3><div class="districts">${wonders.map((w) => `<span class="district wonder">${w}</span>`).join("")}</div></section>` : ""}`;
}
