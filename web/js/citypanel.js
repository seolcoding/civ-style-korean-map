// The city panel's HTML: a pure function of the city and what has loaded so far. app.js owns the panel element,
// its events and focus; it sets innerHTML to cityPanelHtml(c, ctx).
import { lucide } from "./icons.js";
import { fmt, fmtKo, fmtWon, fmtYield, shortName } from "./numbers.js";
import { CARD_FORMATS } from "./formats.js";
import { bandOf } from "./lenses.js";
import { citySize } from "./banner.js";
import { UI, OTHER_COLOR, CITIZEN_COLORS } from "./palettes.js";

// ---- citizens: the workforce as Civ specialists ----
const CITIZEN = Object.fromEntries(Object.entries({
  food: ["농어민", ["농업"]], production: ["장인·기술자", ["광업", "제조업", "전기", "수도", "건설"]], gold: ["상인", ["도매", "운수", "금융", "부동산", "사업시설"]],
  science: ["학자·엔지니어", ["정보통신", "전문과학", "교육"]], culture: ["예술가·요리사", ["예술", "숙박"]], health: ["의료인", ["보건"]], other: ["그 밖의 시민", ["협회"]],
}).map(([k, [name, inds]]) => [k, { name, inds, color: CITIZEN_COLORS[k] }]));
const citGroup = (ind) => Object.keys(CITIZEN).find((g) => CITIZEN[g].inds.some((k) => ind.startsWith(k))) || "other";
// the national workforce by group, once per city list
const nationalJobs = new WeakMap();
function natJobsOf(cities) {
  let r = nationalJobs.get(cities);
  if (!r) {
    const natJobs = {};
    for (const c of cities) for (const [ind, v] of Object.entries(c.jobs)) natJobs[citGroup(ind)] = (natJobs[citGroup(ind)] || 0) + v;
    nationalJobs.set(cities, (r = { natJobs, natTotal: Object.values(natJobs).reduce((a, b) => a + b, 0) }));
  }
  return r;
}
function citizens(c, cities) {
  const { natJobs, natTotal } = natJobsOf(cities);
  const g = {};
  for (const [ind, v] of Object.entries(c.jobs)) g[citGroup(ind)] = (g[citGroup(ind)] || 0) + v;
  const tot = Object.values(g).reduce((a, b) => a + b, 0) || 1;
  const total = Math.max(1, Math.min(30, citySize(c.population) * 2));
  // largest-remainder apportionment of `total` pips
  const keys = Object.keys(CITIZEN);
  const raw = keys.map((k) => ((g[k] || 0) / tot) * total);
  const n = raw.map(Math.floor);
  let left = total - n.reduce((a, b) => a + b, 0);
  raw.map((r, k) => [r - n[k], k]).sort((a, b) => b[0] - a[0]).forEach(([, k]) => { if (left > 0) { n[k]++; left--; } });
  const pips = keys.flatMap((k, j) => Array(n[j]).fill(k));
  const rows = keys.filter((k) => k !== "other").map((k) => {
    const sh = (g[k] || 0) / tot, ns = (natJobs[k] || 0) / natTotal;
    return { g: k, oneIn: sh ? Math.round(1 / sh) : null, natOneIn: Math.round(1 / ns), ratio: sh / ns };
  });
  return { total, pips, rows };
}

