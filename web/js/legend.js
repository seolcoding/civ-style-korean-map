// The legend box: lens title and note, colour ramp with ticks (or the 3 × 3 matrix of a bivariate lens), a histogram
// of the lens's values that doubles as a range filter for the map, and the note of the active trade-route mode.
// app.js calls render() whenever the lens, year or flow mode changes.

// position of a value on a lens's colour ramp (0–1, unclamped) and back
import { NA_CSS } from "./palettes.js";
import { bandOf } from "./lenses.js";
import { lucide } from "./icons.js";

// what this browser keeps of the legend: min — shrunk to a pill (name and colour bar); lb — the ranking left open
const PREF_KEY = "civ.legend";
const loadPrefs = () => { try { return { min: false, lb: false, ...JSON.parse(localStorage.getItem(PREF_KEY) || "{}") }; } catch { return { min: false, lb: false }; } };
// a flat colour bar for the pill: the ramp of a graded lens, equal blocks for categories and the 3 × 3 diagonal
const blocks = (cs) => `linear-gradient(90deg,${cs.map((c, k) => `${c} ${((k * 100) / cs.length).toFixed(1)}% ${(((k + 1) * 100) / cs.length).toFixed(1)}%`).join(",")})`;
const barOf = (L) => (L.bivar ? blocks([0, 1, 2].map((k) => L.bivar.colors[k][k])) : L.stops ? `linear-gradient(90deg,${L.stops.join(",")})` : L.cats?.length ? blocks(L.cats.slice(0, 8).map((c) => c.color)) : "");
const isPhone = () => window.matchMedia("(max-width: 760px)").matches;

export const lensT = (L, v) => (L.scale === "log" ? (Math.log(Math.max(v, L.min)) - Math.log(L.min)) / (Math.log(L.max) - Math.log(L.min)) : (v - L.min) / (L.max - L.min));
export const lensInv = (L, t) => (L.scale === "log" ? Math.exp(Math.log(L.min) + t * (Math.log(L.max) - Math.log(L.min))) : L.min + t * (L.max - L.min));

const NB = 30; // histogram bins across the colour range; values beyond the range pile up in the end bins
const clamp01 = (t) => Math.min(1, Math.max(0, t));

