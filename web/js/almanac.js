// 연감 (almanac): which source feeds which lens, plus notes on boundaries and method. Built from data/sources.json and the
// lens → source-id map below; a lens may also carry its own `sources: [ids]` (catalog lenses do).
const LENS_SOURCES = {
  terrain: ["dem", "admdong", "sgis_grid"], political: ["admdong"],
  density: ["pop", "sgis_grid", "admdong"], median_age: ["pop"], old_share: ["pop"], young_share: ["pop"], extinction: ["pop"],
  food: ["farm"], production: ["jobs", "sgis"], gold: ["grdp", "sgis"], science: ["jobs", "sgis"], culture: ["jobs", "sgis"],
  gdp_pc: ["grdp", "pop"], growth: ["grdp"], pop_change: ["trend"],
  heritage: ["heritage"], faith: ["osm"], university: ["osm"], elev: ["dem"], relief: ["dem"],
  wage: ["wage"], degree: ["edu"], housing: ["rtms"], forest: ["landuse"], farmland: ["landuse"], urban: ["landuse"],
  disaster: ["disaster"], wildfire: ["wildfire"], temp: ["climate"], precip: ["climate"],
  tfr: ["tfr", "births"], single_hh: ["single_hh"], elderly_alone: ["elderly_alone"], foreign: ["foreign"], youth_migration: ["youth_migration"],
  doctors: ["doctors"], employment: ["employment"], pir: ["pir", "rtms", "wage"], vacant: ["vacant"], bi_price_tfr: ["rtms", "tfr"],
  jobs_density: ["sgis"], day_night: ["sgis", "sgis_grid"], urbanisation: ["sgis_grid"],
  t_density: ["pop", "trend"], t_median_age: ["pop"], t_old: ["pop"], t_extinction: ["pop"], t_grdp: ["grdp"], t_gdppc: ["grdp", "pop"],
  t_production: ["jobs"], t_science: ["jobs"], t_culture: ["jobs"], t_food: ["farm"],
};
// 시도 값: how each city field was rolled up to its province (data/agg_methods.json, written by build.py)
const WEIGHT_NAME = { population: "인구", apt_trades: "아파트 거래 건수", grdp_eok: "GRDP", land_area_km2: "면적", wage_workers: "급여 신고 인원" };
const REBUILT = {
  density: "인구 합계 ÷ 면적 합계", grdp_per_capita_manwon: "GRDP 합계 ÷ 인구 합계", median_age: "5세 연령별 인구를 합쳐 다시 구한 중위연령",
  old_share: "65세 이상 인구 합계 ÷ 인구 합계", young_share: "0~14세 인구 합계 ÷ 인구 합계", extinction_risk: "시군구 지수를 65세 이상 인구로 가중평균 (20~39세 여성 ÷ 65세 이상과 같다)",
  pop_change_10y: "시군구별 10년 전 인구를 되살려 합친 뒤 다시 계산", tfr: "출생아 수 합계 ÷ 시군구별 (출생아 수 ÷ 출산율)의 합", pir_years: "시도 아파트값 × 84㎡ ÷ 시도 평균 급여",
};
export const aggHowShort = (key, m) => (!m ? "" : m === "sum" ? "시군구 값을 더했다" : m.startsWith("mean weighted by ") ? `시군구 값을 ${WEIGHT_NAME[m.slice(17)] || m.slice(17)}(으)로 가중평균했다` : `${REBUILT[key] || "시도 합계로 다시 계산"}`);
export const aggHow = (key, m) => { const t = aggHowShort(key, m); return t ? (/했다$/.test(t) ? `시도 값은 ${t}.` : `시도 값 = ${t}.`) : ""; };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
// KOSIS table id (DT_…, TX_…) from the org text or the link
const tableId = (s) => (`${s.org || ""} ${s.url || ""}`.match(/\b(?:DT|TX|INH)_[A-Z0-9_]+/) || [""])[0];