function tradeSec(c, cities, FL, ICON) {
  if (!FL) return "";
  const nm = (id) => shortName(cities.find((x) => x.id === id)?.name || "");
  const rows = [];
  const cm = FL.commute?.city?.[c.id];
  if (cm) {
    const outs = FL.commute.flows.filter((f) => f[0] === c.id).slice(0, 3).map((f) => `${nm(f[1])} ${fmtKo(f[2])}`).join(", ");
    const ins = FL.commute.flows.filter((f) => f[1] === c.id).slice(0, 3).map((f) => `${nm(f[0])} ${fmtKo(f[2])}`).join(", ");
    rows.push(`<div class="row2"><span>통근</span><span>주간인구 지수 <b>${cm.day_index}</b> ${cm.day_index >= 110 ? "· 낮에 인구가 늘어남" : cm.day_index <= 90 ? "· 낮에 인구가 줄어듦" : ""}<br><small>나가는 길 ${outs || "–"}<br>들어오는 길 ${ins || "–"}</small></span></div>`);
  }
  const mg = FL.migration?.city?.[c.id];
  if (mg) {
    const to = FL.migration.flows.filter((f) => f[0] === c.id).slice(0, 3).map((f) => nm(f[1])).join(", ");
    rows.push(`<div class="row2"><span>이동 흐름</span><span>순이동 <b>${mg.net_rate > 0 ? "+" : ""}${mg.net_rate}‰</b> ${mg.net_rate < -5 ? "· 전출이 더 많음" : mg.net_rate > 5 ? "· 전입이 더 많음" : ""}<br><small>가장 많이 떠난 곳 ${to || "–"} (${FL.migration.year})</small></span></div>`);
  }
  const fr = FL.freight?.city?.[c.id];
  if (fr) rows.push(`<div class="row2"><span>화물</span><span>철도 화물 발송 ${fmtKo(fr.out)}t · 도착 ${fmtKo(fr.in)}t <small>(${FL.freight.year})</small></span></div>`);
  return rows.length ? `<section class="cp-section" id="sec-trade"><h3>${ICON.trade} 교역로</h3><div class="infra">${rows.join("")}</div></section>` : "";
}

// ---- 특화 산업: industries by location quotient (city share of jobs ÷ national share), like usaciv's Districts tab ----
const IND_SHORT = { "농업 임업 및 어업": "농림어업", "전기 가스 증기 및 공기조절 공급업": "전기·가스", "수도 하수 및 폐기물처리 원료재생업": "수도·폐기물",
  "도매 및 소매업": "도소매", "운수 및 창고업": "운수·창고", "숙박 및 음식점업": "숙박·음식점", "금융 및 보험업": "금융·보험", "전문과학기술서비스업": "전문·과학기술",
  "사업시설관리 사업지원 및 임대 서비스업": "사업지원·임대", "교육서비스업": "교육", "보건업 및 사회복지 서비스업": "보건·복지",
  "예술 스포츠 및 여가관련 서비스업": "예술·스포츠·여가", "협회 및 단체 수리 및 기타 개인서비스업": "협회·수리·개인" };
