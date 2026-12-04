// The city panel's 시민 section: the workforce and the generations as rows of little people (usaciv's CITIZENS), each
// row twenty figures long, with the national mix as a thin bar underneath. Figures are inline SVG (no assets), one
// <svg> per row, so a panel costs two small elements however many cities are opened.
import { fmtKo } from "./numbers.js";
import { YIELD_COLORS, HEALTH_COLOR } from "./palettes.js";

const N = 20;                 // figures per row
const CELL = 14, FH = 30;     // viewBox units per figure (12 wide + gap), height
// industry names for the citizen groups of citypanel.js (keys match CITIZEN there)
const JOB_NAMES = { food: "농림어업", production: "제조·건설", gold: "상업·금융", science: "지식·IT·교육", culture: "문화·숙박음식", health: "보건·복지", other: "기타 서비스" };
// age groups over the 5-year bins of age_hist (0–4 … 100+); 15–19 is split 3:2 at 18
const AGES = [
  { k: "kid", name: "0–17세", color: YIELD_COLORS.science, bins: [[0, 1], [1, 1], [2, 1], [3, 0.6]] },
  { k: "young", name: "18–34세", color: HEALTH_COLOR, bins: [[3, 0.4], [4, 1], [5, 1], [6, 1]] },
  { k: "mid", name: "35–64세", color: YIELD_COLORS.gold, bins: [[7, 1], [8, 1], [9, 1], [10, 1], [11, 1], [12, 1]] },
  { k: "old", name: "65세 이상", color: YIELD_COLORS.food, bins: [[13, 1], [14, 1], [15, 1], [16, 1], [17, 1], [18, 1], [19, 1], [20, 1]] },
];
const HAIR = "#cdd6d2";

// one figure at x (viewBox units), standing on the baseline: head, shoulders-and-arms, two legs
function person(x, color, kind = "adult") {
  if (kind === "kid") { // smaller, rounder head
    return `<g transform="translate(${x + 1.5},11) scale(.75)" fill="${color}"><circle cx="6" cy="4.2" r="3.6"/><path d="M2.2 10.6q0-1.6 1.6-1.6h4.4q1.6 0 1.6 1.6V18H8.3v7.4a1 1 0 0 1-2 0V19h-.6v6.4a1 1 0 0 1-2 0V18H2.2z"/></g>`;
  }
  const body = `<circle cx="6" cy="4" r="3.3"/><path d="M1.6 10.2q0-1.9 1.9-1.9h5q1.9 0 1.9 1.9V19H8.7v9.2a1.1 1.1 0 0 1-2.2 0V20h-1v8.2a1.1 1.1 0 0 1-2.2 0V19H1.6z"/>`;
  if (kind === "old") { // grey hair, a little stoop, a cane
    return `<g transform="translate(${x},0)"><g fill="${color}" transform="rotate(5 6 28)">${body}</g><path d="M3.1 3.4a3.3 3.3 0 0 1 6.6-.6l-.2.8q-3-1.8-6.2.2z" fill="${HAIR}" transform="rotate(5 6 28)"/><path d="M11.8 18.2V29.6" stroke="${HAIR}" stroke-width="1.1" stroke-linecap="round"/><path d="M11.8 18.2q0-1.4-1.3-1.4" stroke="${HAIR}" stroke-width="1.1" fill="none" stroke-linecap="round"/></g>`;
  }
  return `<g transform="translate(${x},0)" fill="${color}">${body}</g>`;
}
const row = (figs, label) => `<svg class="pg-row" viewBox="0 0 ${N * CELL} ${FH}" role="img" aria-label="${label}">${figs.map((f, i) => person(i * CELL + 1, f.color, f.kind)).join("")}</svg>`;

// largest-remainder apportionment of N figures over the shares
function apportion(vals) {
  const tot = vals.reduce((a, b) => a + b, 0) || 1, raw = vals.map((v) => (v / tot) * N), n = raw.map(Math.floor);
  let left = N - n.reduce((a, b) => a + b, 0);
  raw.map((r, k) => [r - n[k], k]).sort((a, b) => b[0] - a[0]).forEach(([, k]) => { if (left > 0) { n[k]++; left--; } });
  return n;
}
const pct = (v) => (v >= 0.095 ? Math.round(v * 100) : v >= 0.005 ? (v * 100).toFixed(1).replace(/\.0$/, "") : v > 0 ? "<0.5" : "0") + "%";
const natBar = (parts) => `<div class="pg-nat"><span>전국</span><div class="pg-bar">${parts.filter((p) => p.nat > 0).map((p) => `<i style="width:${(p.nat * 100).toFixed(2)}%;background:${p.color}" title="${p.name} 전국 ${pct(p.nat)}"></i>`).join("")}</div></div>`;
const legend = (parts) => `<div class="pg-key">${parts.map((p) => {
  const r = p.nat ? p.share / p.nat : 1;
  return `<span title="${p.name}: 이 도시 ${pct(p.share)}, 전국 ${pct(p.nat)}${p.tip ? ` · ${p.tip}` : ""}"><i style="background:${p.color}"></i>${p.name} <b>${pct(p.share)}</b><small class="${r >= 1.5 ? "hi" : r <= 0.67 ? "lo" : ""}">전국 ${pct(p.nat)}</small></span>`;
}).join("")}</div>`;

