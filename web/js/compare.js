// 비교: up to four 시군구 side by side. A city panel button puts a city in (or takes it out), a tray under the top
// bar lists what is in, and the dialog sets them out as one row per figure: the value, a bar against the largest of
// the row, and the city's place among all 230. The list is part of the link (k=11680,26350).
import { lucide } from "./icons.js";
import { fmt, fmtYield } from "./numbers.js";

export const MAX = 4;
const pct = (v) => (v * 100).toFixed(1) + "%";
const signedPct = (v) => (v > 0 ? "+" : "") + pct(v);
// [label, value of a city, format]: rows with no value for any of the cities are left out
const ROWS = (YIELDS) => [
  ["인구", (c) => c.population, (v) => fmt(v) + "명"],
  ["인구밀도", (c) => c.density, (v) => fmt(v) + "명/km²"],
  ["면적", (c) => c.area_km2, (v) => fmt(v, 1) + "km²"],
  ["10년 인구 증감", (c) => c.pop_change_10y, signedPct],
  ["중위연령", (c) => c.median_age, (v) => v.toFixed(1) + "세"],
  ["고령인구 (65세 이상)", (c) => c.old_share, pct],
  ["합계출산율", (c) => c.tfr, (v) => v.toFixed(2) + "명"],
  ["인구 재생산 지표", (c) => c.extinction_risk, (v) => v.toFixed(2)],
  ["1인가구", (c) => c.single_hh_share, pct],
  ["대졸 이상", (c) => c.degree_share, pct],
  ["1인당 GRDP", (c) => c.grdp_per_capita_manwon, (v) => fmt(v) + "만원"],
  ["연평균 실질성장", (c) => c.growth, signedPct],
  ["평균 급여", (c) => c.wage_avg_manwon, (v) => fmt(v) + "만원"],
  ["고용률", (c) => c.employment_rate, (v) => v.toFixed(1) + "%"],
  ["아파트값", (c) => c.apt_price_per_m2_manwon, (v) => fmt(v) + "만원/㎡"],
  ["집값÷연봉", (c) => c.pir_years, (v) => v.toFixed(1) + "년"],
  ["의사 (천 명당)", (c) => c.doctors_per_1000, (v) => v.toFixed(2) + "명"],
  ...Object.entries(YIELDS).map(([k, Y]) => [`${Y.name} · ${Y.what.split("(")[0].trim()}`, (c) => c.yields?.[k], (v) => fmtYield(k, v)]),
];
const num = (v) => v != null && !Number.isNaN(v);