const indShort = (ind) => IND_SHORT[ind] || ind.replace(/업$/, "");
const LQ_HI = 1.2;
// national jobs by industry (the same basis as scripts/specialize.py: shares of jobs_total), once per city list
const nationalInd = new WeakMap();
function natIndOf(cities) {
  let r = nationalInd.get(cities);
  if (!r) {
    const by = {};
    let total = 0;
    for (const c of cities) { total += c.jobs_total || 0; for (const [ind, v] of Object.entries(c.jobs || {})) by[ind] = (by[ind] || 0) + v; }
    nationalInd.set(cities, (r = { by, total }));
  }
  return r;
}
function industryLqSec(c, cities, { ICON, VT, vt }) {
  const tot = c.jobs_total;
  if (!tot || !c.jobs) return "";
  const nat = natIndOf(cities);
  const rows = Object.entries(c.jobs).filter(([ind, v]) => v > 0 && nat.by[ind]).map(([ind, v]) => {
    const sh = v / tot, ns = nat.by[ind] / nat.total;
    return { ind, v, sh, ns, lq: Math.round((sh / ns) * 10) / 10 }; // one decimal, as shown, so the highlight matches the figure
  }).sort((a, b) => b.lq - a.lq || b.v - a.v).slice(0, 8);
  if (!rows.length) return "";
  const smax = Math.max(...rows.map((r) => Math.max(r.sh, r.ns)));
  const hi = rows.filter((r) => r.lq >= LQ_HI);
  const lead = hi.length
    ? `전국 평균보다 ${LQ_HI}배 넘게 몰린 산업 <b>${hi.length}개</b> · 가장 몰린 곳은 <b>${indShort(hi[0].ind)}</b>로 전국의 <b>${hi[0].lq.toFixed(1)}배</b>입니다.`
    : `전국 평균보다 ${LQ_HI}배 넘게 몰린 산업이 없습니다. 일자리가 전국과 비슷하게 퍼져 있습니다.`;
  const sum = Object.values(c.jobs).reduce((a, b) => a + b, 0);
  const coarse = sum < 20000 ? `<p class="lq-warn">종사자가 천 명 단위로 반올림된 값이라, 일자리가 적은 곳에서는 배수가 크게 흔들립니다.</p>` : "";
  const trs = rows.map((r) => `<tr class="${r.lq >= LQ_HI ? "hi" : ""}"><th scope="row" title="${r.ind}">${indShort(r.ind)}</th><td>${fmtKo(r.v)}</td><td class="lq">${r.lq.toFixed(1)}</td>
    <td class="sh" title="이 도시 ${(r.sh * 100).toFixed(1)}% · 전국 ${(r.ns * 100).toFixed(1)}%"><div class="sh-in"><span class="lq-bar"><i style="width:${((100 * r.sh) / smax).toFixed(1)}%"></i><b style="left:${((100 * r.ns) / smax).toFixed(1)}%"></b></span><small>${(r.sh * 100).toFixed(r.sh < 0.1 ? 1 : 0)}%</small></div></td></tr>`).join("");
  const civ = (c.districts_civ || []).filter((d) => d.lq != null);
  const civNote = civ.length ? `<div class="lq-civ">${ICON.factory}<span><small class="k">지도 위 구역 · 묶은 업종의 입지계수로 섬</small>${civ.map((d) => `<span class="d"><b>${d.name}</b> <small>${d.why}</small></span>`).join("")}</span></div>` : "";
  return `<section class="cp-section" id="sec-lq"><h3>${ICON.factory} 특화 산업 <small>입지계수 순</small></h3>
    <p class="lq-lead">${lead}</p>${coarse}
    <table class="lq-table"><thead><tr><th scope="col">산업</th><th scope="col">종사자</th><th scope="col" title="이 도시의 산업 비중 ÷ 전국 비중 (입지계수)">×전국</th><th scope="col">비중 <small>| 전국</small></th></tr></thead><tbody>${trs}</tbody></table>
    ${civNote}
    <details class="lq-how"><summary>구역은 어떻게 정하나</summary><p>몇 산업을 묶은 입지계수가 문턱(상업 1.15 · 캠퍼스 1.25 · 산업·극장가·의료 1.3 · 물류 1.6 · 농어촌 3.0)을 넘고 종사자가 1,000명 이상이면 구역이 섭니다. 항만·비행장·대학 3곳 이상·불가사의도 구역이 됩니다.</p></details>
    <p class="lq-src">통계청 기업생멸행정통계 시군구별 산업대분류 종사자${VT.jobs != null ? ` ${VT.jobs}` : ""} (KOSIS DT_6BD1135), 천 명 단위. ×전국 = 이 도시의 산업 비중 ÷ 전국 230개 시군구 합계의 비중.</p></section>`;
}

// ---- rank medals: a row of round medallions under the name (gold top 10, silver top 30, bronze top 80, else pewter) ----
const MEDALS = [["population", "인구"], ["gold", "GRDP"], ["grdp_per_capita_manwon", "1인당 GRDP"], ["growth", "성장률"], ["science", "과학"]];
const medalTier = (r) => (r <= 10 ? "gold" : r <= 30 ? "silver" : r <= 80 ? "bronze" : "pewter");
function rankMedals(c, cities) {
  const items = MEDALS.filter(([k]) => c.ranks?.[k] != null).map(([k, label]) => {
    const r = c.ranks[k], of = cities.filter((x) => x.ranks?.[k] != null).length;
    const tip = `${label}: 전국 ${of}개 시군구 중 ${r}위`;
    return `<li class="medal ${medalTier(r)}" title="${tip}" aria-label="${tip}"><span class="m-disc"><small>#</small>${r}</span><span class="m-lbl">${label}</span></li>`;
  });
  return items.length ? `<ul class="cp-medals" aria-label="전국 순위">${items.join("")}</ul>` : "";
}