// national sums, once per city list
const NAT = new WeakMap();
function national(cities, groupOf) {
  let r = NAT.get(cities);
  if (!r) {
    const jobs = {}, age = new Array(21).fill(0);
    for (const c of cities) {
      for (const [ind, v] of Object.entries(c.jobs || {})) jobs[groupOf(ind)] = (jobs[groupOf(ind)] || 0) + v;
      (c.age_hist || []).forEach((v, k) => { age[k] += v || 0; });
    }
    NAT.set(cities, (r = { jobs, jobsTotal: Object.values(jobs).reduce((a, b) => a + b, 0) || 1, age, ageTotal: age.reduce((a, b) => a + b, 0) || 1 }));
  }
  return r;
}
const ageSums = (hist) => AGES.map((a) => a.bins.reduce((s, [k, f]) => s + (hist[k] || 0) * f, 0));
const sig2 = (n) => { const e = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1); return Math.round(n / e) * e; }; // 1,387 → 1,400
const each = (n) => `한 명 ≈ ${fmtKo(sig2(n))}명`;

// c: the city; CITIZEN: { key: { name, inds, color } }; groupOf(industry) → key
export function citizensHtml(c, { cities, CITIZEN, groupOf, icon = "" }) {
  const nat = national(cities, groupOf), keys = Object.keys(CITIZEN);
  const g = {};
  for (const [ind, v] of Object.entries(c.jobs || {})) g[groupOf(ind)] = (g[groupOf(ind)] || 0) + v;
  const jt = keys.reduce((s, k) => s + (g[k] || 0), 0);
  let jobs = "";
  if (jt > 0) {
    const n = apportion(keys.map((k) => g[k] || 0));
    const figs = keys.flatMap((k, j) => Array(n[j]).fill({ color: CITIZEN[k].color }));
    const parts = keys.map((k) => ({ name: JOB_NAMES[k] || CITIZEN[k].name, color: CITIZEN[k].color, share: (g[k] || 0) / jt, nat: (nat.jobs[k] || 0) / nat.jobsTotal, tip: CITIZEN[k].name }));
    jobs = `<div class="pg-block"><h4>일자리 <small>업종별 사업체 종사자</small></h4>${row(figs, `일자리 ${fmtKo(jt)}개를 ${N}명으로: ${parts.filter((p) => p.share).map((p) => `${p.name} ${pct(p.share)}`).join(", ")}`)}
      ${natBar(parts)}<p class="pg-note">${each(jt / N)} · 모두 ${fmtKo(jt)}명</p>${legend(parts.filter((p) => p.share > 0 || p.nat > 0.02))}</div>`;
  }
  let gens = "";
  const as = ageSums(c.age_hist || []), at = as.reduce((a, b) => a + b, 0);
  if (at > 0) {
    const n = apportion(as), na = ageSums(nat.age);
    const figs = AGES.flatMap((a, j) => Array(n[j]).fill({ color: a.color, kind: a.k === "kid" ? "kid" : a.k === "old" ? "old" : "adult" }));
    const parts = AGES.map((a, j) => ({ name: a.name, color: a.color, share: as[j] / at, nat: na[j] / nat.ageTotal }));
    gens = `<div class="pg-block"><h4>세대 <small>연령별 주민등록인구</small></h4>${row(figs, `주민 ${fmtKo(at)}명을 ${N}명으로: ${parts.map((p) => `${p.name} ${pct(p.share)}`).join(", ")}`)}
      ${natBar(parts)}<p class="pg-note">${each(at / N)} · 모두 ${fmtKo(at)}명${c.median_age != null ? ` · 중위연령 ${c.median_age}세` : ""}</p>${legend(parts)}</div>`;
  }
  if (!jobs && !gens) return "";
  return `<section class="cp-section" id="sec-citizens"><h3>${icon} 시민 <small>한 줄에 ${N}명</small></h3>${jobs}${gens}</section>`;
}