export function initCompare({ cities, YIELDS, provName, dialog, tray, flyTo, onChange }) {
  const byId = new Map(cities.map((c) => [String(c.id), c]));
  const rows = ROWS(YIELDS);
  let list = [];
  const has = (c) => list.includes(c);
  function changed() { renderTray(); for (const b of buttons) b.sync(); if (dialog.open) renderDialog(); onChange?.(); }
  function toggle(c) {
    if (has(c)) list = list.filter((x) => x !== c);
    else if (list.length < MAX) list = [...list, c];
    changed();
  }
  // from a link: ids in order, unknown ones dropped
  function set(ids) {
    const next = (ids || []).map((id) => byId.get(String(id))).filter(Boolean).filter((c, k, a) => a.indexOf(c) === k).slice(0, MAX);
    if (next.length === list.length && next.every((c, k) => c === list[k])) return false;
    list = next; changed();
    return true;
  }

  function renderTray() {
    tray.hidden = !list.length;
    if (!list.length) { tray.innerHTML = ""; return; }
    tray.innerHTML = `<span class="ct-k">비교</span>${list.map((c) => `<span class="ct-chip">${c.name}<button type="button" data-out="${c.id}" aria-label="${c.name} 빼기">${lucide("x", "currentColor", 12)}</button></span>`).join("")}
      <button type="button" class="ct-go" data-open ${list.length < 2 ? "disabled" : ""}>${list.length < 2 ? "한 곳 더 담기" : `${list.length}곳 비교`}</button>`;
  }
  tray.addEventListener("click", (e) => {
    const out = e.target.closest("[data-out]");
    if (out) { toggle(byId.get(out.dataset.out)); return; }
    if (e.target.closest("[data-open]")) open();
  });

  function renderDialog() {
    const body = dialog.querySelector(".dlg-body");
    if (list.length < 2) { body.innerHTML = `<p class="dlg-lede">도시 패널의 '비교에 담기'로 두 곳 이상 담으면 여기서 나란히 본다.</p>`; return; }
    const head = list.map((c) => `<th scope="col"><div class="cmp-h"><div><button type="button" class="cmp-city" data-go="${c.id}" title="지도에서 ${c.name} 보기">${c.name}</button><small>${provName(c)}</small></div>
      <button type="button" class="icon-btn cmp-out" data-out="${c.id}" aria-label="${c.name} 빼기">${lucide("x", "currentColor", 14)}</button></div></th>`).join("");
    const trs = rows.map(([label, val, f]) => {
      const vs = list.map(val);
      if (!vs.some(num)) return "";
      const all = cities.map(val).filter(num);
      // bars run from the row's smallest value (or 0) to its largest, so a negative change reads as the shorter bar
      const got = vs.filter(num), top = Math.max(...got), lo = Math.min(0, ...got), span = top - lo || 1;
      const cells = vs.map((v) => {
        if (!num(v)) return `<td class="na">자료 없음</td>`;
        const rank = 1 + all.filter((x) => x > v).length;
        return `<td${v === top ? ' class="top"' : ""}><b>${f(v)}</b><i class="cmp-bar" style="width:${((100 * (v - lo)) / span).toFixed(1)}%"></i><small>${rank}위 / ${all.length}</small></td>`;
      }).join("");
      return `<tr><th scope="row">${label}</th>${cells}</tr>`;
    }).join("");
    body.innerHTML = `<p class="dlg-lede">순위는 시군구 ${cities.length}곳 가운데 큰 값부터 센 자리다. 가장 큰 값을 굵게 칠했다.</p>
      <div class="cmp-scroll"><table class="cmp-table"><thead><tr><td></td>${head}</tr></thead><tbody>${trs}</tbody></table></div>`;
  }
  dialog.addEventListener("click", (e) => {
    const out = e.target.closest("[data-out]");
    if (out) { toggle(byId.get(out.dataset.out)); return; }
    const go = e.target.closest("[data-go]");
    if (go) { dialog.close(); flyTo(byId.get(go.dataset.go)); }
  });
  function open() { renderDialog(); if (!dialog.open) dialog.showModal(); }

  // the city panel's button for c; it keeps its own label in step with the list
  const buttons = new Set();
  function buttonFor(c) {
    // the panel is rebuilt for every city opened: forget the buttons of the panels already replaced, or each one would
    // keep its whole detached panel (hundreds of nodes and their handlers) alive for the rest of the visit
    for (const x of buttons) if (!x.isConnected) buttons.delete(x);
    const b = document.createElement("button");
    b.type = "button"; b.className = "ghost"; b.dataset.compare = c.id;
    const paint = () => {
      const inn = has(c), full = !inn && list.length >= MAX;
      b.innerHTML = `${lucide(inn ? "check" : "columns-3")}${inn ? "비교에 담음" : "비교에 담기"}`;
      b.setAttribute("aria-pressed", String(inn)); b.disabled = full;
      b.title = full ? `비교는 ${MAX}곳까지` : inn ? "비교에서 빼기" : `${c.name}을(를) 비교에 담기 (${MAX}곳까지)`;
    };
    b.sync = () => { if (b.isConnected) paint(); else buttons.delete(b); }; // (a panel that was replaced drops its button)
    b.onclick = () => toggle(c);
    buttons.add(b); paint();
    return b;
  }

  renderTray();
  return { has, toggle, set, open, buttonFor, ids: () => list.map((c) => c.id), get size() { return list.length; } };
}