export function initLegend(el, api) {
  const tick = (L, v) => (L.tick ? L.tick(v) : L.fmt(v).replace(/명\/km²| ha|명/, ""));
  let sig = "";        // lens id + colour range; a pinned filter only survives while this stays the same
  let pinned = null;   // [first bin, last bin] kept after a click or brush
  let active = null;   // bins currently filtering the map (hovered, brushed or pinned)
  let counts = null, unit = "곳", hoverV = null, hist = "";
  const uid = (r) => (r.isProv ? "p" + r.id : r.id); // provinces and cities share the leaderboard markup
  let dotRecs = new Map(); // uid → [unit, value] of each dot on the strip
  const prefs = loadPrefs();
  const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch { /* private mode */ } };
  el.classList.toggle("min", prefs.min);

  // ---- histogram ----
  function histHtml(L) {
    const vals = api.values(L);
    unit = L.agg ? "곳" : "칸";
    counts = new Array(NB).fill(0);
    const bin = (v) => Math.min(NB - 1, Math.floor(clamp01(lensT(L, v)) * NB));
    for (const v of vals) counts[bin(v)]++;
    const max = Math.max(1, ...counts);
    const strip = L.agg && L.unit.recs.length <= 20; // 16 시도: one dot each instead of bars
    const bars = counts.map((n, k) => { const c = L._ramp((k + 0.5) / NB); return `<span class="hb" data-b="${k}"><i style="height:${n && !strip ? Math.max(4, (100 * n) / max).toFixed(1) : 0}%;background:rgb(${c[0]},${c[1]},${c[2]})"></i></span>`; }).join("");
    let dots = "";
    dotRecs = new Map();
    if (strip) {
      const lanes = [];
      const rows = L.unit.recs.map((r) => [r, L.uval(r)]).filter((x) => x[1] != null && !Number.isNaN(x[1])).sort((a, b) => a[1] - b[1]);
      for (const [r, v] of rows) {
        const t = clamp01(lensT(L, v)), c = L._ramp(t);
        let lane = lanes.findIndex((x) => t - x > 0.05); if (lane < 0) lane = lanes.length;
        lanes[lane] = t;
        dotRecs.set(uid(r), [r, v]);
        dots += `<i class="sd" data-b="${bin(v)}" data-u="${uid(r)}" style="left:${(t * 100).toFixed(2)}%;bottom:${3 + (lane % 4) * 10}px;background:rgb(${c[0]},${c[1]},${c[2]})"></i>`;
      }
    }
    hist = `<div class="hist${strip ? " strip" : ""}" role="img" aria-label="${L.name} 값 분포. 막대를 가리키거나 끌면 그 범위만 지도에 남는다.${strip ? " 점을 누르면 그 지역으로 간다." : ""}">${bars}${dots}<b class="hm hm-ref" hidden></b><b class="hm hm-sel" hidden></b><b class="hm hm-hover" hidden></b></div>`;
    return `<div class="hist-read"><span class="hr-text"></span><button type="button" class="hr-clear" hidden><span class="hr-x" aria-hidden="true">✕</span> 범위 지우기</button></div>`;
  }
  const binRange = (L, b) => [b[0] === 0 ? -Infinity : lensInv(L, b[0] / NB), b[1] === NB - 1 ? Infinity : lensInv(L, (b[1] + 1) / NB)];
  function paintHist() {
    const L = api.getLens(), h = el.querySelector(".hist");
    if (!h) return;
    h.querySelectorAll(".hb").forEach((n, k) => n.classList.toggle("off", !!active && (k < active[0] || k > active[1])));
    h.querySelectorAll(".sd").forEach((n) => n.classList.toggle("off", !!active && (+n.dataset.b < active[0] || +n.dataset.b > active[1])));
    const read = el.querySelector(".hr-text"), clear = el.querySelector(".hr-clear");
    if (active) {
      let n = 0; for (let k = active[0]; k <= active[1]; k++) n += counts[k];
      const lo = active[0] === 0 ? null : tick(L, lensInv(L, active[0] / NB)), hi = active[1] === NB - 1 ? null : tick(L, lensInv(L, (active[1] + 1) / NB));
      const kept = pinned && String(pinned) === String(active);
      read.textContent = `${lo == null ? `${hi} 미만` : hi == null ? `${lo} 이상` : `${lo} ~ ${hi}`} · ${n.toLocaleString("ko-KR")}${unit}${kept ? "만 표시" : ""}`;
    } else read.textContent = `${L.agg ? L.unit.name : "칸"} ${counts.reduce((a, b) => a + b, 0).toLocaleString("ko-KR")}${unit}의 분포 · 끌어서 범위 고르기`;
    // a kept range reads as a filter chip: the range it keeps, and ✕ to show everything again
    read.parentElement.classList.toggle("pinned", !!pinned);
    clear.hidden = !pinned;
    clear.title = pinned ? "범위를 지우고 모든 지역 다시 보기" : "";
    const pf = el.querySelector(".pl-flt"); if (pf) pf.hidden = !pinned; // shrunk, the legend still says the map is filtered
    mark(".hm-hover", hoverV);
    mark(".hm-ref", refOf(L)?.v ?? null);
    const sel = api.getSelected();
    mark(".hm-sel", sel && L.agg && L.stops && !L.bivar ? L.uval(sel) : null);
  }
  function mark(q, v) {
    const m = el.querySelector(q);
    if (!m) return;
    m.hidden = v == null || Number.isNaN(v);
    if (!m.hidden) m.style.left = (clamp01(lensT(api.getLens(), v)) * 100).toFixed(2) + "%";
  }
  function setActive(b) {
    if (String(b) === String(active)) return;
    active = b; paintHist(); api.onFilter();
  }
  // hover filters while the pointer is over a bar; press and drag brushes a range that stays; a click on the
  // pinned range (or the clear button) removes it
  let brush = null, dotDown = null, tipTimer = 0;
  // a dot on the 시도 strip: hovering (or a finger on it) names the place and its value; a click or tap flies the map
  // there and makes its outline flash
  const dotOf = (e) => e.target.closest?.(".sd[data-u]");
  function dotTip(d, linger) {
    clearTimeout(tipTimer);
    let tip = el.querySelector(".sd-tip");
    if (!d) { if (tip) tip.hidden = true; d = null; el.querySelectorAll(".sd.hot").forEach((n) => n.classList.remove("hot")); return; }
    const rv = dotRecs.get(d.dataset.u);
    if (!rv) return;
    if (!tip) { tip = document.createElement("div"); tip.className = "sd-tip"; tip.setAttribute("role", "status"); el.append(tip); }
    const L = api.getLens();
    tip.innerHTML = `<b>${rv[0].isProv ? rv[0].name : api.unitName(rv[0])}</b> ${L.fmt(rv[1])}`;
    tip.hidden = false;
    el.querySelectorAll(".sd.hot").forEach((n) => n !== d && n.classList.remove("hot"));
    d.classList.add("hot");
    const a = d.getBoundingClientRect(), b = el.getBoundingClientRect(), w = tip.offsetWidth;
    tip.style.left = Math.max(4, Math.min(b.width - w - 4, a.left + a.width / 2 - b.left - w / 2)) + "px";
    tip.style.top = a.top - b.top - tip.offsetHeight - 6 + "px";
    if (linger) tipTimer = setTimeout(() => dotTip(null), linger);
  }
  const binAt = (e) => { const r = el.querySelector(".hist").getBoundingClientRect(); return Math.min(NB - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * NB))); };
  el.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".hist")) return;
    const d = dotOf(e);
    if (d) { dotDown = { u: d.dataset.u, x: e.clientX, y: e.clientY }; dotTip(d); e.preventDefault(); return; }
    const k = binAt(e);
    brush = { k0: k, moved: false, was: pinned };
    e.target.closest(".hist").setPointerCapture(e.pointerId);
    setActive([k, k]); e.preventDefault();
  });
  el.addEventListener("pointermove", (e) => {
    if (!e.target.closest?.(".hist")) return;
    if (dotDown) return;
    if (e.pointerType === "mouse" && !brush) dotTip(dotOf(e));
    const k = binAt(e);
    if (brush) { if (k !== brush.k0) brush.moved = true; setActive([Math.min(brush.k0, k), Math.max(brush.k0, k)]); }
    else setActive([k, k]);
  });
  el.addEventListener("pointerup", (e) => {
    if (dotDown) {
      const d = dotDown; dotDown = null;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 12 && dotRecs.has(d.u)) {
        if (e.pointerType !== "mouse") dotTip(el.querySelector(`.sd[data-u="${d.u}"]`), 2000);
        api.focus(dotRecs.get(d.u)[0]);
      } else dotTip(null);
      return;
    }
    if (!brush) return;
    const k = binAt(e), b = [Math.min(brush.k0, k), Math.max(brush.k0, k)];
    const inside = brush.was && !brush.moved && k >= brush.was[0] && k <= brush.was[1];
    const was = brush.was; pinned = inside ? null : b; brush = null;
    active = null; setActive(pinned || (e.pointerType === "mouse" ? [k, k] : null));
    paintHist();
    if (pinned && String(pinned) !== String(was)) api.flash?.(binRange(api.getLens(), pinned)); // the places now kept glow for a moment
  });
  el.addEventListener("pointerleave", () => { dotDown = null; if (!brush) setActive(pinned); }, true);
  el.addEventListener("pointerout", (e) => {
    if (e.pointerType === "mouse" && dotOf(e) && !e.relatedTarget?.closest?.(".sd")) dotTip(null);
    if (!brush && e.target.closest?.(".hist") && !e.relatedTarget?.closest?.(".hist")) setActive(pinned);
  });
  const clearRange = () => { pinned = null; setActive(null); paintHist(); };
  el.addEventListener("click", (e) => { if (e.target.closest(".hr-clear")) clearRange(); });

  // the value marked on the ramp and the histogram: the national figure when the lens has one, else the median
  // of whatever is being compared
  function refOf(L) {
    if (!L.stops || L.bivar) return null;
    if (L.ref && !L.series) return L.ref;
    if (L._refSig === sig && L._ref !== undefined) return L._ref;
    const a = api.values(L).sort((x, y) => x - y);
    L._refSig = sig; L._ref = a.length ? { v: a[Math.floor(a.length / 2)], label: `${L.agg ? L.unit.name : "칸"} 중앙값` } : null;
    return L._ref;
  }
  // named segments along the ramp: official thresholds where the lens has them, else thirds of the units
  function bandsHtml(L) {
    const B = L.bands;
    if (!B?.length) return "";
    let prev = 0; const segs = [];
    for (const b of B) { const t = b.to === Infinity ? 1 : clamp01(lensT(L, b.to)); if (t - prev > 0.004) segs.push([prev, t, b.label]); prev = Math.max(prev, t); }
    if (segs.length < 2) return segs.length ? `<div class="bands one"><span style="left:0;width:100%"><i>모두 ‘${segs[0][2]}’ 구간</i></span></div>` : "";
    // two bands either side of a line (감소 | 증가, 순유출 | 순유입): the words go to the ends of the ramp, clear of the mark at the line
    return `<div class="bands${segs.length === 2 ? " ends" : ""}" role="img" aria-label="구간: ${segs.map((x) => x[2]).join(", ")}">${segs.map(([a, b, label]) => `<span style="left:${(a * 100).toFixed(2)}%;width:${((b - a) * 100).toFixed(2)}%" title="${label}"><i>${label}</i></span>`).join("")}</div>`;
  }

  function bivarHtml(L) {
    const { colors, counts, labels } = L.bivar;
    // drawn with the first field rising upwards and the second rising to the right
    const rows = [2, 1, 0].map((a) => [0, 1, 2].map((b) =>
      `<i style="background:${colors[a][b]}" title="${L.fmt(a * 3 + b)} · ${counts[a * 3 + b]}곳"></i>`).join("")).join("");
    const key = [[2, 0, `${labels[0]}만 높음`], [2, 2, "둘 다 높음"], [0, 2, `${labels[1]}만 높음`], [0, 0, "둘 다 낮음"]]
      .map(([x, y, t]) => `<li><i style="background:${colors[x][y]}"></i>${t} <span>${counts[x * 3 + y]}곳</span></li>`).join("");
    return `<div class="bivar"><div><span class="bv-y">↑ ${labels[0]} 높음</span>
      <div class="bv-grid" role="img" aria-label="${labels[0]}과 ${labels[1]}의 3 × 3 색 범례">${rows}</div>
      <span class="bv-x">${labels[1]} 높음 →</span></div><ul class="bv-key">${key}</ul></div>`;
  }

  // ---- leaderboard: every 시도 in order, or the top and bottom five 시군구, and the selected unit's rank ----
  let lbOpen = prefs.lb, ranked = [], lbAll = false, lbUnit = "";
  const short = (r) => api.unitName(r);
  function boardHtml(L) {
    ranked = L.unit.recs.map((c) => [c, L.uval(c)]).filter((x) => x[1] != null && !Number.isNaN(x[1])).sort((a, b) => b[1] - a[1]);
    if (ranked.length < 10) return "";
    lbUnit = L.unit.name; lbAll = ranked.length <= 20;
    // one row per unit: rank, name, value and the band the value falls in. A 시도 is named as its panel is titled
    // (충청북도, not 충북), so the row and the panel it opens agree.
    const hasBands = !!L.bands?.length, nm = (c) => (c.isProv ? c.name : short(c));
    const row = ([c, v], k) => `<li><button type="button" data-city="${uid(c)}" title="${c.name} ${L.fmt(v)}${hasBands ? " · " + bandOf(L, v) : ""}"><span class="n">${k}</span><span class="nm">${nm(c)}</span><span class="v">${tick(L, v).replace(/만원(\/㎡)?$/, "")}</span>${hasBands ? `<span class="b">${bandOf(L, v)}</span>` : ""}</button></li>`;
    const n = ranked.length;
    const cols = lbAll ? [[ranked, 1, `${lbUnit} ${n}곳, 높은 순`]] : [[ranked.slice(0, 5), 1, "높은 곳 5"], [ranked.slice(-5), n - 4, "낮은 곳 5"]];
    return `<details class="lb"${lbOpen ? " open" : ""}><summary>순위 <span class="lb-rank"></span></summary>
      <div class="lb-list">${cols.map(([rows, k0, label]) => `<ol aria-label="${label}">${rows.map((x, k) => row(x, k0 + k)).join("")}</ol>`).join("")}</div></details>`;
  }
  function paintRank() {
    const out = el.querySelector(".lb-rank");
    if (!out) return;
    const sel = api.getSelected(), k = sel ? ranked.findIndex((x) => x[0] === sel) : -1;
    // folded, the line still names the top place, so the closed ranking says something
    const top = !lbOpen && ranked[0] ? ` · 1위 ${short(ranked[0][0])}` : "";
    out.textContent = k >= 0 ? `${short(sel)} ${k + 1}위 / ${lbUnit} ${ranked.length}곳` : sel ? `${short(sel)} 값 없음` : (lbAll ? `${lbUnit} ${ranked.length}곳 중` : `${lbUnit} ${ranked.length}곳 중 위·아래 5곳`) + top;
    el.querySelectorAll(".lb [data-city]").forEach((b) => b.classList.toggle("on", !!sel && b.dataset.city === uid(sel)));
    const on = el.querySelector(".lb .on"), box = el.querySelector(".lb-list"); // keep the selected row in the visible part of the list
    if (on && box && box.scrollHeight > box.clientHeight) { const a = on.getBoundingClientRect(), b = box.getBoundingClientRect(); if (a.top < b.top || a.bottom > b.bottom) box.scrollTop += a.top - b.top - (b.height - a.height) / 2; }
  }
  el.addEventListener("click", (e) => {
    const b = e.target.closest(".lb [data-city]");
    if (b) { const r = ranked.find((x) => uid(x[0]) === b.dataset.city); if (r) api.pick(r[0]); }
  });
  // 비교 단위: the segmented control, and on phones a chip in the title row that steps through the same choices
  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-unit]"), chip = e.target.closest(".lg-uchip");
    if (b) { api.onUnit(b.dataset.unit); el.querySelector(`[data-unit="${b.dataset.unit}"]`)?.focus(); }
    else if (chip) { const u = api.unitInfo(), o = u.options; api.onUnit(o[(o.findIndex((x) => x[0] === u.pref) + 1) % o.length][0]); el.querySelector(".lg-uchip")?.focus(); }
  });
  el.addEventListener("click", (e) => { if (e.target.closest(".lg-src")) api.onSource(api.getLens().id); });
  el.addEventListener("click", (e) => { const b = e.target.closest(".lg-limits"); if (b) api.onSource("note:" + b.dataset.note); });
  // phones show the title, ramp and ticks; this opens the note, histogram and ranking
  el.addEventListener("click", (e) => { const b = e.target.closest(".lg-more"); if (!b) return; const on = el.classList.toggle("open"); b.setAttribute("aria-expanded", String(on)); b.textContent = on ? "접기" : "자세히"; });
  el.addEventListener("toggle", (e) => { if (e.target.classList?.contains("lb")) { lbOpen = prefs.lb = e.target.open; savePrefs(); paintRank(); } }, true);

  // ---- sizes: the full legend, or a pill with the lens name and its colour bar. On a phone the card has three
  // heights — pill, card (title and ramp), opened (자세히) — and a swipe on its grip, title or pill steps between them.
  function setMin(on, focus = true) {
    if (on) { el.classList.remove("open"); const m = el.querySelector(".lg-more"); if (m) { m.setAttribute("aria-expanded", "false"); m.textContent = "자세히"; } }
    el.classList.toggle("min", on); prefs.min = on; savePrefs();
    if (focus) el.querySelector(on ? ".lg-pill" : ".lg-min")?.focus({ preventScroll: true });
  }
  const setOpened = (on) => { el.classList.toggle("open", on); const m = el.querySelector(".lg-more"); if (m) { m.setAttribute("aria-expanded", String(on)); m.textContent = on ? "접기" : "자세히"; } };
  const size = () => (el.classList.contains("min") ? 0 : el.classList.contains("open") ? 2 : 1);
  function step(d) { // +1 up (bigger), −1 down
    const k = Math.max(0, Math.min(2, size() + d));
    if (k === size()) return;
    if (k === 0) setMin(true, false); else { if (size() === 0) setMin(false, false); setOpened(k === 2); }
  }
  let swipe = null, swallow = false;
  // the click that ends a swipe is swallowed; a new press always counts (a quick tap right after a swipe too)
  for (const t of ["pointerdown", "keydown"]) window.addEventListener(t, () => (swallow = false), true);
  el.addEventListener("pointerdown", (e) => {
    if (!isPhone() || !e.target.closest(".lg-grip, .lg-pill, .title")) return;
    swipe = { y: e.clientY, x: e.clientX };
  });
  // the finger may lift beyond the card (a swipe up ends over the map), so the end is heard on the window
  window.addEventListener("pointerup", (e) => {
    if (!swipe) return;
    const dy = e.clientY - swipe.y, dx = e.clientX - swipe.x; swipe = null;
    if (Math.abs(dy) > 28 && Math.abs(dy) > Math.abs(dx)) { step(dy < 0 ? 1 : -1); swallow = true; }
  }, true);
  window.addEventListener("pointercancel", () => (swipe = null), true);
  el.addEventListener("click", (e) => {
    if (swallow) { swallow = false; e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (e.target.closest(".lg-min")) setMin(true);
    else if (e.target.closest(".lg-pill")) setMin(false);
    else if (e.target.closest(".lg-grip")) step(size() === 2 ? -1 : 1);
  }, true);
  // the shrunk legend: name, the colour bar between its ends, a note when a range is kept, and the way back
  function pillHtml(L) {
    const bar = barOf(L), ends = L.stops && !L.bivar && !L.cats;
    return `<button type="button" class="lg-pill" aria-label="범례 펼치기 · ${L.name}" title="범례 펼치기">${lucide("chevron-up", "currentColor", 14)}<span class="pl-name">${L.name}</span>${bar ? `<span class="pl-bar">${ends ? `<small>${tick(L, L.min)}</small>` : ""}<i style="background:${bar}"></i>${ends ? `<small>${tick(L, L.max)}</small>` : ""}</span>` : ""}<span class="pl-flt" hidden>범위만</span></button>`;
  }
  const minBtn = `<button type="button" class="lg-min" title="범례 작게 접기" aria-label="범례 작게 접기">${lucide("minus", "currentColor", 14)}</button>`;
  const grip = `<div class="lg-grip" aria-hidden="true"><i></i></div>`;

  function render() {
    const L = api.getLens();
    const s = [L.id, L.kind, L.min, L.max, L.scale].join("|");
    if (s !== sig || !L.stops || L.bivar) { sig = s; pinned = null; active = null; brush = null; hoverV = null; }
    const year = api.yearLabel(L), u = api.unitInfo();
    const chip = u && !u.fixed ? `<button type="button" class="lg-uchip" title="비교 단위 바꾸기 (자동 → 시도 → 시군구)" aria-label="비교 단위: ${u.name}${u.auto ? " (자동)" : ""}. 눌러서 바꾸기">${u.name}${u.auto ? "" : " 고정"}</button>` : "";
    const open = el.classList.contains("open");
    let body = `<div class="title"><span class="lg-name">${L.name}${L.sub ? ` <small class="lg-sub">(${L.sub})</small>` : ""}${year ? ` <span class="lg-year">${year}</span>` : ""}</span>${chip}<button type="button" class="lg-more" aria-expanded="${open}">${open ? "접기" : "자세히"}</button><button type="button" class="lg-src" title="이 주제의 자료 출처 (연감)">출처</button>${minBtn}</div>`;
    if (L.formula) body += `<div class="lg-formula">${L.formula}</div>`;
    if (u?.fixed) body += `<div class="lg-now">${u.fixed}</div>`;
    else if (u) body += `<div class="lg-unit"><span class="lu-k">비교 단위</span><div class="seg" role="group" aria-label="비교 단위">${u.options.map(([k, t]) => `<button type="button" data-unit="${k}" aria-pressed="${u.pref === k}">${t}</button>`).join("")}</div></div><div class="lg-now">${u.now}</div>`;
    if (L.bivar) body += bivarHtml(L);
    else if (L.cats) body += `<ul class="cats">${L.cats.map((c) => `<li><i style="background:${c.color}"></i><b>${c.name}</b><span>${c.detail || ""}</span></li>`).join("")}</ul>`;
    else if (L.stops) {
      const read = histHtml(L), ref = refOf(L);
      const rt = ref ? clamp01(lensT(L, ref.v)) : null;
      body += `${hist}${bandsHtml(L)}<div class="ramp" style="background:linear-gradient(90deg,${L.stops.join(",")})">${ref ? `<b class="ramp-ref" style="left:${(rt * 100).toFixed(2)}%"></b>` : ""}</div>
        <div class="ticks"><span>${tick(L, L.min)}</span><span>${tick(L, lensInv(L, 0.5))}</span><span>${tick(L, L.max)}</span></div>
        <div class="lg-dir">${L.dir || ""}${ref ? `${L.dir ? " · " : ""}<span class="lg-ref"><i></i>${ref.label} ${L.fmt(ref.v)}</span>` : ""}</div>${read}`;
      if (L.agg) body += boardHtml(L);
    }
    if (L.dir && !L.stops) body += `<div class="lg-dir">${L.dir}</div>`;
    body += `<div class="note">${L.note}${L.limits ? ` <button type="button" class="lg-limits" data-note="${L.limits}">산식의 한계</button>` : ""}${u?.how ? ` <span class="lg-how">${u.how}</span>` : ""}</div>`;
    const miss = L.value ? api.missing(L) : 0;
    if (miss) body += `<div class="lg-na"><i style="background:${NA_CSS}"></i>자료 없음 <span>${miss.toLocaleString("ko-KR")}${L.agg ? "곳" : "칸"}</span></div>`;
    const flow = api.flowNote();
    const fk = api.flowKey?.();
    if (flow) body += `<div class="flow-note">${flow}${fk ? `<ul class="flow-key">${fk.map(([n, c]) => `<li><i style="background:${c}"></i>${n}</li>`).join("")}</ul>` : ""}</div>`;
    el.innerHTML = grip + pillHtml(L) + body; el.hidden = false;
    paintHist(); paintRank();
  }
  // a lens whose tile arrays are still on their way: its name and what it measures, and a line that says so
  function loading(L) {
    sig = ""; pinned = null; active = null; brush = null; hoverV = null;
    el.innerHTML = `${grip}${pillHtml(L)}<div class="title"><span class="lg-name">${L.name}${L.sub ? ` <small class="lg-sub">(${L.sub})</small>` : ""}</span>${minBtn}</div>${L.formula ? `<div class="lg-formula">${L.formula}</div>` : ""}<p class="lg-loading" role="status">지표 불러오는 중…</p>`;
    el.hidden = false;
  }
  return {
    render, loading,
    // value range [lo, hi) the map should keep, or null
    get filter() { const L = api.getLens(); return active && L.stops && !L.bivar ? binRange(L, active) : null; },
    setHover(v) { if (v !== hoverV) { hoverV = v; mark(".hm-hover", v); } },
    refreshSelection() { paintHist(); paintRank(); },
  };
}