// ctx: { p (its 시도), cities, nation, lenses, VT, vt, ICON, YIELDS, POWER, and the deferred TL, T, FL, LG }
export function cityPanelHtml(c, { p, cities, nation, lenses, VT, vt, ICON, YIELDS, POWER, TL, T, FL, LG }) {
  const maxRank = cities.length;
  const yrows = Object.entries(YIELDS).map(([k, Y]) => {
    const v = c.yields[k], rank = c.ranks[k];
    return `<div class="yield-row"><span>${ICON[k]}</span><span class="name">${Y.name}<small>${Y.what}${vt("yields." + k)}</small></span>
      <span class="val">${fmtYield(k, v)}<small>전국 ${rank}위</small></span>
      <div class="bar"><i style="width:${(100 * (1 - (rank - 1) / maxRank)).toFixed(0)}%;background:${Y.color}"></i></div></div>`;
  }).join("");
  const jobs = Object.entries(c.jobs).sort((a, b) => b[1] - a[1]);
  const jmax = Math.max(1, ...jobs.map((j) => j[1]));
  const groupOf = (ind) => { const g = citGroup(ind); return g === "other" ? null : g; };
  const jobRows = jobs.map(([ind, v]) => `<div class="job"><span class="lbl" title="${ind}">${ind}</span><span class="b" style="width:${(100 * v / jmax).toFixed(1)}%;background:${groupOf(ind) ? CITIZEN[groupOf(ind)].color : OTHER_COLOR}"></span><span class="n">${fmtKo(v)}</span></div>`).join("");
  const hmax = Math.max(...c.age_hist);
  const labels = ["0", "5", "10", "15", "20", "25", "30", "35", "40", "45", "50", "55", "60", "65", "70", "75", "80", "85", "90", "95", "100+"];
  const pyr = c.age_hist.map((v, k) => ({ v, k })).reverse().map(({ v, k }) => `<div class="pyr-row ${k >= 13 ? "old" : ""}"><span>${labels[k]}</span><div class="b" style="width:${(100 * v / hmax).toFixed(1)}%"></div></div>`).join("");
  const wonders = c.wonders.length ? `<section class="cp-section"><h3>${ICON.heritage} 불가사의</h3><div class="districts">${c.wonders.map((w) => `<span class="district wonder">${w}</span>`).join("")}</div></section>` : "";
  const her = Object.entries(c.heritage).map(([k, v]) => `${k} ${v}`).join(" · ");
  const powerByKind = {};
  for (const pw of c.power) { const k = (POWER[pw.source] || POWER.other)[2]; powerByKind[k] = (powerByKind[k] || 0) + pw.mw; }
  const infra = [
    c.universities.length ? `<div class="row2"><span>대학</span><span>${c.universities.length}곳 <small>${c.universities.slice(0, 4).map((u) => u.name).join(", ")}${c.universities.length > 4 ? " 외" : ""}</small></span></div>` : "",
    c.power.length ? `<div class="row2"><span>발전</span><span>${fmt(c.power_mw)} MW <small>${Object.entries(powerByKind).map(([k, v]) => `${k} ${fmt(v)}`).join(" · ")}</small></span></div>` : "",
    c.airports.length ? `<div class="row2"><span>공항</span><span>${c.airports.map((a) => a.name).join(", ")}</span></div>` : "",
    c.ports.length ? `<div class="row2"><span>항만</span><span>${c.ports.map((a) => a.name).join(", ")}</span></div>` : "",
    c.parks.length ? `<div class="row2"><span>국립공원</span><span>${c.parks.join(", ")}</span></div>` : "",
    her ? `<div class="row2"><span>국가유산</span><span>${her}</span></div>` : "",
    c.faith.christian + c.faith.buddhist ? `<div class="row2"><span>종교시설</span><span>교회 ${c.faith.christian} · 절 ${c.faith.buddhist} <small>(OSM)</small></span></div>` : "",
  ].join("");
  const infraSec = infra ? `<section class="cp-section" id="sec-infra"><h3>시설과 유산</h3><div class="infra">${infra}</div></section>` : "";
  const title = c.title ? `<div class="cp-title" title="${c.title.why}">칭호 · ${c.title.name}</div>` : "";
  const civDistricts = (c.districts_civ || []).length ? `<section class="cp-section"><h3>${ICON.factory} 구역</h3><div class="civd">${c.districts_civ.map((d) => `<div class="civd-row"><span class="civd-ico" data-k="${d.key}"></span><b>${d.name}</b><small>${d.why}</small></div>`).join("")}${c.title ? `<div class="civd-title">칭호 <b>${c.title.name}</b> · ${c.title.why}</div>` : ""}</div></section>` : "";
  const cit = citizens(c, cities);
  const citSec = `<section class="cp-section"><h3>${ICON.people} 시민 ${cit.total}명 <small>일자리 ${fmt(c.jobs_total)}개를 ${cit.total}명으로 줄여 그림</small></h3>
    <div class="pips">${cit.pips.map((g) => `<span class="pip${g === "other" ? " other" : ""}" style="background:${CITIZEN[g].color}" title="${CITIZEN[g].name}"></span>`).join("")}</div>
    <div class="cit-rows">${cit.rows.map((r) => `<div class="cit-row"><span class="dot" style="background:${CITIZEN[r.g].color}"></span><span>${CITIZEN[r.g].name}</span><span>${r.oneIn ? `${r.oneIn}명 중 1명` : "–"}</span><small class="${r.ratio >= 1.5 ? "hi" : r.ratio <= 0.67 ? "lo" : ""}">전국 ${r.natOneIn}명 중 1명</small></div>`).join("")}</div></section>`;
  // facts as label · value rows, grouped; the small line under a value is its rank and reference period
  const rk = (k) => (c.ranks?.[k] != null ? `${c.ranks[k]}위` : "");
  const pc1 = (v, d = 1) => (v * 100).toFixed(d) + "%", sg = (v) => (v > 0 ? "+" : "");
  const fact = (ok, label, value, key, note = "", sub = "") => (ok ? `<div><dt>${label}${sub ? `<small>${sub}</small>` : ""}</dt><dd>${value}<small>${[note, VT[key] != null ? VT[key] : ""].filter(Boolean).join(" · ")}</small></dd></div>` : "");
  const factSec = (id, head, rows) => (rows.join("") ? `<section class="cp-section" id="${id}"><h3>${head}</h3><dl class="facts">${rows.join("")}</dl></section>` : "");
  const ex = c.extinction_risk;
  const peopleSec = factSec("sec-people", `${ICON.people} 사람`, [
    fact(ex != null, "인구 재생산 지표", ex?.toFixed(2), "extinction_risk", ex == null ? "" : `구간 ${bandOf(lenses.find((l) => l.id === "extinction") || {}, ex)}`, "지방소멸위험지수 · 20~39세 여성 ÷ 65세 이상"),
    fact(c.pop_change_10y != null, "10년 인구 증감", sg(c.pop_change_10y) + pc1(c.pop_change_10y ?? 0), "pop_change_10y"),
    fact(c.tfr != null, "합계출산율", c.tfr?.toFixed(2) + "명", "tfr", rk("tfr")),
    fact(c.youth_net_migration_rate != null, "청년 순이동", sg(c.youth_net_migration_rate) + c.youth_net_migration_rate?.toFixed(1) + "‰", "youth_net_migration_rate", "", "20~34세, 천 명당"),
    fact(c.single_hh_share != null, "1인가구", pc1(c.single_hh_share ?? 0), "single_hh_share"),
    fact(c.elderly_alone_share != null, "독거노인 가구", pc1(c.elderly_alone_share ?? 0), "elderly_alone_share"),
    fact(c.foreign_share != null, "외국인 주민", pc1(c.foreign_share ?? 0), "foreign_share", rk("foreign_share")),
    fact(c.degree_share != null, "대졸 이상", pc1(c.degree_share ?? 0), "degree_share"),
  ]);
  const workSec = factSec("sec-work", `${lucide("wallet", UI.nacre)} 일과 집`, [
    fact(c.wage_avg_manwon != null, "평균 급여", fmt(c.wage_avg_manwon) + "만원", "wage_avg_manwon", rk("wage_avg_manwon")),
    fact(c.employment_rate != null, "고용률", c.employment_rate?.toFixed(1) + "%", "employment_rate", rk("employment_rate")),
    fact(c.workers_here != null, "일터 종사자", fmt(c.workers_here) + "명", "workers_here", "", `주민 한 명당 ${c.population ? (c.workers_here / c.population).toFixed(2) : "–"}`),
    fact(c.doctors_per_1000 != null, "의사", c.doctors_per_1000?.toFixed(2) + "명", "doctors_per_1000", rk("doctors_per_1000"), "인구 천 명당"),
    fact(c.apt_price_per_m2_manwon != null, "아파트값", fmt(c.apt_price_per_m2_manwon) + "만원/㎡", "apt_price_per_m2_manwon", rk("apt_price_per_m2_manwon")),
    fact(c.pir_years != null, "집값÷연봉", c.pir_years?.toFixed(1) + "년", "pir_years", rk("pir_years"), "전용 84㎡ ÷ 평균 급여"),
    fact(c.vacant_share != null, "빈집", pc1(c.vacant_share ?? 0), "vacant_share"),
    fact(c.land_forest != null, "산림", pc1(c.land_forest ?? 0, 0), "land_forest", "", c.land_farm != null ? `농지 ${pc1(c.land_farm, 0)}` : ""),
  ]);
  // trend sparklines from the timeline series
  const spark = (key, label, f) => {
    if (!TL) return "";
    const ys = T.years, vs = T.series[key][c.id].map((v, k) => (v == null ? null : [ys[k], v])).filter(Boolean);
    if (vs.length < 3) return "";
    const W2 = 150, H2 = 34, x0 = vs[0][0], x1 = vs.at(-1)[0];
    const lo = Math.min(...vs.map((v) => v[1])), hi = Math.max(...vs.map((v) => v[1]));
    const X = (x) => ((x - x0) / (x1 - x0 || 1)) * W2, Y = (y) => H2 - 3 - ((y - lo) / (hi - lo || 1)) * (H2 - 6);
    const d = vs.map(([x, y], k) => `${k ? "L" : "M"}${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join("");
    const first = vs[0][1], lastv = vs.at(-1)[1];
    return `<div class="spark"><div class="k">${label} <small>${vs[0][0]}→${vs.at(-1)[0]}</small></div>
      <svg viewBox="0 0 ${W2} ${H2}" preserveAspectRatio="none"><path d="${d}"/></svg>
      <div class="v">${f(first)} → <b>${f(lastv)}</b></div></div>`;
  };
  const trend = TL ? `<section class="cp-section" id="sec-trend"><h3>${ICON.growth} 추이</h3><div class="sparks">
    ${spark("pop", "인구", fmtKo)}${spark("old_share", "고령인구", (v) => (v * 100).toFixed(1) + "%")}
    ${spark("extinction", "인구 재생산 지표", (v) => v.toFixed(2))}${spark("grdp", "GRDP", fmtWon)}
    ${spark("production", "생산 종사자", fmtKo)}${spark("food", "경지면적", (v) => fmtKo(v) + " ha")}</div></section>` : "";
  const districts = c.districts.length ? `<section class="cp-section"><h3>구 <small>${c.districts.length}곳</small></h3><div class="districts">${c.districts.map((d) => `<span class="district">${d.name}<small>${fmtKo(d.population)}</small></span>`).join("")}</div></section>` : "";
  const kpi = (v, k, key) => `<div class="stat"><div class="v">${v}</div><div class="k">${k}${key ? vt(key) : ""}</div></div>`;
  return `<button type="button" class="sheet-grip" aria-label="패널 펼치기 · 접기"></button>
    <header class="cp-banner"><div class="cp-head">${LG.cityLogo(c, "cp-logo")}<div class="cp-id"><h2>${c.name}</h2>
      <div class="prov"><button type="button" class="prov-link" data-prov="${p.id}" title="${p.name} 시도 패널 열기">${p.name}</button>${p.capital === c.id ? " · 도내 최대 도시" : ""}</div>${title}</div>
      <div class="cp-size" title="도시 규모 ${citySize(c.population)} (인구 1천 명의 2배수 단계) · 인구 ${fmt(c.population)}명">${citySize(c.population)}<small>${fmtKo(c.population)}</small></div>
      <button type="button" class="cp-close icon-btn" aria-label="닫기">${lucide("x", "currentColor", 18)}</button></div>
    ${rankMedals(c, cities)}
    <div class="cp-actions">${Object.entries(CARD_FORMATS).map(([k, f]) => `<button type="button" class="ghost" data-card="${k}" title="${c.name} 순위 카드를 PNG로 저장">${lucide("image")}카드 ${f.label}</button>`).join("")}
      <button type="button" class="ghost" data-copy title="이 화면으로 오는 링크 복사">${lucide("link")}링크</button></div></header>
    <nav class="cp-nav" aria-label="패널 안에서 이동"></nav>
    <section class="cp-section" id="sec-top"><div class="stat-grid">
      ${kpi(fmt(c.population), `인구 · 전국 ${c.ranks.population}위`, "population")}
      ${kpi(fmt(c.density), `명/km² · ${c.ranks.density}위`, "density")}
      ${kpi(`${fmt(c.area_km2, 1)}<small>km²</small>`, "면적")}
      ${kpi(`${c.median_age}<small>세</small>`, `중위연령<span class="vt">고령 ${(c.old_share * 100).toFixed(1)}%${VT.median_age != null ? " · " + VT.median_age : ""}</span>`)}
      ${kpi(`${fmt(c.grdp_per_capita_manwon)}<small>만원</small>`, `1인당 GRDP · ${c.ranks.grdp_per_capita_manwon}위`, "grdp_per_capita_manwon")}
      ${kpi(c.growth == null ? "–" : (c.growth > 0 ? "+" : "") + (c.growth * 100).toFixed(1) + "%", `연평균 실질성장<span class="vt">${c.growth_from || ""}–${nation.vintage.grdp}</span>`)}
    </div></section>
    <section class="cp-section" id="sec-yield"><h3>산출</h3><div class="yield-rows">${yrows}</div></section>
    ${peopleSec}
    ${workSec}
    <section class="cp-section" id="sec-dong" hidden></section>
    ${civDistricts}
    ${tradeSec(c, cities, FL, ICON)}
    ${trend}
    ${citSec}
    ${industryLqSec(c, cities, { ICON, VT, vt })}
    <section class="cp-section" id="sec-jobs"><h3>업종별 종사자 <small>사업체 종사자 ${fmt(c.jobs_total)}명${vt("jobs_total")}</small></h3><div class="jobs">${jobRows}</div></section>
    ${LG.citySection(c)}
    ${infraSec}
    ${wonders}
    <section class="cp-section" id="sec-age"><h3>연령 구성${vt("age_hist")}</h3><div class="pyramid">${pyr}</div><div class="pyr-key"><span><i></i>64세 이하</span><span><i class="old"></i>65세 이상</span></div></section>
    ${districts}`;
}
