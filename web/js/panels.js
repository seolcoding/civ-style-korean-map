// Advisors (data-driven observations) and the city explorer table.
import { matcher } from "./search.js";
import { fmt, fmtWon, shortName } from "./numbers.js";
import { neutral } from "./words.js";
import { UI, YIELD_COLORS, inkOn } from "./palettes.js";
import { lucide } from "./icons.js";
export function initPanels({ cities, provinces, nation, LY, flyTo, PROV_COLORS, openProvince, extraCols = [] }) {
  const prov = Object.fromEntries(provinces.map((p) => [p.id, p]));
  const by = (f, dir = -1) => [...cities].filter((c) => f(c) != null).sort((a, b) => dir * (f(a) - f(b)));
  const link = (c) => `<a href="#" data-city="${c.id}">${c.name}</a>`;
  const pct = (v, d = 1) => (v * 100).toFixed(d) + "%";
  const sum = (f, arr = cities) => arr.reduce((s, c) => s + (f(c) || 0), 0);

  const capital = cities.filter((c) => ["11", "28", "41"].includes(c.province));
  const capShare = sum((c) => c.population, capital) / nation.population;
  const capGdp = sum((c) => c.yields.gold, capital) / sum((c) => c.yields.gold);
  const old40 = cities.filter((c) => c.old_share >= 0.4);
  const oldest = by((c) => c.median_age), youngest = by((c) => c.median_age, 1);
  const gdppc = by((c) => c.grdp_per_capita_manwon), growth = by((c) => c.growth);
  const sciPc = by((c) => c.yields.science / c.population);
  const unis = by((c) => c.universities.length);
  const her = by((c) => c.heritage_total);
  const power = by((c) => c.power_mw);
  const nuclearCities = cities.filter((c) => c.power.some((p) => p.source === "nuclear"));
  const powerTotal = sum((c) => c.power_mw);
  const nukeMw = sum((c) => c.power.filter((p) => p.source === "nuclear").reduce((s, p) => s + p.mw, 0));
  const wondersByProv = {};
  for (const c of cities) for (const w of c.wonders) wondersByProv[c.province] = (wondersByProv[c.province] || 0) + 1;
  const topWonderProv = Object.entries(wondersByProv).sort((a, b) => b[1] - a[1])[0];
  const foodTop = by((c) => c.yields.food);
  const foodSelf = sum((c) => c.yields.food, cities.filter((c) => ["44", "12", "52", "47"].includes(c.province))) / nation.food;
  const faith = { c: sum((c) => c.faith.christian), b: sum((c) => c.faith.buddhist) };
  const churchy = by((c) => (c.faith.christian + c.faith.buddhist >= 20 ? c.faith.christian / (c.faith.christian + c.faith.buddhist) : null));

  const risky = cities.filter((c) => c.extinction_risk != null && c.extinction_risk < 0.2);
  const shrink = by((c) => c.pop_change_10y, 1), grow = by((c) => c.pop_change_10y);
  const titled = {};
  for (const c of cities) if (c.title) (titled[c.title.name] ||= []).push(c);
  const mfgTitles = Object.entries(titled).filter(([k]) => !["관광 도시", "곡창", "지식 도시"].includes(k)).sort((a, b) => b[1].length - a[1].length);
  const ADVISORS = [
    { name: "내정", role: "인구와 정착지", color: UI.nacre, notes: [
      `수도권(서울·인천·경기)에 국민의 <b>${pct(capShare)}</b>가 살고, 나라 생산의 <b>${pct(capGdp)}</b>가 나옵니다.`,
      `65세 이상이 40%를 넘는 도시가 <b>${old40.length}곳</b>입니다. 가장 나이 든 곳은 ${link(oldest[0])}(중위 ${oldest[0].median_age}세), ${link(oldest[1])}, ${link(oldest[2])}.`,
      `인구 재생산 지표(지방소멸위험지수)가 0.2 미만인 도시가 <b>${risky.length}곳</b>입니다. 10년 새 인구가 가장 많이 준 곳은 ${link(shrink[0])}(${pct(shrink[0].pop_change_10y)}), ${link(shrink[1])}, ${link(shrink[2])}이고, 가장 많이 는 곳은 ${link(grow[0])}(+${pct(grow[0].pop_change_10y)}), ${link(grow[1])}, ${link(grow[2])}입니다.`,
      `가장 젊은 도시는 ${link(youngest[0])}(중위 ${youngest[0].median_age}세)와 ${link(youngest[1])}, ${link(youngest[2])}입니다.`,
    ] },
    { name: "경제", role: "금과 생산", color: YIELD_COLORS.gold, notes: [
      ...(cities.some((c) => c.wage_avg_manwon) ? [`평균 급여가 가장 높은 곳은 ${link(by((c) => c.wage_avg_manwon)[0])}(${fmt(by((c) => c.wage_avg_manwon)[0].wage_avg_manwon)}만원), ${link(by((c) => c.wage_avg_manwon)[1])}, ${link(by((c) => c.wage_avg_manwon)[2])}입니다. 아파트 ㎡당 값은 ${link(by((c) => c.apt_price_per_m2_manwon)[0])}가 가장 비쌉니다.`] : []),
      `나라 전체 GRDP는 <b>${fmtWon(nation.gold)}</b>(${nation.vintage.grdp})입니다. 1인당으로는 ${link(gdppc[0])}(${fmt(gdppc[0].grdp_per_capita_manwon)}만원)와 ${link(gdppc[1])}, ${link(gdppc[2])}가 앞섭니다.`,
      `실질 성장이 가장 빠른 곳은 ${link(growth[0])}(연 ${pct(growth[0].growth)}), ${link(growth[1])}, ${link(growth[2])}입니다. 성장률이 가장 낮은 곳은 ${link(growth.at(-1))}(${pct(growth.at(-1).growth)}).`,
      `100MW 이상 발전소 용량의 ${pct(nukeMw / powerTotal)}가 원전입니다. 원전은 ${nuclearCities.map(link).join(", ")}에 있습니다. 가장 큰 발전 도시는 ${link(power[0])}(${fmt(power[0].power_mw)} MW).`,
    ] },
    { name: "산업", role: "도시 칭호", color: YIELD_COLORS.production, notes: mfgTitles.slice(0, 5).map(([k, cs]) => `<b>${k}</b> ${cs.length}곳: ${cs.sort((a, b) => b.population - a.population).slice(0, 5).map(link).join(", ")}`)
      .concat([`칭호는 광업·제조업조사(10인 이상) 중분류 종사자가 일자리의 5% 이상이고 전국 비중의 2배를 넘을 때 붙습니다.`]) },
    { name: "과학", role: "대학과 연구", color: YIELD_COLORS.science, notes: [
      `정보통신·전문과학·교육 종사자 비중이 가장 높은 곳은 ${link(sciPc[0])}, ${link(sciPc[1])}, ${link(sciPc[2])}입니다.`,
      `대학 캠퍼스가 가장 많은 도시는 ${link(unis[0])}(${unis[0].universities.length}곳), ${link(unis[1])}, ${link(unis[2])}입니다.`,
    ] },
    { name: "문화", role: "유산과 신앙", color: YIELD_COLORS.culture, notes: [
      `세계유산 ${LY.wonders.length}곳 중 ${topWonderProv[1]}곳이 ${prov[topWonderProv[0]].name}에 있습니다.`,
      `탐방객이 가장 많은 국립공원은 ${[...LY.parks].filter((p) => p.visitors).sort((a, b) => b.visitors - a.visitors).slice(0, 3).map((p) => `${p.name.replace(" 국립공원", "")}(${Math.round(p.visitors / 1e4)}만 명)`).join(", ")}입니다.`,
      `국가지정 유산이 가장 많은 도시는 ${link(her[0])}(${her[0].heritage_total}건), ${link(her[1])}, ${link(her[2])}입니다.`,
      `지도에 등록된 종교시설은 교회 ${fmt(faith.c)}곳, 절 ${fmt(faith.b)}곳입니다. 교회 비율이 가장 높은 곳은 ${link(churchy[0])}, 절이 가장 많은 쪽은 ${link(churchy.at(-1))}입니다.`,
    ] },
    { name: "농정", role: "식량", color: YIELD_COLORS.food, notes: [
      `경지가 가장 넓은 도시는 ${link(foodTop[0])}(${fmt(foodTop[0].yields.food)} ha), ${link(foodTop[1])}, ${link(foodTop[2])}입니다.`,
      `충남·전남광주·전북·경북 네 곳이 나라 경지의 <b>${pct(foodSelf)}</b>를 갖고 있습니다.`,
    ] },
  ];

  const adv = document.getElementById("advisors-dialog");
  adv.querySelector(".body").innerHTML = ADVISORS.map((a) => `
    <section class="advisor" style="--adv:${a.color};--adv-ink:${inkOn(a.color)}"><header><span class="adv-seal">${a.name[0]}</span><div><b>${a.name}</b><small>${a.role}</small></div></header>
    <ul>${a.notes.map((n) => `<li>${neutral(n)}</li>`).join("")}</ul></section>`).join("");

  // ---- explorer ----
  const COLS = [
    ["name", "도시", (c) => c.name, "text"],
    ["prov", "시도", (c) => prov[c.province].short, "text"],
    ["population", "인구", (c) => c.population],
    ["density", "밀도", (c) => c.density],
    ["median_age", "중위연령", (c) => c.median_age, "age"],
    ["gold", "GRDP", (c) => c.yields.gold, "won"],
    ["gdppc", "1인당(만원)", (c) => c.grdp_per_capita_manwon],
    ["growth", "성장", (c) => c.growth, "pct"],
    ["food", "경지(ha)", (c) => c.yields.food],
    ["production", "생산", (c) => c.yields.production],
    ["science", "과학", (c) => c.yields.science],
    ["culture", "문화", (c) => c.yields.culture],
    ["heritage", "유산", (c) => c.heritage_total],
    ["extinction", "재생산 지표", (c) => c.extinction_risk, "ratio"],
    ["popchg", "10년 인구", (c) => c.pop_change_10y, "pct"],
    ["wage", "급여(만원)", (c) => c.wage_avg_manwon],
    ["apt", "아파트(만원/㎡)", (c) => c.apt_price_per_m2_manwon],
    ["degree", "대졸", (c) => c.degree_share, "share"],
    ["forest", "산림", (c) => c.land_forest, "share"],
    ["old", "고령", (c) => c.old_share, "share"],
    ["disaster", "재해(억원)", (c) => c.disaster_damage_eokwon],
    ["workers", "일터 종사자", (c) => c.workers_here],
    ["jobratio", "직주비", (c) => (c.workers_here != null && c.population ? c.workers_here / c.population : null), "ratio"],
    ["tfr", "출산율", (c) => c.tfr, "ratio"],
    ["single_hh", "1인가구", (c) => c.single_hh_share, "share"],
    ["elderly_alone", "독거노인", (c) => c.elderly_alone_share, "share"],
    ["foreign", "외국인", (c) => c.foreign_share, "share"],
    ["vacant", "빈집", (c) => c.vacant_share, "share"],
    ["doctors", "의사(천 명당)", (c) => c.doctors_per_1000, "ratio"],
    ["youth_mig", "청년 순이동(‰)", (c) => c.youth_net_migration_rate, "signed"],
    ["employment", "고용률(%)", (c) => c.employment_rate, "age"],
    ["pir", "집값÷연봉(년)", (c) => c.pir_years, "age"],
    // lenses from data/lens_catalog.json bring their own formatter
    ...extraCols.map((x) => ["x_" + x.key, x.name, (c) => c[x.key], x.fmt]),
  ].filter((col) => col[3] === "text" || cities.some((c) => col[2](c) != null));
  const ex = document.getElementById("explorer-dialog");
  const table = ex.querySelector("table");
  const sel = ex.querySelector("select");
  const q = ex.querySelector("input");
  sel.innerHTML = `<option value="">전국</option>` + provinces.map((p) => `<option value="${p.id}">${p.name}</option>`).join("");
  let sortKey = "population", dir = -1;
  const provBtn = document.createElement("button");
  provBtn.type = "button"; provBtn.className = "ghost prov-open"; provBtn.hidden = true;
  provBtn.onclick = () => { if (sel.value && openProvince) { const id = sel.value; ex.close(); openProvince(id); } };
  sel.after(provBtn);
  // 내려받기 (as Our World in Data's charts offer): the table as it stands, raw numbers rather than display text,
  // with the 행정구역 code so it joins onto other tables. A BOM makes Excel read the Korean correctly.
  const csvBtn = document.createElement("button");
  csvBtn.type = "button"; csvBtn.className = "ghost ex-csv"; csvBtn.innerHTML = `${lucide("download")}CSV`;
  csvBtn.title = "지금 보이는 표를 CSV 파일로 내려받기 (엑셀에서 열림)";
  csvBtn.onclick = () => {
    const cv = (v) => (v == null ? "" : typeof v === "number" ? String(Math.round(v * 1e6) / 1e6) : /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    const head = ["행정구역코드", ...COLS.map((c) => c[1])];
    const lines = [head.map(cv).join(","), ...shown().map((c) => [c.id, ...COLS.map((col) => col[2](c))].map(cv).join(","))];
    const blob = new Blob(["\ufeff" + lines.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `kankan-cities${sel.value ? "-" + sel.value : ""}-${new Date().toISOString().slice(0, 10)}.csv`; // (ASCII: Chromium drops a non-ASCII name on a blob link)
    ex.append(a); a.click(); a.remove(); // (inside the dialog: the page behind a modal is inert)
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  ex.querySelector(".ex-tools .count").after(csvBtn);
  const cell = (c, [, , f, kind]) => {
    const v = f(c);
    if (v == null) return "–";
    if (kind === "text") return v;
    if (typeof kind === "function") return kind(v);
    if (kind === "won") return fmtWon(v);
    if (kind === "pct") return (v > 0 ? "+" : "") + (v * 100).toFixed(1) + "%";
    if (kind === "age") return v.toFixed(1);
    if (kind === "signed") return (v > 0 ? "+" : "") + v.toFixed(1);
    if (kind === "ratio") return v.toFixed(2);
    if (kind === "share") return (v * 100).toFixed(1) + "%";
    return fmt(v);
  };
  // the rows as shown: the 시도 and name filters, in the chosen order
  function shown() {
    const col = COLS.find((c) => c[0] === sortKey);
    const m = matcher(q.value); // substring or 초성
    return cities.filter((c) => (!sel.value || c.province === sel.value) && (m(c.name) >= 0 || m(prov[c.province].short + c.short) >= 0))
      .sort((a, b) => { const x = col[2](a), y = col[2](b); if (x == null) return 1; if (y == null) return -1; return col[3] === "text" ? dir * String(x).localeCompare(String(y), "ko") : dir * (x - y); });
  }
  function render() {
    const rows = shown();
    table.innerHTML = `<thead><tr><th>#</th>${COLS.map((c) => `<th data-k="${c[0]}" class="${c[3] === "text" ? "" : "num"}" aria-sort="${c[0] === sortKey ? (dir < 0 ? "descending" : "ascending") : "none"}"><button type="button" title="${c[1]} 순으로 정렬">${c[1]}</button></th>`).join("")}</tr></thead>
      <tbody>${rows.map((c, k) => `<tr data-city="${c.id}"><td class="num muted">${k + 1}</td>${COLS.map((col) => (col[0] === "prov" ? `<td><button type="button" class="prov-cell" data-prov="${c.province}" title="${prov[c.province].name} 시도 패널 열기">${cell(c, col)}</button></td>` : col[0] === "name" ? `<td><button type="button" class="row-open" title="${c.name} 열기">${cell(c, col)}</button></td>` : `<td class="${col[3] === "text" ? "" : "num"}">${cell(c, col)}</td>`)).join("")}</tr>`).join("")}</tbody>`;
    ex.querySelector(".count").textContent = `${rows.length}개 도시`;
    provBtn.hidden = !sel.value;
    if (sel.value) provBtn.textContent = `${prov[sel.value].short} 시도 패널 열기`;
  }
  table.addEventListener("click", (e) => {
    const th = e.target.closest("th[data-k]");
    const pc = e.target.closest(".prov-cell");
    if (pc && openProvince) { ex.close(); openProvince(pc.dataset.prov); return; }
    if (th) { if (sortKey === th.dataset.k) dir = -dir; else { sortKey = th.dataset.k; dir = COLS.find((c) => c[0] === sortKey)[3] === "text" ? 1 : -1; } const kb = e.detail === 0; render(); if (kb) table.querySelector(`th[data-k="${sortKey}"] button`)?.focus(); return; } // (a keyboard press keeps its place on the header)
    const tr = e.target.closest("tr[data-city]");
    if (tr) { ex.close(); flyTo(cities.find((c) => c.id === tr.dataset.city)); }
  });
  // ---- scatter plot: any two columns, linked to the map ----
  const numCols = COLS.filter((c) => c[3] !== "text");
  const sx = ex.querySelector("#sc-x"), sy = ex.querySelector("#sc-y"), slog = ex.querySelector("#sc-log");
  const opts = numCols.map((c) => `<option value="${c[0]}">${c[1]}</option>`).join("");
  sx.innerHTML = opts; sy.innerHTML = opts;
  sx.value = "gdppc"; sy.value = numCols.some((c) => c[0] === "wage") ? "wage" : "growth";
  const svg = ex.querySelector("svg.scatter");
  function scatter() {
    const cx = numCols.find((c) => c[0] === sx.value), cy = numCols.find((c) => c[0] === sy.value);
    const pts = cities.filter((c) => (!sel.value || c.province === sel.value) && cx[2](c) != null && cy[2](c) != null);
    const W = 640, H = 380, m = { l: 64, r: 16, t: 12, b: 40 };
    const useLog = slog.checked;
    const okLog = (col) => !useLog || pts.every((c) => col[2](c) > 0);
    const lx = useLog && okLog(cx), ly = useLog && okLog(cy);
    const fx = (v) => (lx ? Math.log10(v) : v), fy = (v) => (ly ? Math.log10(v) : v);
    const xs = pts.map((c) => fx(cx[2](c))), ys = pts.map((c) => fy(cy[2](c)));
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)], [y0, y1] = [Math.min(...ys), Math.max(...ys)];
    const X = (v) => m.l + ((v - x0) / (x1 - x0 || 1)) * (W - m.l - m.r), Y = (v) => H - m.b - ((v - y0) / (y1 - y0 || 1)) * (H - m.t - m.b);
    // Pearson r on the plotted scale
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
    let sxy = 0, sxx = 0, syy = 0; xs.forEach((x, k) => { sxy += (x - mx) * (ys[k] - my); sxx += (x - mx) ** 2; syy += (ys[k] - my) ** 2; });
    const r = sxy / Math.sqrt(sxx * syy);
    const ticks = (a, b, f, isLog, col) => [0, 0.25, 0.5, 0.75, 1].map((t) => { const v = a + (b - a) * t; return [f(v), cell({ [col[0]]: 0 }, [col[0], col[1], () => (isLog ? 10 ** v : v), col[3]])]; });
    const big = new Set([...pts].sort((a, b) => b.population - a.population).slice(0, 12).map((c) => c.id));
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = `
      ${ticks(x0, x1, X, lx, cx).map(([x, l]) => `<line x1="${x}" x2="${x}" y1="${m.t}" y2="${H - m.b}" class="grid"/><text x="${x}" y="${H - m.b + 16}" text-anchor="middle">${l}</text>`).join("")}
      ${ticks(y0, y1, Y, ly, cy).map(([y, l]) => `<line x1="${m.l}" x2="${W - m.r}" y1="${y}" y2="${y}" class="grid"/><text x="${m.l - 6}" y="${y + 4}" text-anchor="end">${l}</text>`).join("")}
      <text x="${(W + m.l) / 2}" y="${H - 6}" text-anchor="middle" class="axis">${cx[1]}${lx ? " (로그)" : ""}</text>
      <text x="14" y="${(H - m.b) / 2}" text-anchor="middle" class="axis" transform="rotate(-90 14 ${(H - m.b) / 2})">${cy[1]}${ly ? " (로그)" : ""}</text>
      ${pts.map((c, k) => `<circle cx="${X(xs[k]).toFixed(1)}" cy="${Y(ys[k]).toFixed(1)}" r="${Math.max(3, Math.min(11, Math.sqrt(c.population) / 160))}" fill="${PROV_COLORS[c.province]}" data-city="${c.id}"><title>${c.name} (${prov[c.province].short})\n${cx[1]}: ${cell(c, cx)}\n${cy[1]}: ${cell(c, cy)}</title></circle>`).join("")}
      ${pts.map((c, k) => (big.has(c.id) ? `<text x="${X(xs[k]) + 8}" y="${Y(ys[k]) + 4}" class="lbl">${shortName(c.name)}</text>` : "")).join("")}`;
    ex.querySelector(".sc-r").textContent = Number.isFinite(r) ? `상관계수 r = ${r.toFixed(2)} · ${pts.length}개 도시` : "";
  }
  svg.addEventListener("click", (e) => { const c = e.target.closest("circle[data-city]"); if (c) { ex.close(); flyTo(cities.find((x) => x.id === c.dataset.city)); } });
  sx.onchange = scatter; sy.onchange = scatter; slog.onchange = scatter;
  sel.onchange = () => { render(); scatter(); }; q.oninput = render;
  // the table and the plot are made when the dialog is first opened (not at start-up: 230 rows × the columns)
  let made = false;
  const make = () => { if (!made) { made = true; render(); scatter(); } };

  for (const d of [adv, ex]) d.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-city]");
    if (a) { e.preventDefault(); d.close(); flyTo(cities.find((c) => c.id === a.dataset.city)); }
    if (e.target === d) d.close(); // backdrop
  });
  document.getElementById("btn-advisors").onclick = () => adv.showModal();
  document.getElementById("btn-explorer").onclick = () => { make(); ex.showModal(); q.focus(); };
  if (ex.open) make(); // (opened while the data was still on its way)
}