export function initAlmanac({ dialog, sources, lenses, W, provinces, methods = {}, site = {} }) {
  const byId = Object.fromEntries(sources.map((s) => [s.id, s]));
  const of = (L) => [...new Set(L.sources || LENS_SOURCES[L.id] || [])].map((id) => byId[id]).filter(Boolean);
  const link = (s) => (s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>` : esc(s.name));
  const groups = [...new Set(lenses.map((l) => l.group))];
  const rows = groups.map((g) => `<tr class="alm-group"><th colspan="5" scope="colgroup">${esc(g)}</th></tr>` + lenses.filter((l) => l.group === g).map((L) => {
    const ss = of(L);
    if (!ss.length) return `<tr id="alm-${L.id}"><th scope="row">${esc(L.name)}</th><td colspan="4" class="muted">${L.catalog && L.note ? esc(L.note) : "출처 표에 아직 없다. 주제 설명을 참고."}</td></tr>`;
    return ss.map((s, k) => `<tr${k ? "" : ` id="alm-${L.id}"`} data-lens="${L.id}">${k ? "" : `<th scope="row" rowspan="${ss.length}">${esc(L.name)}</th>`}
      <td>${link(s)}</td><td>${esc(s.org)}</td><td class="mono">${tableId(s) || "–"}</td><td>${esc(s.vintage ?? "–")}</td></tr>`).join("");
  }).join("")).join("");
  const landCells = W.cells ? W.cells.length : 0;
  const km = (W.R / 1000).toLocaleString("ko-KR");
  const NOTES = [
    ["1 km 육각 칸", `지도는 반지름 ${km} km 정육각형 격자다. 한 칸은 약 ${W.hex_km2.toFixed(1)} km²이고 육지는 ${landCells.toLocaleString("ko-KR")}칸이다. 칸마다 행정동 경계에 따라 한 도시와 시도에 속한다. ${byId.sgis_grid ? "인구는 통계청 SGIS 1 km 격자 인구에 맞춰 칸에 놓았고, 생산·금·과학·문화 산출은 일터(사업체 종사자)가 있는 칸에 놓았다." : "행정동 단위 값은 면적 비율로 칸에 나눴다."} 시·군·구 단위로만 나오는 통계는 그 도시의 모든 칸이 같은 값이다.`],
    ["도시의 단위", `특별시·광역시의 자치구와 시·군이 각각 한 도시다(모두 ${provinces.reduce((a, p) => a + p.cities.length, 0)}곳). 수원·청주 같은 시의 일반구는 시에 합쳤다. 지도를 멀리서 보면 특별시·광역시의 자치구는 한 깃발로 묶여 보인다.`],
    ["전남광주통합특별시", `광주광역시와 전라남도는 하나의 시도(전남광주통합특별시)로 묶었다. 그래서 시도는 ${provinces.length}개다. 옛 광주광역시·전라남도 기준으로 나온 통계도 통합 시도로 다시 묶었다.`],
    ["인천 2026년 개편", "2026년 7월 인천 중구·동구는 제물포구·영종구로, 서구는 서해구·검단구로 나뉘었다. 옛 구 기준으로만 나온 통계는 새 구의 주민등록인구 비율로 나눴고(근사값), 출산율·고용률처럼 비율로 나오는 통계는 옛 구의 값을 가중평균했다."],
    ["사라진 시·군", "마산시·진해시는 창원시에, 청원군은 청주시에, 연기군은 세종특별자치시에, 당진군·여주군은 당진시·여주시에 합쳤다. 시간 여행 주제의 옛 연도 값도 지금 경계로 다시 묶은 것이다."],
    ["비교 단위", `값이 있는 주제는 시도 ${provinces.length}곳, 시군구, 칸 가운데 한 단위로 본다. ‘자동’은 전국이 보이면 시도, 확대하면 시군구, 더 확대하면 칸(칸 단위 자료가 있는 주제)으로 바꾼다. 시도 값은 시군구 값을 그냥 평균하지 않는다: 수는 더하고, 비율은 분자와 분모를 합쳐 다시 계산하거나 인구 같은 가중치로 평균한다(아래 표). 칸 단위 주제를 시도·시군구로 볼 때는 인구밀도 = 인구 ÷ 면적, 일자리 밀도 = 일터 종사자 ÷ 면적, 낮과 밤 = 일터 종사자 ÷ 주민, 산출 = 합계 ÷ 면적, 국가유산·대학 = 합계, 고도·기복·기온·강수 = 칸 값의 평균을 쓴다. 시도 단위의 색 범위는 가장 낮은 시도에서 가장 높은 시도까지다.`],
    ["인구 재생산 지표의 한계", "‘인구 재생산 지표’는 한국고용정보원이 쓰는 지방소멸위험지수 산식(20~39세 여성 인구 ÷ 65세 이상 인구)을 그대로 계산한 값이다. 두 연령층의 비율만 보므로 이주, 출산·정착 정책의 효과, 일자리와 생활 여건은 담지 않는다. 인구가 적은 읍·면·동이나 작은 군일수록 몇십 명의 전입·전출로 값이 크게 움직인다. 0.5나 0.2 같은 구간은 지수를 읽는 눈금일 뿐 그 지역의 앞날을 단정하는 판정이 아니다.", "extinction"],
    ...(site.logo_note ? [["로고", site.logo_note]] : []),
    ...(site.disclaimer || site.not_affiliated ? [["이 지도에 대해", [site.disclaimer, site.license_note, site.not_affiliated].filter(Boolean).join(" ")]] : []),
    ["읽는 법", "색 범위는 대체로 전체 도시의 2~98% 구간에 맞췄다. 범례의 막대그래프는 그 주제 값의 분포이고, 막대를 가리키거나 끌면 그 범위의 칸만 남는다. 일터 기준 통계(생산·GRDP)와 사는 곳 기준 통계(인구·급여)는 같은 도시에서도 크게 다를 수 있다."],
  ];
  dialog.querySelector(".alm-body").innerHTML = `
    <h3>주제별 출처</h3>
    <div class="alm-scroll"><table class="alm-table"><thead><tr><th>주제</th><th>자료</th><th>기관</th><th>통계표</th><th>시점</th></tr></thead><tbody>${rows}</tbody></table></div>
    <h3>경계와 방법</h3>
    <dl class="alm-notes">${NOTES.map(([t, d, id]) => `<div${id ? ` id="alm-note-${id}"` : ""}><dt>${t}</dt><dd>${d}</dd></div>`).join("")}</dl>
    ${(() => { // 시도 값을 만든 방법: one row per lens that reads a city field
      const rows = lenses.filter((L) => L.city && methods[L.city]).map((L) => `<tr><th scope="row">${esc(L.name)}</th><td>${esc(aggHowShort(L.city, methods[L.city]))}</td></tr>`).join("");
      return rows ? `<h3 id="alm-agg">시도 값은 이렇게 계산했다</h3><div class="alm-scroll"><table class="alm-table"><thead><tr><th>주제</th><th>시군구 값 → 시도 값</th></tr></thead><tbody>${rows}</tbody></table></div>` : "";
    })()}
    <h3>모든 출처</h3>`;
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
  function open(lensId) {
    if (!dialog.open) dialog.showModal();
    dialog.querySelectorAll(".hl").forEach((n) => n.classList.remove("hl"));
    const row = lensId && (dialog.querySelector(`#alm-${CSS.escape(lensId)}`) || dialog.querySelector(`#alm-note-${CSS.escape(String(lensId).replace(/^note:/, ""))}`));
    if (row) {
      row.classList.add("hl"); dialog.querySelectorAll(`tr[data-lens="${CSS.escape(lensId)}"]`).forEach((n) => n.classList.add("hl"));
      row.scrollIntoView({ block: "center" });
    } else dialog.scrollTop = 0;
  }
  return {
    open,
    // one-line credit for captions: "통계청 인구동향조사 (2025)"
    // agencies behind a set of source ids, figures first; map furniture (boundaries, elevation) only if nothing else
    creditIds(ids, max = 5) {
      const BASE = new Set(["admdong", "dem", "sgis_grid", "osm", "lucide"]), seen = new Set(), out = [];
      const list = [...new Set(ids)].filter((id) => byId[id]);
      for (const id of [...list.filter((x) => !BASE.has(x)), ...(list.some((x) => !BASE.has(x)) ? [] : list)]) {
        const org = String(byId[id].org).split(/[ ·(/]/)[0].trim();
        if (org && !seen.has(org)) { seen.add(org); out.push(org); }
      }
      return out.slice(0, max).join(" · ");
    },
    sourceIds: (L) => L.sources || LENS_SOURCES[L.id] || [],
    credit(L) { const ss = of(L); return [...new Set(ss.map((s) => `${s.org}${s.vintage != null ? ` (${s.vintage})` : ""}`))].slice(0, 2).join(" · "); },
  };
}
