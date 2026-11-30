import { lucide } from "./icons.js";
import { initLegend, lensT, lensInv } from "./legend.js";
import { initHashState, parseHash } from "./hashstate.js";
import { searchCities, searchDongs, matcher } from "./search.js";
import { SHARE_FORMATS, CARD_FORMATS } from "./formats.js";
import { makeLenses, YIELDS, lensIcon, GROUP_ICONS, bandOf } from "./lenses.js";
import { SITE, siteReady, ATTRIBUTION } from "./site.js";
import { UI, YIELD_COLORS, HEALTH_COLOR, OTHER_COLOR, CITIZEN_COLORS, PROV_COLORS, TERRAIN_COLORS, POWER_COLORS, FAC_COLORS, NA, naPattern, inkOn } from "./palettes.js";
import { worldLoader, geometry, pickHex, fitCamera, clampCamera, TBASE_OF, builtUpOf, terrainColor, hexRgb, mix, rgb, SQ3 } from "./world.js";
import { citySize, bannerLabel, measureBanner, makeMetros, paintBanner, paintPin } from "./banner.js";
import { stage, stagesDone, handoff } from "./stages.js";
// Renders Korea as a hex map from web/data/*.json (built by scripts/build.py). boot.js draws the first picture and
// calls main(); the modules a first view does not need (panels, time travel, trade routes, help, almanac, share
// pictures, scenes, logos, the 시도 panel) are fetched once the map answers (later() below).
const lazy = { // module → its import, started once
  panels: () => import("./panels.js"), timeline: () => import("./timeline.js"), flows: () => import("./flows.js"), help: () => import("./help.js"),
  almanac: () => import("./almanac.js"), share: () => import("./share.js"), sharecard: () => import("./sharecard.js"), province: () => import("./province.js"),
  logos: () => import("./logos.js"), scenes: () => import("./scenes.js"),
};
const mods = {}, modP = {};
const need = (name) => (modP[name] ||= lazy[name]().then((m) => (mods[name] = m)));
const SURROUND_LAND = "#3d5049"; // neighbouring land without data: between sea and terrain, deliberately quiet
const $ = (s) => document.querySelector(s);

const ICON = {
  ...Object.fromEntries(Object.entries(YIELDS).map(([k, Y]) => [k, lucide(Y.icon, Y.color)])),
  people: lucide("users", UI.pearl), health: lucide("heart-pulse", HEALTH_COLOR), trade: lucide("route", UI.nacre), rail: lucide("train-front", UI.pearl),
  growth: lucide("trending-up", UI.nacre), heritage: lucide("landmark", YIELD_COLORS.gold), factory: lucide("factory", UI.nacre),
};

const fmt = (n, d = 0) => (n == null || Number.isNaN(n) ? "–" : Number(n).toLocaleString("ko-KR", { maximumFractionDigits: d }));
function fmtKo(n) {
  if (n == null) return "–";
  const a = Math.abs(n);
  if (a >= 1e8) return (n / 1e8).toFixed(a >= 1e9 ? 0 : 1) + "억";
  if (a >= 1e4) return (n / 1e4).toFixed(a >= 1e6 ? 0 : 1).replace(/\.0$/, "") + "만";
  return fmt(n);
}
// 억원 → "12.3조원" / "4,560억원"
const fmtWon = (eok) => (eok >= 1e4 ? (eok / 1e4).toFixed(eok >= 1e5 ? 0 : 1) + "조원" : fmt(eok) + "억원");
const fmtYield = (k, v) => (k === "gold" ? fmtWon(v) : k === "food" ? fmt(v) + " ha" : fmt(v) + "명");
function ramp(stops) {
  const s = stops.map(hexRgb);
  return (t) => {
    t = Math.min(1, Math.max(0, t)) * (s.length - 1);
    const i = Math.min(s.length - 2, Math.floor(t));
    return mix(s[i], s[i + 1], t - i);
  };
}

// ---- app -----------------------------------------------------------------------------------------------------------
export async function main() {
  // The map answers once the grid (with its relief and population arrays), the cities, the provinces and the nation
  // totals are in; boot.js has drawn the terrain and the banners meanwhile. Everything else (layers, trade routes, time
  // series, catalog lenses, vintages, sources, logos, surrounding land) is fetched by later() and folded in by upgrade()
  // below; per-lens tile arrays come on first use (ensure) and are prefetched when the page is idle.
  const data = worldLoader();
  const loadOpt = (n) => data.json(n, true);
  siteReady.then(() => {
    if (!SITE.name) return;
    document.title = `${SITE.name}${SITE.tagline ? " — " + SITE.tagline : ""}`;
    const b = $(".brand-name"); if (b) { b.textContent = SITE.name; if (SITE.tagline) b.parentElement.title = SITE.tagline; }
  });
  const [W, cities, provinces, nation] = await Promise.all([data.world, data.json("cities"), data.json("provinces"), data.json("nation"), siteReady, data.ensure(["elev", "pop", "park"], "high")]);
  // stage 4: the deferred data and the modules that use it, asked for once (by the first view, or at once by a link
  // that needs them); resolves to the data in the order upgrade() takes it
  let laterP = null;
  const later = () => (laterP ||= Promise.all([
    ...["layers", "flows", "transport", "vintages", "lens_catalog", "timeline", "sources", "agg_methods"].map(loadOpt),
    need("logos").then((m) => m.loadLogos(() => draw())).catch(() => null),
    ...Object.keys(lazy).map(need),
  ]).then((r) => r.slice(0, 9)));
  // stand-ins until the deferred data arrives
  let LY = { rivers: [], facilities: [], wonders: [], parks: [] }, FL = null, TR = null, VT = {}, T = null, TL = null, sources = [], AGGM = {};
  let LG = { drawLayers: () => [], badge: () => false, drawPlaces: () => [], cityEntry: () => null, provEntry: () => null, drawCityEmblem: () => 0, drawProvEmblem: () => 0, tip: () => null,
    univTipLogo: () => "", cityLogo: () => "", citySection: () => "", decorateProvince: () => {} };
  handoff.app = true; stage(2); // this module draws from here on (boot.js stops)
  const G = handoff.G || geometry(W); // (built by boot.js for the first paint)
  G.edges(); G.parks();
  const vt = (key) => (VT[key] != null ? ` <span class="vt" title="기준 시점">${VT[key]}</span>` : "");
  // 비교 단위: a province record carries its aggregate of every city field (provinces.json `agg`), so a lens reads
  // the same key from a city or a province
  for (const p of provinces) { for (const [k, v] of Object.entries(p.agg || {})) if (!(k in p)) p[k] = v; p.isProv = true; }
  const cityAt = (i) => cityOfOwner(W.owner[i]);
  const lenses = makeLenses(W, cityAt, cities, provinces, [], { fmt, fmtYield, hexRgb, nation });
  const groupLenses = (list) => { // keep each group's lenses together (one heading per group), groups in order of first appearance
    const order = [...new Set(list.map((l) => l.group))];
    return order.flatMap((g) => list.filter((l) => l.group === g));
  };
  lenses.splice(0, lenses.length, ...groupLenses(lenses));
  let timebar = null;
  const provById = Object.fromEntries(provinces.map((p) => [p.id, p]));
  const provIdx = Object.keys(provById).sort();
  const cityByIdx = W.owner.length ? Object.fromEntries(cities.map((c) => [c.id, c])) : {};
  const cityIds = cities.map((c) => c.id).sort();
  const cityOfOwner = (o) => (o >= 0 ? cityByIdx[cityIds[o]] : null);

  // unitPref: the 비교 단위 chosen by hand ("p" 시도, "c" 시군구, "h" 칸) or "auto" (by zoom)
  const state = { lens: "terrain", hover: -1, selected: null, province: null, showRoads: true, scene: null, highlight: null, sceneCam: null, unitPref: "auto" };
  const cityByOwner = cityIds.map((id) => cityByIdx[id]), provByIdx = provIdx.map((id) => provById[id]);
  const UNIT = { p: { key: "p", name: "시도", recs: provByIdx, idx: W.province }, c: { key: "c", name: "시군구", recs: cityByOwner, idx: W.owner } };
  const canvas = $("#map"), mainCtx = canvas.getContext("2d");
  let ctx = mainCtx; // drawing helpers use `ctx`; render() points it at the offscreen cache while drawing the map
  const sc = document.createElement("canvas"), sctx = sc.getContext("2d");
  let staticKey = "", fillsVer = 0;
  const K = W.R / 2500;
  const cam = { s: 6, x: 0, y: 0 }; // s = px per hex radius; (x, y) = world point at canvas top-left
  let dpr = 1, vw = 0, vh = 0;

  function resize() {
    dpr = window.devicePixelRatio || 1;
    vw = canvas.clientWidth; vh = canvas.clientHeight;
    canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
    draw();
  }
  const fitCam = (cover) => fitCamera(G, vw, vh, cover); // (the same frame boot.js drew)
  function fit() { Object.assign(cam, fitCam()); }
  // The view never leaves the drawn world: the surrounding land's extent once loaded, a margin around the grid before.
  // So zooming out stops when the map fills the screen, and panning stops at its edge — no empty band.
  const clampCam = () => clampCamera(cam, G, vw, vh, SUR?.bounds);
  // Land around the country (북한, 중국 동해안, 일본 서부·대마도): background only, no statistics. data/surround.json
  let SUR = null;
  const loadSurround = () => loadOpt("surround").then((d) => { if (d && Array.isArray(d.polys)) { SUR = d; staticKey = ""; draw(); } }); // (stage 4)
  let fitted = false, hash = null, almanac = null, hint = null;

  // per-cell fill colours for the active lens (recomputed on lens change)
  // Sea cells never change, so their colours are computed once and only the land cells are redone.
  const TBASE = TBASE_OF(W);
  const landIdx = [], seaFills = new Array(G.n);
  for (let i = 0; i < G.n; i++) { if (W.owner[i] >= 0) landIdx.push(i); else seaFills[i] = rgb(TBASE[W.terrain[i]]); }
  // a city's tiles are read off the grid's owner index (one pass over the land tiles, in grid order); cities.json does not list them
  {
    const lists = cityIds.map(() => []);
    for (const i of landIdx) lists[W.owner[i]]?.push(i);
    cityIds.forEach((id, o) => { cityByIdx[id].cells = lists[o]; });
  }
  const DIM = [23, 34, 44];
  const naFill = naPattern(mainCtx); // hatch for tiles without a value, kept at a constant size on screen
  // built-up tiles: the UN "urban centre" class when the grid has it, else the old density rule
  const builtUp = builtUpOf(W);
  let fills = [];

  // ---- 비교 단위 (comparison unit): 시도 16곳 · 시군구 230곳 · 칸 ----
  // A lens is shown through a "view": the lens itself at its native unit, or a derived object (prototype = the lens)
  // whose values, colour range and format are those of the unit. Everything on screen reads the view.
  const nativeKind = (L) => (L.bivar || isCityLens(L) ? "c" : "h");
  const canUnit = (L) => !!((L.stops || L.bivar) && (L.unitVal || L.bivar));
  const quant = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
  // colour range of a lens over a set of units: 16 시도 → min–max; 230 시군구 → 2nd–98th percentile;
  // a diverging lens keeps its reference value at the centre and reaches the farthest unit (95th percentile for cities)
  function unitRange(L, kind, vals) {
    const log = L.scale === "log";
    const a = vals.filter((v) => v != null && !Number.isNaN(v) && (!log || v > 0)).sort((x, y) => x - y);
    if (!a.length) return [L.min, L.max];
    if (L.mid != null) {
      const d = a.map((v) => Math.abs(log ? Math.log(v / L.mid) : v - L.mid)).sort((x, y) => x - y);
      const sp = (kind === "p" ? d.at(-1) : quant(d, 0.95)) || (log ? 1 : Math.abs(L.mid) || 1);
      return log ? [L.mid / Math.exp(sp), L.mid * Math.exp(sp)] : [L.mid - sp, L.mid + sp];
    }
    const lo = kind === "p" ? a[0] : quant(a, 0.02);
    let hi = kind === "p" ? a.at(-1) : quant(a, 0.98);
    if (!(hi > lo)) hi = lo > 0 ? lo * 1.5 : lo + 1;
    return [lo, hi];
  }
  const views = new Map();
  function viewOf(L, kind) {
    if (!canUnit(L)) kind = "h";
    else if (kind === "h" && nativeKind(L) === "c") kind = "c";
    const key = L.id + "|" + kind;
    let V = views.get(key);
    if (V) return V;
    V = Object.create(L);
    const set = (k, v) => Object.defineProperty(V, k, { value: v, writable: true, configurable: true });
    const getter = (k, f) => Object.defineProperty(V, k, { get: f, configurable: true });
    set("base", L); set("kind", kind); set("agg", kind !== "h");
    views.set(key, V);
    if (kind === "h") return V;
    const U = UNIT[kind];
    set("unit", U);
    let uval, ucolor = null;
    if (L.bivar) {
      const m = kind === "c" ? { bivar: L.bivar, code: L.cityCode, color: (r) => L.color(r.centre) } : L.unitsView(U.recs) || { bivar: L.bivar, code: () => null, color: () => null };
      uval = m.code; ucolor = m.color; set("bivar", m.bivar);
    } else if (kind === "c" && nativeKind(L) === "c") uval = (r) => L.value(r.centre); // the lens as it always was
    else {
      uval = L.unitVal;
      if (L.unitFmt) { set("fmt", L.unitFmt); set("tick", L.unitTick); }
      if (L.unitRange) { getter("min", () => L.unitRange(kind)?.[0] ?? L.min); getter("max", () => L.unitRange(kind)?.[1] ?? L.max); }
      else { const [lo, hi] = unitRange(L, kind, U.recs.map(uval)); set("min", lo); set("max", hi); }
      set("zero", false);
    }
    if (L.bandsFor) getter("bands", () => L.bandsFor(kind)); // a time lens names its own bands for the unit on screen (timeline.js)
    else if (!L.bands && L.stops && !L.bivar) { // no official thresholds: thirds of the units, in plain words
      const a = U.recs.map(uval).filter((v) => v != null && !Number.isNaN(v)).sort((x, y) => x - y);
      if (a.length >= 9 && a[Math.floor(a.length / 3)] < a[Math.floor((2 * a.length) / 3)]) set("bands", [{ to: a[Math.floor(a.length / 3)], label: "낮음" }, { to: a[Math.floor((2 * a.length) / 3)], label: "보통" }, { to: Infinity, label: "높음" }]);
    }
    set("uval", uval); set("ucolor", ucolor);
    set("value", (i) => { const r = U.recs[U.idx[i]]; return r ? uval(r) : null; });
    if (ucolor) set("color", (i) => { const r = U.recs[U.idx[i]]; return r ? ucolor(r) : null; });
    return V;
  }
  // 자동: the unit follows the zoom. 시도 ↔ 시군구 is decided by how much of the country is on screen (scale ÷ the
  // scale that fits the whole country, so a phone and a desktop agree); 시군구 ↔ 칸 by the size of a tile (zs).
  // Each boundary has two thresholds, so a view resting near one does not flicker.
  const ZOOM = { cityIn: 2.4, cityOut: 2.0, hexIn: 16, hexOut: 13 };
  let autoLvl = 0, view = null, booted = false; // autoLvl: 0 시도, 1 시군구, 2 칸
  function autoLevel(fresh) {
    const r = cam.s / fitCam().s, zs = cam.s / K;
    if (fresh) autoLvl = r > (ZOOM.cityIn + ZOOM.cityOut) / 2 ? (zs > (ZOOM.hexIn + ZOOM.hexOut) / 2 ? 2 : 1) : 0;
    else {
      if (autoLvl === 0) { if (r > ZOOM.cityIn) autoLvl = 1; } else if (r < ZOOM.cityOut) autoLvl = 0;
      if (autoLvl === 1 && zs > ZOOM.hexIn) autoLvl = 2; else if (autoLvl === 2 && zs < ZOOM.hexOut) autoLvl = 1;
    }
  }
  function syncUnit() { // true when the view of the lens changed
    const L = curLens(), V = viewOf(L, state.unitPref === "auto" ? ["p", "c", "h"][autoLvl] : state.unitPref);
    if (V === view) return false;
    view = V; return true;
  }
  function setUnit(pref) {
    pref = ["p", "c", "h"].includes(pref) ? pref : "auto";
    if (pref === state.unitPref) return;
    state.unitPref = pref;
    if (fitted) autoLevel(true);
    syncUnit(); legend.render(); computeFills(); draw();
    hash?.push();
  }
  // the selected thing in the unit on screen: a province in 시도 mode (also the one a selected city belongs to)
  const selectedUnit = () => (view.kind === "p" ? state.province || (state.selected ? provById[state.selected.province] : null) : state.selected);
  // rank of a unit among its peers in the current view (1 = highest), recomputed when the fills are
  function rankIn(V, r) {
    if (!V.agg || !V.stops) return null;
    if (V._rkVer !== fillsVer) {
      V._rkVer = fillsVer;
      const a = V.unit.recs.map((x) => [x, V.uval(x)]).filter((x) => x[1] != null && !Number.isNaN(x[1])).sort((x, y) => y[1] - x[1]);
      V._rk = new Map(a.map(([x], k) => [x, k + 1])); V._rkN = a.length;
    }
    return V._rk.get(r) || null;
  }
  // short figure for banners: the lens value without its unit words
  const shortVal = (V, v) => (V.tick ? V.tick(v) : V.fmt(v)).replace(/( ha|명|만원)?(\/km²|\/㎡)?$/, "");

  function fillsFor(V, flt, highlight) {
    const L = V.base, out = seaFills.slice();
    if (V.agg) { // one colour per unit, then every tile takes its unit's colour
      const U = V.unit, col = U.recs.map((r) => {
        if (V.ucolor) { const c = V.ucolor(r); return c ? rgb(c) : NA.key; }
        const v = V.uval(r);
        if (v == null || Number.isNaN(v)) return NA.key;
        const c = V._ramp(lensT(V, v));
        return rgb(flt && (v < flt[0] || v >= flt[1]) ? mix(c, DIM, 0.86) : c);
      });
      for (const i of landIdx) out[i] = col[U.idx[i]] ?? NA.key;
    } else {
      let zeroFill = null;
      for (const i of landIdx) {
        if (L.id === "terrain") out[i] = terrainColor(W, TBASE, builtUp, i); // (world.js: the colours boot.js drew)
        else if (L.id === "political") {
          const p = provIdx[W.province[i]];
          const c = hexRgb(PROV_COLORS[p] || "#888888");
          out[i] = rgb(mix(c, [30, 40, 50], (W.owner[i] % 3) * 0.1 + 0.15));
        } else if (L.color) {
          const c = L.color(i);
          out[i] = c ? rgb(c) : NA.key;
        } else {
          const v = L.value(i);
          if (v == null || Number.isNaN(v)) { out[i] = L.zero ? (zeroFill ||= rgb(L._ramp(0))) : NA.key; continue; } // no data: hatched, never a ramp colour
          const c = L._ramp(lensT(L, v));
          out[i] = rgb(flt && (v < flt[0] || v >= flt[1]) ? mix(c, DIM, 0.86) : c);
        }
      }
    }
    if (highlight) { // a scene's cities keep their colour, the rest of the land recedes
      const memo = new Map();
      for (const i of landIdx) if (!highlight.has(W.owner[i])) {
        const f = out[i]; let d = memo.get(f);
        if (!d) memo.set(f, (d = rgb(mix(f === NA.key ? hexRgb(NA.fill) : f.match(/\d+/g).map(Number), DIM, 0.8))));
        out[i] = d;
      }
    }
    return out;
  }
  // fills are recomputed only when the lens, its unit, the year or the histogram filter changes
  function computeFills() {
    const V = view, L = V.base;
    fillsVer++;
    if (L.series) L._ramp = ramp(V.stops);
    fills = fillsFor(V, legend.filter, state.highlight);
    for (const l of lenses) if (l.stops && !l._ramp) l._ramp = ramp(l.stops);
  }
  for (const l of lenses) if (l.stops) l._ramp = ramp(l.stops);

  // ---- drawing ----
  let queued = false;
  function draw() { if (!queued) { queued = true; requestAnimationFrame(render); } }
  const toScreen = (x, y) => [(x - cam.x) * cam.s, (y - cam.y) * cam.s];

  // The map itself (tiles, glyphs, roads, rivers, borders) is drawn into an offscreen canvas and only redrawn when
  // the camera, lens or selection changes; hovering just blits it and draws the outline, icons and banners on top.
  function render() {
    queued = false;
    if (!canvas.width || !canvas.height || !view) return; // hidden or collapsed stage, or no lens set yet (boot.js's picture stays)
    clampCam();
    if (booted) { autoLevel(); if (syncUnit()) { legend.render(); computeFills(); } } // 자동 단위 follows the zoom
    const s = cam.s, zs = s / K; // zs = zoom in the units the thresholds were tuned in (px per 2.5 km)
    const unitP = view?.kind === "p";
    const k = G.corners;
    const key = [cam.x, cam.y, s, vw, vh, dpr, state.lens, fillsVer, state.showRoads, state.selected?.id, state.province?.id, state.dong?.k].join("|");
    if (key !== staticKey) {
      staticKey = key;
      hash?.later();
      if (sc.width !== canvas.width || sc.height !== canvas.height) { sc.width = canvas.width; sc.height = canvas.height; }
      ctx = sctx;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = TERRAIN_COLORS.ocean; ctx.fillRect(0, 0, vw, vh);
      const r0 = Math.max(0, Math.floor(cam.y / 1.5) - 1), r1 = Math.min(W.rows - 1, Math.ceil((cam.y + vh / s) / 1.5) + 1);
      const c0 = Math.max(0, Math.floor(cam.x / SQ3) - 1), c1 = Math.min(W.cols - 1, Math.ceil((cam.x + vw / s) / SQ3) + 1);
      ctx.setTransform(dpr * s, 0, 0, dpr * s, -cam.x * s * dpr, -cam.y * s * dpr);
      if (SUR) { // neighbouring land: one muted tone under everything, a faint coast line
        const x0 = cam.x, x1 = cam.x + vw / s, y0 = cam.y, y1 = cam.y + vh / s;
        ctx.beginPath();
        for (const p of SUR.polys) {
          const r = p.ring;
          let on = false;
          for (let j = 0; j < r.length; j += 8) if (r[j][0] > x0 - 60 && r[j][0] < x1 + 60 && r[j][1] > y0 - 60 && r[j][1] < y1 + 60) { on = true; break; }
          if (!on) continue;
          ctx.moveTo(r[0][0], r[0][1]);
          for (let j = 1; j < r.length; j++) ctx.lineTo(r[j][0], r[j][1]);
          ctx.closePath();
        }
        ctx.fillStyle = SURROUND_LAND; ctx.fill();
        ctx.strokeStyle = "rgba(232,239,233,.3)"; ctx.lineWidth = 1 / s; ctx.stroke();
      }
      const grow = 1 + 0.6 / s; // overlap hexes slightly to hide seams
      const byColor = new Map();
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const i = r * W.cols + c;
        if (W.owner[i] < 0 && W.terrain[i] === 0) continue; // deep ocean = background
        const f = fills[i];
        let a = byColor.get(f); if (!a) byColor.set(f, (a = [])); a.push(i);
      }
      const tiny = s < 3.2; // hexes this small are drawn as offset bricks: same tiling, a fraction of the path work
      for (const [f, arr] of byColor) {
        ctx.beginPath();
        if (tiny) {
          const hw = SQ3 / 2 + 0.3 / s;
          for (const i of arr) ctx.rect(G.cx[i] - hw, G.cy[i] - 0.75 - 0.3 / s, hw * 2, 1.5 + 0.6 / s);
        } else for (const i of arr) {
          const x = G.cx[i], y = G.cy[i];
          ctx.moveTo(x + k[0][0] * grow, y + k[0][1] * grow);
          for (let j = 1; j < 6; j++) ctx.lineTo(x + k[j][0] * grow, y + k[j][1] * grow);
          ctx.closePath();
        }
        if (f === NA.key) { naFill.setTransform(new DOMMatrix().scale(1 / s)); ctx.fillStyle = naFill; } else ctx.fillStyle = f;
        ctx.fill();
      }
      if (s > 14) { // hex grid lines when zoomed in
        ctx.beginPath();
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
          const i = r * W.cols + c; if (W.owner[i] < 0) continue;
          const x = G.cx[i], y = G.cy[i];
          ctx.moveTo(x + k[0][0], y + k[0][1]); for (let j = 1; j < 6; j++) ctx.lineTo(x + k[j][0], y + k[j][1]); ctx.closePath();
        }
        ctx.strokeStyle = "rgba(0,0,0,.12)"; ctx.lineWidth = 1 / s; ctx.stroke();
      }
      if (state.lens === "terrain" && s > 9) drawGlyphs(r0, r1, c0, c1);
      const lines = (arr, style, w) => {
        ctx.beginPath();
        for (let j = 0; j < arr.length; j += 4) { ctx.moveTo(arr[j], arr[j + 1]); ctx.lineTo(arr[j + 2], arr[j + 3]); }
        ctx.strokeStyle = style; ctx.lineWidth = w / s; ctx.lineCap = "round"; ctx.stroke();
      };
      lines(G.coastEdges, "rgba(232,239,233,.55)", zs > 6 ? 1.2 : 0.7);
      // Civ roads (고속도로) and railroads (간선철도)
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      if (state.showRoads && zs >= 3.5) {
        const poly = (arr) => { ctx.beginPath(); for (const ln of arr) { ctx.moveTo(ln[0][0], ln[0][1]); for (let j = 1; j < ln.length; j++) ctx.lineTo(ln[j][0], ln[j][1]); } };
        if (LY.railways) {
          poly(LY.railways); ctx.strokeStyle = "rgba(30,30,34,.75)"; ctx.lineWidth = Math.max(1.6, zs * 0.14) / s; ctx.stroke();
          if (zs > 9) { ctx.setLineDash([1.2 / s, 4 / s]); ctx.strokeStyle = "rgba(220,215,200,.9)"; ctx.lineWidth = Math.max(3.5, zs * 0.3) / s; ctx.stroke(); ctx.setLineDash([]); }
        }
        if (LY.motorways) {
          poly(LY.motorways); ctx.strokeStyle = "rgba(120,80,40,.55)"; ctx.lineWidth = Math.max(2.4, zs * 0.2) / s; ctx.stroke();
          ctx.strokeStyle = "rgba(226,196,140,.85)"; ctx.lineWidth = Math.max(1.2, zs * 0.1) / s; ctx.stroke();
        }
      }
      for (const rv of LY.rivers) {
        if (!rv.major && zs < 5) continue;
        ctx.beginPath();
        for (const ln of rv.lines) { ctx.moveTo(ln[0][0], ln[0][1]); for (let j = 1; j < ln.length; j++) ctx.lineTo(ln[j][0], ln[j][1]); }
        ctx.strokeStyle = state.lens === "terrain" ? "#5d9cc4" : "rgba(130,190,230,.7)";
        ctx.lineWidth = (rv.major ? Math.max(2, zs * 0.22) : Math.max(1, zs * 0.1)) / s; ctx.stroke();
      }
      if (state.lens === "terrain" || state.lens === "political") {
        ctx.setLineDash([3 / s, 3 / s]);
        lines(G.parkEdges, "rgba(170,230,150,.9)", zs > 10 ? 2 : 1.2);
        ctx.setLineDash([]);
      }
      // 시도 단위: no city borders, province borders drawn heavier over a dark casing
      if (zs > 3 && !unitP) lines(G.cityEdges, "rgba(20,20,20,.4)", zs > 10 ? 1.2 : 0.6);
      if (unitP) lines(G.provEdges, "rgba(15,23,30,.6)", zs > 10 ? 5.5 : 4);
      lines(G.provEdges, unitP ? "rgba(255,248,230,.95)" : "rgba(255,248,230,.85)", unitP ? (zs > 10 ? 3.4 : 2.2) : zs > 10 ? 3 : 1.6);
      if (state.highlight) for (const o of state.highlight) outlineCity(cityOfOwner(o), UI.pearl, 1.6);
      if (state.dong) { outlineCells(state.dong.cells, "rgba(15,23,30,.85)", 5); outlineCells(state.dong.cells, UI.pearl, 2.2); }
      if (state.province) {
        const e = provOutline(state.province);
        ctx.beginPath();
        for (let j = 0; j < e.length; j += 4) { ctx.moveTo(e[j], e[j + 1]); ctx.lineTo(e[j + 2], e[j + 3]); }
        ctx.lineJoin = "round"; ctx.lineCap = "round";
        ctx.strokeStyle = "rgba(15,23,30,.8)"; ctx.lineWidth = 6 / s; ctx.stroke();
        ctx.strokeStyle = "#9fd3c7"; ctx.lineWidth = 3 / s; ctx.stroke();
      }
      ctx = mainCtx;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(sc, 0, 0);
    if (state.hover >= 0 && W.owner[state.hover] >= 0) {
      ctx.setTransform(dpr * s, 0, 0, dpr * s, -cam.x * s * dpr, -cam.y * s * dpr);
      const i = state.hover; ctx.beginPath();
      const hp = unitP ? provByIdx[W.province[i]] : null;
      if (hp) { const e = provOutline(hp); for (let j = 0; j < e.length; j += 4) { ctx.moveTo(e[j], e[j + 1]); ctx.lineTo(e[j + 2], e[j + 3]); } ctx.lineCap = "round"; } // the whole 시도 lights up
      else { ctx.moveTo(G.cx[i] + k[0][0], G.cy[i] + k[0][1]); for (let j = 1; j < 6; j++) ctx.lineTo(G.cx[i] + k[j][0], G.cy[i] + k[j][1]); ctx.closePath(); }
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 2 / s; ctx.stroke();
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Everything drawn over the tiles claims its place in one registry (`placer`), in order of importance: the floating
    // panels, the open city's banner, the other banners, wonders and their names, parks and heritage sites, facility
    // badges, institution logos. Banners are laid out first and painted last, so they win their spots and stay on top;
    // the open city's outline goes over the markers and under the banners.
    placer = makePlacer(uiBoxes());
    claimWonders();
    const paintBanners = layoutBanners();
    drawSurroundLabels();
    drawIcons();
    for (const h of LG.drawPlaces(ctx, { toScreen, G, s: cam.s / K, vw, vh, avoid: placer.raw, selected: state.selected })) iconHits.push(h); // (logos.js claims its own boxes in the placer)
    if (state.selected) { // dark casing, then the nacre line
      ctx.setTransform(dpr * s, 0, 0, dpr * s, -cam.x * s * dpr, -cam.y * s * dpr);
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      outlineCells(state.selected.cells, "rgba(15,23,30,.9)", 6.5); outlineCells(state.selected.cells, UI.nacre, 3.2);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    paintBanners();
    drawMinimapView();
  }

  function drawGlyphs(r0, r1, c0, c1) {
    const s = cam.s;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = r * W.cols + c; if (W.owner[i] < 0) continue;
      const t = W.terrain[i], x = G.cx[i], y = G.cy[i];
      if (builtUp(i)) {
        // blocks of a built-up district
        ctx.fillStyle = "rgba(235,228,214,.75)";
        const b = 0.16;
        for (const [ox, oy] of [[-0.3, -0.1], [0.05, -0.3], [0.3, 0.05], [-0.1, 0.25]]) ctx.fillRect(x + ox - b / 2, y + oy - b / 2, b, b * 1.2);
        continue;
      }
      if (t === 5) {
        ctx.beginPath(); ctx.moveTo(x - 0.55, y + 0.35); ctx.lineTo(x - 0.1, y - 0.45); ctx.lineTo(x + 0.15, y - 0.05); ctx.lineTo(x + 0.3, y - 0.25); ctx.lineTo(x + 0.6, y + 0.35); ctx.closePath();
        ctx.fillStyle = "rgba(70,62,55,.55)"; ctx.fill();
        if (W.feature[i] === 2) { ctx.beginPath(); ctx.moveTo(x - 0.26, y - 0.15); ctx.lineTo(x - 0.1, y - 0.45); ctx.lineTo(x + 0.04, y - 0.18); ctx.closePath(); ctx.fillStyle = "#f4f6f7"; ctx.fill(); }
      } else if (W.feature[i] === 1) {
        ctx.fillStyle = "rgba(28,60,32,.55)";
        for (const [ox, oy] of [[-0.35, 0.05], [0.0, -0.25], [0.32, 0.1], [0.02, 0.32]]) {
          ctx.beginPath(); ctx.moveTo(x + ox, y + oy - 0.22); ctx.lineTo(x + ox + 0.14, y + oy + 0.1); ctx.lineTo(x + ox - 0.14, y + oy + 0.1); ctx.closePath(); ctx.fill();
        }
      } else if (t === 4) {
        ctx.beginPath(); ctx.arc(x, y + 0.35, 0.45, Math.PI * 1.15, Math.PI * 1.85); ctx.strokeStyle = "rgba(50,55,30,.5)"; ctx.lineWidth = 1.5 / s; ctx.stroke();
      } else if (t === 2 && s > 16) {
        ctx.strokeStyle = "rgba(230,215,120,.45)"; ctx.lineWidth = 1 / s; ctx.beginPath();
        for (const oy of [-0.2, 0.05, 0.3]) { ctx.moveTo(x - 0.35, y + oy); ctx.lineTo(x + 0.35, y + oy); }
        ctx.stroke();
      }
    }
  }

  const outlineCity = (city, color, w) => outlineCells(city.cells, color, w);
  function outlineCells(list, color, w) {
    const cells = new Set(list);
    ctx.beginPath();
    for (const i of list) for (const j of G.nb(i)) if (!cells.has(j)) {
      const dx = G.cx[j] - G.cx[i], dy = G.cy[j] - G.cy[i];
      const sc = G.corners.map((p, k) => [p[0] * dx + p[1] * dy, k]).sort((a, b) => b[0] - a[0]);
      const a = G.corners[sc[0][1]], b = G.corners[sc[1][1]];
      ctx.moveTo(G.cx[i] + a[0], G.cy[i] + a[1]); ctx.lineTo(G.cx[i] + b[0], G.cy[i] + b[1]);
    }
    ctx.strokeStyle = color; ctx.lineWidth = w / cam.s; ctx.stroke();
  }

  // outer boundary of a province (edges shared with another province or the sea), computed once per province
  const provOutlines = {};
  function provOutline(p) {
    if (provOutlines[p.id]) return provOutlines[p.id];
    const idx = provIdx.indexOf(p.id), out = [];
    for (const i of landIdx) {
      if (W.province[i] !== idx) continue;
      for (const j of G.nb(i)) if (W.province[j] !== idx) {
        const dx = G.cx[j] - G.cx[i], dy = G.cy[j] - G.cy[i];
        const sc2 = G.corners.map((q, k) => [q[0] * dx + q[1] * dy, k]).sort((a, b) => b[0] - a[0]);
        const a = G.corners[sc2[0][1]], b = G.corners[sc2[1][1]];
        out.push(G.cx[i] + a[0], G.cy[i] + a[1], G.cx[i] + b[0], G.cy[i] + b[1]);
      }
    }
    return (provOutlines[p.id] = new Float32Array(out));
  }

  // ---- wonders and facility badges ----
  const POWER = Object.fromEntries(Object.entries({ nuclear: ["원", "원자력"], coal: ["탄", "석탄"], gas: ["가", "가스"], hydro: ["수", "수력"], oil: ["유", "석유"], wind: ["풍", "풍력"], solar: ["양", "태양광"], other: ["전", "기타"] })
    .map(([k, [ch, label]]) => [k, [ch, POWER_COLORS[k], label]]));
  const FAC = Object.fromEntries(Object.entries({ university: ["대", "대학"], airport: ["공", "공항"], port: ["항", "항만"], station: ["역", "KTX역"] }).map(([k, [ch, label]]) => [k, [ch, FAC_COLORS[k], label]]));
  const iconsByCell = new Map();
  function indexFacilities() { iconsByCell.clear(); for (const f of LY.facilities) { let a = iconsByCell.get(f.cell); if (!a) iconsByCell.set(f.cell, (a = [])); a.push(f); } }
  // ---- one screen-space registry per frame: a box is placed only where nothing placed before it sits ----
  // `boxes` lists what was placed as { kind, name, box: [x0, y0, x1, y1], priority }; `raw` is every taken rectangle,
  // the floating panels included (the form logos.js takes as `avoid`). tryPlace(box, kind, name) claims a free box.
  const PRIO = { ui: 0, wonder: 1, selected: 2, banner: 3, pin: 3, label: 4, site: 5, facility: 6, logo: 7 };
  function makePlacer(ui = []) {
    const raw = ui.slice(), boxes = [];
    const free = (b) => !raw.some((p) => !(b[2] < p[0] || b[0] > p[2] || b[3] < p[1] || b[1] > p[3]));
    const add = (b, kind = "logo", name = "") => { if (typeof kind === "number") kind = "logo"; raw.push(b); boxes.push({ kind, name, box: b, priority: PRIO[kind] ?? PRIO.logo }); return true; }; // (logos.js passes a number for its priority)
    // a name cut in half by the map's edge (under the top bar, off the side) is worse than no name
    const cut = (b, kind) => (kind === "banner" || kind === "selected" || kind === "label") && b[2] > 0 && b[0] < vw && b[3] > 0 && b[1] < vh && b[1] < 0;
    return { boxes, raw, free, add, tryPlace: (b, kind, name) => !cut(b, kind) && free(b) && add(b, kind, name) };
  }
  let placer = makePlacer();
  // tiles on either side of the open city's border: markers stay off them so the outline reads
  let rimOf = null, rim = new Set();
  function rimCells(c) {
    if (c === rimOf) return rim;
    rimOf = c; rim = new Set();
    if (c) { const own = new Set(c.cells); for (const i of c.cells) for (const j of G.nb(i)) if (!own.has(j)) { rim.add(i); rim.add(j); } }
    return rim;
  }
  let wonderSpots = [];
  function claimWonders() {
    wonderSpots = [];
    const r = cam.s / K >= 10 ? 10 : 7;
    for (const w of LY.wonders) {
      const [x, y] = toScreen(G.cx[w.cell], G.cy[w.cell]);
      if (x < -60 || y < -30 || x > vw + 60 || y > vh + 30) continue;
      if (placer.tryPlace([x - r, y - r, x + r, y + r], "wonder", w.name)) wonderSpots.push({ w, x, y, r });
    }
  }
  let iconHits = [];
  // Names of seas, far islands and neighbours (Korean usage: 동해, 독도). Islands that are easy to miss get a mark.
  function drawSurroundLabels() {
    if (!SUR) return;
    const zs = cam.s / K;
    ctx.save();
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const l of SUR.labels) {
      const [x, y] = toScreen(l.x, l.y);
      const sea = l.kind === "sea" || l.kind === "strait", country = l.kind === "country";
      if (sea || country ? (x < -40 || y < -20 || x > vw + 40 || y > vh + 20) : (x < 2 || y < 2 || x > vw - 2 || y > vh - 2)) continue;
      if ((l.kind === "strait" || l.kind === "reef" || l.kind === "foreign-island") && zs < 4) continue;
      if (l.kind === "island" && !/독도|울릉도|백령도/.test(l.text) && zs < 5) continue;
      const size = sea ? (l.kind === "sea" ? 15 : 12) : country ? 13 : 11.5;
      ctx.font = `${sea ? "400" : "700"} ${size}px "Gowun Batang", serif`;
      const tw = ctx.measureText(l.text).width + (sea ? l.text.length * 6 : 0);
      const dotted = !sea && !country;
      let tx = x, ty = y;
      if (dotted) {
        // an island's name goes above, left, right or below its mark, always whole and inside the map
        const must = /독도|울릉도|백령도/.test(l.text);
        const half = tw / 2 + 4, inX = (v) => Math.min(vw - half, Math.max(half, v)), inY = (v) => Math.min(vh - 10, Math.max(10, v));
        const spots = [[x, y - 11], [x - half - 6, y], [x + half + 6, y], [x, y + 12]].map(([a, b]) => [inX(a), inY(b)]);
        let placed = false;
        for (const [a, b] of spots) {
          if (Math.abs(a - x) < 4 && Math.abs(b - y) < 7) continue; // would sit on the mark itself
          if (placer.tryPlace([a - tw / 2 - 3, b - size / 2 - 2, a + tw / 2 + 3, b + size / 2 + 2], "label", l.text)) { tx = a; ty = b; placed = true; break; }
        }
        if (!placed) {
          if (!must) continue;
          [tx, ty] = spots.find(([a, b]) => !(Math.abs(a - x) < 4 && Math.abs(b - y) < 7)) || spots[0];
          placer.add([tx - tw / 2 - 3, ty - size / 2 - 2, tx + tw / 2 + 3, ty + size / 2 + 2], "label", l.text); // these three are always named
        }
      } else if (!placer.tryPlace([x - tw / 2 - 3, y - size / 2 - 2, x + tw / 2 + 3, y + size / 2 + 2], "label", l.text)) continue;
      if (dotted) { // the island itself: a small ring so 독도 can be found at any zoom
        ctx.beginPath(); ctx.arc(x, y, l.text === "독도" ? 3.2 : 2.4, 0, Math.PI * 2);
        ctx.fillStyle = "#e8efe9"; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = "rgba(10,16,22,.85)"; ctx.stroke();
      }
      if (sea) { ctx.fillStyle = "rgba(190,214,228,.62)"; if ("letterSpacing" in ctx) ctx.letterSpacing = "6px"; }
      else if (country) ctx.fillStyle = "rgba(232,239,233,.42)";
      else { ctx.lineWidth = 3; ctx.strokeStyle = "rgba(15,23,30,.8)"; ctx.strokeText(l.text, tx, ty); ctx.fillStyle = "#e8efe9"; }
      ctx.fillText(l.text, tx, ty);
      if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
    }
    ctx.restore();
  }
  function drawIcons() {
    iconHits = [];
    const s = cam.s / K, clear = rimCells(state.selected);
    // wonders hold their tiles before any banner is laid out (claimWonders); the name takes the first free place below,
    // above or beside the badge, or is left out
    for (const { w, x, y, r } of wonderSpots) {
      ctx.beginPath();
      for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k + Math.PI / 6; ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
      ctx.closePath(); ctx.fillStyle = "#e4c66b"; ctx.fill(); ctx.strokeStyle = "#3b2a0a"; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.beginPath();
      for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + Math.PI / 5 * k, rr = k % 2 ? r * 0.28 : r * 0.62; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      ctx.closePath(); ctx.fillStyle = "#7a2f1f"; ctx.fill();
      if (s >= 11) {
        ctx.font = `700 11px "Gowun Batang", serif`; ctx.textBaseline = "middle";
        const tw = ctx.measureText(w.name).width;
        for (const [lx, ly, al] of [[x, y + r + 8, "center"], [x, y - r - 8, "center"], [x + r + 4, y, "left"], [x - r - 4, y, "right"]]) {
          const x0 = al === "center" ? lx - tw / 2 : al === "left" ? lx : lx - tw;
          if (!placer.tryPlace([x0 - 2, ly - 7, x0 + tw + 2, ly + 7], "label", w.name)) continue;
          ctx.textAlign = al; ctx.lineWidth = 3; ctx.strokeStyle = "rgba(15,23,30,.85)"; ctx.strokeText(w.name, lx, ly);
          ctx.fillStyle = "#f1dc96"; ctx.fillText(w.name, lx, ly);
          break;
        }
      }
      iconHits.push({ x, y, r, wonder: w });
    }
    for (const h of LG.drawLayers(ctx, { toScreen, G, s, vw, vh, LY, selected: state.selected, avoid: placer.raw })) { iconHits.push(h); placer.tryPlace([h.x - h.r, h.y - h.r, h.x + h.r, h.y + h.r], "site", (h.park || h.site)?.name); } // national parks, heritage sites
    const badge = (x, y, ch, color, r) => {
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
      ctx.lineWidth = 1.2; ctx.strokeStyle = "rgba(10,16,22,.85)"; ctx.stroke();
      ctx.fillStyle = inkOn(color); ctx.font = `700 ${Math.round(r * 1.15)}px Pretendard Variable, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(ch, x, y + 0.5);
    };
    if (s < 5) return;
    const r = s >= 14 ? 8 : 6.5, unis = [];
    const spots = (x, y) => [[x, y], [x + r * 1.5, y - r * 1.2], [x - r * 1.5, y - r * 1.2], [x + r * 1.5, y + r * 1.2], [x - r * 1.5, y + r * 1.2]];
    // power plants, airports, ports and stations first (fewer, and each is one of a kind); a badge that finds no free place near its tile is left out
    for (const [cell, fs] of iconsByCell) {
      if (clear.has(cell)) continue;
      const [x, y] = toScreen(G.cx[cell], G.cy[cell]);
      if (x < -20 || y < -20 || x > vw + 20 || y > vh + 20) continue;
      for (const f of fs) {
        if (!(s >= 9 || (f.kind === "power" && (f.source === "nuclear" || f.mw >= 2000)) || (f.kind === "airport" && /국제/.test(f.name)))) continue;
        if (f.kind === "university") { unis.push({ f, x, y }); continue; }
        const [ch, color] = f.kind === "power" ? POWER[f.source] || POWER.other : FAC[f.kind];
        for (const [px, py] of spots(x, y)) {
          if (!placer.tryPlace([px - r, py - r, px + r, py + r], "facility", f.name)) continue;
          LG.badge(ctx, f, px, py, r, color, inkOn(color), s) || badge(px, py, ch, color, r); // logos.js: Lucide glyph
          iconHits.push({ x: px, y: py, r, f });
          break;
        }
      }
    }
    // universities: campuses within a few badge widths of each other share one "대 n" badge (its tip lists them)
    const groups = [], reach = r * 3.2;
    for (const u of unis) {
      const g = groups.find((g) => Math.abs(g.x / g.list.length - u.x) < reach && Math.abs(g.y / g.list.length - u.y) < reach);
      if (g) { g.x += u.x; g.y += u.y; g.list.push(u.f); } else groups.push({ x: u.x, y: u.y, list: [u.f] });
    }
    const [uch, ucolor] = FAC.university;
    for (const g of groups.sort((a, b) => b.list.length - a.list.length)) {
      const n = g.list.length, x = g.x / n, y = g.y / n, rr = n > 1 ? r + 2 : r;
      for (const [px, py] of spots(x, y)) {
        if (!placer.tryPlace([px - rr, py - rr, px + rr, py + rr], "facility", n > 1 ? `대학 ${n}곳` : g.list[0].name)) continue;
        if (n > 1) { badge(px, py, uch, ucolor, rr); ctx.font = "700 9px Pretendard Variable, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.beginPath(); ctx.arc(px + rr * 0.8, py - rr * 0.8, 6.5, 0, Math.PI * 2); ctx.fillStyle = "#0f171e"; ctx.fill(); ctx.strokeStyle = ucolor; ctx.lineWidth = 1; ctx.stroke(); ctx.fillStyle = "#e8efe9"; ctx.fillText(String(n), px + rr * 0.8, py - rr * 0.8 + 0.5);
          iconHits.push({ x: px, y: py, r: rr, unis: g.list });
        } else { LG.badge(ctx, g.list[0], px, py, r, ucolor, inkOn(ucolor), s) || badge(px, py, uch, ucolor, r); iconHits.push({ x: px, y: py, r, f: g.list[0] }); }
        break;
      }
    }
  }
  const iconAt = (x, y) => iconHits.slice().reverse().find((h) => (h.x - x) ** 2 + (h.y - y) ** 2 <= (h.r + 2) ** 2);

  let bannerHits = [];
  const byPop = [...cities].sort((a, b) => b.population - a.population);
  // zoomed out, the 자치구 of one metro share a single banner ("서울", "부산") (banner.js)
  const metros = makeMetros(cities, G);
  const byPopOverview = [...cities.filter((c) => !c.metro), ...Object.values(metros)].sort((a, b) => b.population - a.population);
  const provByPop = [...provinces].sort((a, b) => b.population - a.population);
  // a metro banner stands for a whole 시도 when that 시도 is nothing but the metro's 자치구 (서울, 부산 …; not 광주)
  for (const m of Object.values(metros)) { const p = provById[m.province]; m.prov = p && p.cities.length === m.members.length ? p : null; }
  // Banners follow the 비교 단위: one per 시도 (at its `centre`) in 시도 mode, cities otherwise. With a value lens on,
  // the chip shows that unit's value of the lens; 지형 and 행정구역 keep the Civ size number.
  // the floating panels, in canvas coordinates: a banner under one of them is moved (시도) or left out (city)
  const UI_BOXES = ["#lens-dock", "#legend", "#scene-strip", "#minimap", "#timebar", "#btn-about", "#hint", "#city-panel"].map($);
  function uiBoxes() {
    const o = canvas.getBoundingClientRect(), out = [];
    for (const el of UI_BOXES) { if (!el || el.hidden) continue; const r = el.getBoundingClientRect(); if (r.width && r.height) out.push([r.left - o.left - 2, r.top - o.top - 2, r.right - o.left + 2, r.bottom - o.top + 2]); }
    return out;
  }
  // cities that share a border with a city, most populous first (worked out once per city)
  const nbCities = new Map();
  function neighboursOf(c) {
    let a = nbCities.get(c);
    if (!a) { const own = W.owner[c.centre], set = new Set(); for (const i of c.cells) for (const j of G.nb(i)) { const o = W.owner[j]; if (o >= 0 && o !== own) set.add(cityOfOwner(o)); } nbCities.set(c, (a = [...set].sort((x, y) => y.population - x.population))); }
    return a;
  }
  // decides where every banner goes (claiming the places in `placer`) and returns the function that paints them
  function layoutBanners() {
    bannerHits = [];
    const s = cam.s / K;
    const V = view, L = V.base, unitP = V.kind === "p";
    const BV = V.stops && !V.bivar ? (V.agg ? V : L.unitVal ? viewOf(L, "c") : null) : null; // where a banner's figure comes from
    const figure = (c) => {
      if (BV) {
        const v = c.isMetro ? (c.prov && L.unitVal ? L.unitVal(c.prov) : null) : c.isProv ? V.uval(c) : BV.uval?.(c);
        if (v != null && !Number.isNaN(v)) return shortVal(BV, v);
        if (!c.isMetro) return "–";
      }
      return String(citySize(TL && !c.isMetro && L.series ? TL.popAt(c) : c.population));
    };
    const hit = (b) => !placer.free(b);
    const zoomedOut = s < 7, leads = [], todo = [];
    // phones in 시도 mode: sixteen named banners do not fit a 390px map, so each 시도 gets a chip with its value alone on
    // its pin, largest first; one that would cover another is left out (a tap on the 시도 and the ranking still reach it)
    const compact = unitP && vw <= 760;
    // largest first, so the big places win a contested spot; the city that is open goes before all of them, and the
    // cities around it next, so its neighbours are named before a far-away big city takes the room
    const order = unitP ? provByPop : zoomedOut ? byPopOverview : byPop, first = !unitP && state.selected && order.includes(state.selected) ? state.selected : null;
    const head = first ? [first, ...neighboursOf(first).filter((c) => order.includes(c))] : [], inHead = new Set(head);
    for (const c of first ? [...head, ...order.filter((c) => !inHead.has(c))] : order) {
      const [x, y] = toScreen(G.cx[c.centre], G.cy[c.centre]);
      if (x < -80 || y < -30 || x > vw + 80 || y > vh + 30) continue;
      const big = unitP || c.population > 1e6;
      const label = unitP ? c.short : bannerLabel(c);
      const fig = figure(c);
      const mb = measureBanner(ctx, label, fig, big), sizeW = mb.sizeW, h = mb.h; // (banner.js: the plate boot.js drew)
      const w = compact ? sizeW : mb.w;
      const logoW = compact ? 0 : unitP ? (vw > 760 && LG.provEntry(c.id) ? h * 0.95 : 0) : LG.cityEntry(c) ? h * 0.95 : 0; // (entry only: the image is fetched when the banner is actually drawn) // the emblem sits left of the banner
      const gap = Math.max(4, s * 0.6);
      // 시도 banners are all shown: one that would cover another moves below, right or left of its pin
      const spots = [compact ? [x - w / 2, y - h / 2] : [x - w / 2, y - h - gap]];
      if (compact) { /* on the pin or not at all */ }
      else if (!unitP) { if (c === first || placer.boxes.some((q) => q.kind === "wonder" && Math.abs(q.box[0] + q.box[2] - 2 * x) < w + 24 && Math.abs(q.box[1] + q.box[3] - 2 * y) < 2 * (h + gap) + 24)) spots.push([x - w / 2, y + gap + 1], [x + gap + logoW, y - h / 2], [x - w - gap, y - h / 2]); } // beside or below its pin only when a wonder holds the place above (the open city may always)
      else for (const d of [1, 2.2, 3.4, 4.6, 6, 8]) { // rings of places around the pin, nearest first
        const dy = (h + 4) * d, dx = w / 2 + gap + logoW + (d - 1) * 14;
        spots.push([x - w / 2, y + gap + dy - h - 4], [x + gap + logoW + (d - 1) * 14, y - h / 2], [x - w - gap - (d - 1) * 14, y - h / 2], [x - w / 2, y - gap - dy - (d > 1 ? 0 : h)],
          [x - w / 2 + dx, y - h / 2 - dy], [x - w / 2 - dx, y - h / 2 - dy], [x - w / 2 + dx, y - h / 2 + dy], [x - w / 2 - dx, y - h / 2 + dy]);
      }
      let bx, by, box = null;
      for (const [sx, sy] of spots) {
        const b = [sx - 2 - logoW, sy - 2, sx + w + 2, sy + h + 2]; // left edge includes the logo emblem, if any
        if (unitP && (((b[0] < 2 || b[2] > vw - 2) && x > 40 && x < vw - 40) || ((b[1] < 2 || b[3] > vh - 2) && y > 30 && y < vh - 30))) continue; // a 시도 banner stays whole on screen
        if (!unitP && b[1] < 0 && b[3] > 0) continue; // never a name cut in half under the top bar
        if (!hit(b)) { bx = sx; by = sy; box = b; break; }
      }
      if (!box) { if (!unitP || compact) continue; [bx, by] = spots[0]; box = [bx - 2 - logoW, by - 2, bx + w + 2, by + h + 2]; }
      if (!unitP && s < 4 && c.population < 3e5) continue;
      placer.add(box, c === first ? "selected" : "banner", c.name);
      if (!compact) placer.tryPlace([x - 3, y - 3, x + 3, y + 3], "pin", c.name);
      const pc = PROV_COLORS[unitP ? c.id : c.province] || "#777";
      if (unitP && (bx !== spots[0][0] || by !== spots[0][1])) leads.push(() => { // a moved banner keeps a line to its pin
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(Math.min(bx + w, Math.max(bx, x)), Math.min(by + h, Math.max(by, y)));
        ctx.strokeStyle = "rgba(15,23,30,.9)"; ctx.lineWidth = 3; ctx.stroke(); ctx.strokeStyle = "rgba(232,239,233,.9)"; ctx.lineWidth = 1.2; ctx.stroke();
      });
      if (compact) todo.push(() => {
        ctx.fillStyle = pc; roundRect(bx, by, w, h, 4); ctx.fill();
        ctx.strokeStyle = state.province === c ? "#e8efe9" : "rgba(15,23,30,.9)"; ctx.lineWidth = state.province === c ? 2 : 1.2; ctx.stroke();
        ctx.fillStyle = inkOn(pc); ctx.font = `700 11.5px Pretendard Variable, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(fig, bx + w / 2, by + h / 2 + 0.5);
      });
      else todo.push(() => {
      paintBanner(ctx, { bx, by, w, h, sizeW, big, fig, label, pc, on: unitP ? state.province === c : state.selected === c });
      if (unitP) { if (logoW) LG.drawProvEmblem(ctx, c.id, bx - h * 0.5, by + h / 2, h * 0.44, pc); }
      else LG.drawCityEmblem(ctx, c, bx - h * 0.5, by + h / 2, h * 0.44, pc);
      paintPin(ctx, x, y, s, pc); // pin to the centre hex
      });
      bannerHits.push(unitP ? { box, prov: c } : { box, city: c });
    }
    return () => { for (const f of leads) f(); for (const f of todo) f(); };
  }
  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }

  // ---- minimap ----
  const mm = $("#minimap"), mctx = mm.getContext("2d");
  const mmBase = document.createElement("canvas"); mmBase.width = mm.width; mmBase.height = mm.height;
  const mms = Math.min(mm.width / G.width, mm.height / G.height) * 0.94;
  const mmo = [(mm.width - G.width * mms) / 2, (mm.height - G.height * mms) / 2];
  {
    const b = mmBase.getContext("2d");
    for (let i = 0; i < G.n; i++) if (W.owner[i] >= 0) {
      b.fillStyle = PROV_COLORS[provIdx[W.province[i]]] || "#888";
      b.fillRect(mmo[0] + G.cx[i] * mms - 1, mmo[1] + G.cy[i] * mms - 1, 2.2, 2.2);
    }
  }
  function drawMinimapView() {
    mctx.clearRect(0, 0, mm.width, mm.height); mctx.drawImage(mmBase, 0, 0);
    // the view rectangle, kept inside the minimap (zoomed out, the window shows more sea than the minimap has)
    const x0 = Math.max(1, mmo[0] + cam.x * mms), y0 = Math.max(1, mmo[1] + cam.y * mms);
    const x1 = Math.min(mm.width - 1, mmo[0] + (cam.x + vw / cam.s) * mms), y1 = Math.min(mm.height - 1, mmo[1] + (cam.y + vh / cam.s) * mms);
    if (x1 - x0 < 2 || y1 - y0 < 2) return;
    mctx.strokeStyle = "#fff"; mctx.lineWidth = 1.2;
    mctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  }
  mm.addEventListener("pointerdown", (e) => {
    const r = mm.getBoundingClientRect();
    const wx = (e.clientX - r.left - mmo[0]) / mms, wy = (e.clientY - r.top - mmo[1]) / mms;
    cam.x = wx - vw / cam.s / 2; cam.y = wy - vh / cam.s / 2; draw();
  });

  // ---- interaction ----
  // one pointer pans (or, without moving, picks); two pointers pinch: the world point under their midpoint stays
  // under it while the distance between them sets the scale. touch-action: none on the canvas keeps the page still.
  let drag = null, pinch = null;
  const pts = new Map();
  const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const pinchNow = () => { const [a, b] = [...pts.values()]; return { d: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])), mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2 }; };
  canvas.addEventListener("pointerdown", (e) => {
    pts.set(e.pointerId, local(e));
    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    intro?.dismiss(); panAnim = 0; hideChip();
    if (pts.size === 2) { const p = pinchNow(); pinch = { d: p.d, s: cam.s, wx: p.mx / cam.s + cam.x, wy: p.my / cam.s + cam.y }; drag = null; hideTip(); return; }
    if (pts.size === 1) drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false };
  });
  canvas.addEventListener("pointermove", (e) => {
    const [mx, my] = local(e);
    if (pts.has(e.pointerId)) pts.set(e.pointerId, [mx, my]);
    if (pinch && pts.size >= 2) {
      const p = pinchNow();
      cam.s = Math.min(60, Math.max(0.5, pinch.s * (p.d / pinch.d)));
      cam.x = pinch.wx - p.mx / cam.s; cam.y = pinch.wy - p.my / cam.s; draw(); return;
    }
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > (e.pointerType === "touch" ? 8 : 3)) { drag.moved = true; canvas.classList.add("dragging"); }
      if (drag.moved) { cam.x = drag.cx - dx / cam.s; cam.y = drag.cy - dy / cam.s; hideTip(); draw(); }
      return;
    }
    if (e.pointerType === "touch" || !view) return; // no hover on touch: a tap opens the city (nor before the map answers)
    const i = pickHex(W, mx / cam.s + cam.x, my / cam.s + cam.y);
    if (i !== state.hover) { state.hover = i; draw(); legend.setHover(i >= 0 && W.owner[i] >= 0 && view.stops && !view.bivar ? view.value(i) : null); }
    const b = bannerAt(mx, my), ic = !b && iconAt(mx, my), fl = !b && !ic && flows.mode && flows.flowAt(mx, my);
    if (fl) { tip.innerHTML = flows.describe(fl); placeTip(mx, my); return; }
    if (b?.prov) showUnitTip(b.prov, mx, my, "눌러서 시도 보기");
    else if (b && b.city.isMetro) { tip.innerHTML = `<div class="t-head">${b.city.name}</div><div class="row"><span>인구</span><b>${fmt(b.city.population)}명</b></div><div class="t-sub">자치구 ${b.city.members.length}곳 · 눌러서 확대</div>`; placeTip(mx, my); }
    else if (b) showUnitTip(b.city, mx, my, "눌러서 도시 보기"); else if (ic) showIconTip(ic, mx, my); else if (i >= 0 && W.owner[i] >= 0) showCellTip(i, mx, my, e.shiftKey); else hideTip();
  });
  const endPointer = (e) => {
    const [mx, my] = local(e);
    pts.delete(e.pointerId);
    canvas.classList.remove("dragging");
    if (pinch) { if (pts.size < 2) pinch = null; drag = null; return; } // the finger left over from a pinch neither pans nor taps
    if (drag && !drag.moved && e.type === "pointerup" && view) {
      const b = bannerAt(mx, my);
      const i = pickHex(W, mx / cam.s + cam.x, my / cam.s + cam.y);
      const touch = e.pointerType === "touch";
      if (touch) sheetFull = false; // a tap on the map opens the sheet at its lower height
      if (b?.prov) { openProvince(b.prov, false); if (touch) tapChip(b.prov.centre, mx, my); drag = null; return; }
      // 시도 단위: the first click opens the 시도, a second click on it (or shift-click) reaches the city under the pointer
      if (!b && view.kind === "p" && !e.shiftKey && i >= 0 && W.owner[i] >= 0) {
        const p = provByIdx[W.province[i]];
        if (p && state.province !== p) { openProvince(p, false); if (touch) tapChip(i, mx, my); drag = null; return; }
      }
      if (b && b.city.isMetro) { // zoom to the metro so its 자치구 banners appear
        const m = b.city;
        cam.s = 7.5 * K;
        cam.x = G.cx[m.centre] - vw / cam.s / 2; cam.y = G.cy[m.centre] - vh / cam.s / 2;
        drag = null; draw(); return;
      }
      const c = b ? b.city : i >= 0 ? cityOfOwner(W.owner[i]) : null;
      if (c) { hint?.dismiss(); openCity(c); if (touch) tapChip(b ? c.centre : i, mx, my); } else closeCity();
    }
    drag = null;
  };
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);
  canvas.addEventListener("gesturestart", (e) => e.preventDefault()); // Safari's own page pinch
  canvas.addEventListener("pointerleave", () => { if (chipTimer) return; state.hover = -1; hideTip(); draw(); legend.setHover(null); }); // (a lifted finger also "leaves": the tap's chip stays its two seconds)
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
  }, { passive: false });
  function zoomAt(mx, my, f) {
    const wx = mx / cam.s + cam.x, wy = my / cam.s + cam.y;
    cam.s = Math.min(60, Math.max(0.5, cam.s * f));
    cam.x = wx - mx / cam.s; cam.y = wy - my / cam.s; draw();
  }
  // keyboard on the focused map: arrows move it (on a time lens ← → belong to the year), + and − zoom from anywhere (help.js)
  canvas.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const d = { ArrowLeft: [-80, 0], ArrowRight: [80, 0], ArrowUp: [0, -80], ArrowDown: [0, 80] }[e.key];
    if (!d || (d[0] && onTime())) return;
    cam.x += d[0] / cam.s; cam.y += d[1] / cam.s; draw();
    e.preventDefault(); e.stopPropagation();
  });
  const bannerAt = (x, y) => bannerHits.find((b) => x >= b.box[0] && x <= b.box[2] && y >= b.box[1] && y <= b.box[3]);

  // ---- tooltip ----
  const tip = $("#tooltip");
  const TIP_KEYS = ["elev_max", "river", "temp", "precip", "heritage", "national_treasure", "median_age", "yields.food", "yields.production", "yields.gold", "yields.science", "yields.culture"];
  // the tip sits diagonally off the pointer and flips at the edges, so it never covers the tile it describes
  function placeTip(x, y, right = vw, bottom = vh) { // (right, bottom: the edge of what a panel leaves free)
    tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight, gap = 18;
    let left = x + gap, top = y + gap;
    if (left + w > right - 8) left = x - gap - w;
    if (top + h > bottom - 8) top = y - gap - h;
    tip.style.left = Math.max(8, left) + "px";
    tip.style.top = Math.max(8, top) + "px";
  }
  function hideTip() { tip.hidden = true; }
  // ---- touch: a tap has no hover, so the tile's unit, lens value and band show in a chip by the finger for two
  // seconds while the sheet opens; if the sheet (or the side panel) would cover the tapped place, the map moves it clear
  let chipTimer = 0, panAnim = 0;
  function hideChip() { if (!chipTimer) return; clearTimeout(chipTimer); chipTimer = 0; tip.classList.remove("chip"); hideTip(); if (state.hover >= 0) { state.hover = -1; draw(); } }
  function panBy(dx, dy) { // screen pixels; eased unless motion is reduced
    const x0 = cam.x, y0 = cam.y, x1 = x0 + dx / cam.s, y1 = y0 + dy / cam.s, id = ++panAnim, t0 = performance.now();
    if (reducedMotion()) { cam.x = x1; cam.y = y1; draw(); return; }
    const step = (now) => {
      if (panAnim !== id) return;
      const t = Math.min(1, (now - t0) / 220), k = 1 - (1 - t) ** 3;
      cam.x = x0 + (x1 - x0) * k; cam.y = y0 + (y1 - y0) * k; draw();
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function tapChip(i, x, y) {
    if (!(i >= 0) || W.owner[i] < 0) return;
    const phone = isPhone(), right = phone ? vw : vw - panelW(), bottom = phone ? vh * 0.48 : vh; // what the sheet or panel leaves of the map
    const nx = Math.min(x, right - 56), ny = Math.min(y, bottom - 56);
    if (nx !== x || ny !== y) panBy(x - nx, y - ny);
    clearTimeout(chipTimer);
    state.hover = i; tip.classList.add("chip");
    showCellTip(i, nx, ny, false, right, bottom);
    chipTimer = setTimeout(hideChip, 2000);
    draw();
  }
  const cityShort = (c) => c.name.replace(/특별자치시|특별시|광역시/, "");
  const valRow = (label, V, v) => { const b = bandOf(V, v); return `<div class="row"><span>${label}</span><b>${v == null || Number.isNaN(v) ? "자료 없음" : V.fmt(v)}${b ? ` <span class="t-band">· ${b}</span>` : ""}</b></div>`; };
  const rankLine = (V, r) => { const k = rankIn(V, r); return k ? `${V.unit.name} ${V._rkN}곳 중 ${k}위` : ""; };
  // Tile tip, kept to a name, the lens value of the unit on screen and one secondary line. Shift adds the tile's detail.
  function showCellTip(i, x, y, full, right, bottom) {
    const V = view, L = V.base;
    const c = cityOfOwner(W.owner[i]), p = provByIdx[W.province[i]];
    const tname = { grassland: "초원(저지대)", plains: "평원", hills: "구릉", mountain: "산악" }[W.terrains[W.terrain[i]]];
    const feat = W.feature[i] === 1 ? " · 숲" : W.feature[i] === 2 ? " · 고산" : "";
    const dens = W.pop[i] / W.hex_km2;
    let head = c ? c.name : "", row = "", sub = [];
    if (V.agg) {
      const r = V.kind === "p" ? p : c;
      head = r ? r.name : "";
      row = valRow(L.name, V, r ? V.uval(r) : null);
      sub.push(rankLine(V, r));
      if (V.kind === "p" && c) { // the city under the pointer, with its own value when the lens has one
        const CV = V.bivar ? null : viewOf(L, "c"), cv = CV?.uval?.(c);
        sub.push(cv != null && !Number.isNaN(cv) ? `${cityShort(c)} ${CV.fmt(cv)}` : cityShort(c));
      } else if (nativeKind(L) === "h" && L.value) { const hv = L.value(i); sub.push(hv == null ? p?.short : `이 칸 ${L.fmt(hv)}`); }
      else if (p) sub.push(p.short);
    } else if (L.value) {
      row = valRow(L.name, L, L.value(i));
      sub.push(p?.short, `${tname}${feat}`, `고도 ${fmt(W.elev[i])} m`);
    } else {
      row = `<div class="row"><span>지형</span><b>${tname}${feat}${builtUp(i) ? " · 시가지" : ""}</b></div>`;
      sub.push(p?.short, `고도 ${fmt(W.elev[i])} m`, `${fmt(W.pop[i])}명`);
    }
    if (cam.s / K > ZOOM.hexOut && W.has("dong")) { const d = dongAt(i); if (d) sub.unshift(d.name); else if (!DONGS) loadDongs(); } // close in: which 동 this tile is in
    // Shift: the tile's detail. Its arrays are fetched the first time it is asked for; the tip says so meanwhile and
    // fills in when they arrive (if the pointer is still on that tile).
    const missing = full ? TIP_KEYS.filter((k) => W.has(k) && !W.ready(k)) : [];
    if (missing.length) data.ensure(missing).then(() => { if (state.hover === i && !tip.hidden) showCellTip(i, x, y, full, right, bottom); }, () => {});
    const park = W.park?.[i] >= 0 ? LY.parks[W.park[i]] : null, yl = W.yields || {};
    const more = !full ? "" : `<div class="t-more">
      <div class="row"><span>지형</span><span>${tname}${feat}${builtUp(i) ? " · 시가지" : ""}</span></div>
      <div class="row"><span>고도</span><span>${fmt(W.elev[i])} m${W.elev_max ? ` (최고 ${fmt(W.elev_max[i])} m)` : ""}</span></div>
      <div class="row"><span>인구</span><span>${fmt(W.pop[i])}명 · ${fmt(dens)}/km²</span></div>
      ${W.river?.[i] ? `<div class="row"><span>하천</span><span>${W.river[i] === 2 ? "큰 강" : "강"}이 지난다</span></div>` : ""}
      ${park ? `<div class="row"><span>보호구역</span><span>${park.name}${park.visitors ? ` · 연 ${fmtKo(park.visitors)}명` : ""}</span></div>` : ""}
      ${W.temp && W.temp[i] != null ? `<div class="row"><span>기후</span><span>${W.temp[i].toFixed(1)}℃${W.precip ? ` · ${fmt(W.precip[i])} mm` : ""}</span></div>` : ""}
      ${W.heritage?.[i] ? `<div class="row"><span>국가유산</span><span>${W.heritage[i]}건${W.national_treasure?.[i] ? ` (국보 ${W.national_treasure[i]})` : ""}</span></div>` : ""}
      ${W.median_age && W.median_age[i] != null ? `<div class="row"><span>중위연령</span><span>${W.median_age[i].toFixed(1)}세</span></div>` : ""}
      ${["food", "production", "gold", "science", "culture"].every((k) => yl[k]) ? `<div class="row yl">${["food", "production", "gold", "science", "culture"].map((k) => `<span>${ICON[k]} ${fmtKo(yl[k][i])}</span>`).join("")}</div>` : ""}
      ${missing.length ? `<div class="t-sub" role="status">칸 정보를 더 불러오는 중…</div>` : ""}</div>`;
    tip.innerHTML = `<div class="t-head">${head}</div>${row}<div class="t-sub">${sub.filter(Boolean).join(" · ")}</div>${more}`;
    placeTip(x, y, right, bottom);
  }
  // banner tip: a city or a 시도, with the figure its banner shows
  function showUnitTip(r, x, y, hint) {
    const V = view, L = V.base;
    const UV = V.stops && !V.bivar ? (r.isProv ? viewOf(L, "p") : viewOf(L, "c")) : null;
    const v = UV?.agg ? UV.uval(r) : null;
    const row = UV?.agg ? valRow(L.name, UV, v) : `<div class="row"><span>인구</span><b>${fmt(r.population)}명</b></div>`;
    const where = r.isProv ? `도시 ${r.cities.length}곳` : provById[r.province].short;
    tip.innerHTML = `<div class="t-head">${r.name}</div>${row}<div class="t-sub">${[UV?.agg && UV === V ? rankLine(V, r) : "", where, hint].filter(Boolean).join(" · ")}</div>`;
    placeTip(x, y);
  }
  function showIconTip(h, x, y) {
    const lgTip = h.unis ? null : LG.tip(h);
    if (h.unis) tip.innerHTML = `<div class="t-head">대학 ${h.unis.length}곳</div><div class="t-sub">${h.unis.slice(0, 8).map((f) => f.name).join(" · ")}${h.unis.length > 8 ? " 외" : ""}</div><div class="t-sub">확대하면 하나씩 보인다</div>`;
    else if (lgTip) tip.innerHTML = lgTip;
    else if (h.wonder) {
      const w = h.wonder;
      tip.innerHTML = `<div class="t-head">${w.name}</div><div class="t-sub">불가사의 · 유네스코 세계유산 ${w.year}</div><div style="margin-top:4px">${w.blurb}</div><div class="t-sub" style="margin-top:4px">표시 위치: ${w.anchor}</div>`;
    } else {
      const f = h.f;
      const [, , label] = f.kind === "power" ? POWER[f.source] || POWER.other : FAC[f.kind];
      const extra = f.kind === "power" ? `<div class="row"><span>${label} 발전소</span><b>${f.mw ? fmt(f.mw) + " MW" : "용량 미상"}</b></div>` : f.iata ? `<div class="t-sub">${f.iata}</div>` : "";
      tip.innerHTML = `${f.kind === "university" ? LG.univTipLogo(f.name) : ""}<div class="t-head">${f.name}</div><div class="t-sub">${f.kind === "power" ? "발전소" : label}</div>${extra}`;
    }
    placeTip(x, y);
  }
  // ---- citizens: the workforce as Civ specialists ----
  const CITIZEN = Object.fromEntries(Object.entries({
    food: ["농어민", ["농업"]], production: ["장인·기술자", ["광업", "제조업", "전기", "수도", "건설"]], gold: ["상인", ["도매", "운수", "금융", "부동산", "사업시설"]],
    science: ["학자·엔지니어", ["정보통신", "전문과학", "교육"]], culture: ["예술가·요리사", ["예술", "숙박"]], health: ["의료인", ["보건"]], other: ["그 밖의 시민", ["협회"]],
  }).map(([k, [name, inds]]) => [k, { name, inds, color: CITIZEN_COLORS[k] }]));
  const citGroup = (ind) => Object.keys(CITIZEN).find((g) => CITIZEN[g].inds.some((k) => ind.startsWith(k))) || "other";
  const natJobs = {};
  for (const c of cities) for (const [ind, v] of Object.entries(c.jobs)) natJobs[citGroup(ind)] = (natJobs[citGroup(ind)] || 0) + v;
  const natTotal = Object.values(natJobs).reduce((a, b) => a + b, 0);
  function citizens(c) {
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

  // ---- city panel ----
  const panel = $("#city-panel");
  const isPhone = () => window.matchMedia("(max-width: 760px)").matches;
  const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const panelW = () => (vw > 1100 ? 392 : vw > 760 ? 360 : 0); // width the side panel takes from the map (css --panel-w)
  // phones: the panel is a bottom sheet with two heights. Tap the grip to switch, drag it to resize, drag it down to close.
  let sheetFull = false, justDragged = false;
  function wireSheet() {
    const grip = panel.querySelector(".sheet-grip"), setH = () => { panel.style.setProperty("--sheet-h", sheetFull ? "calc(100% - 8px)" : "52%"); grip?.setAttribute("aria-expanded", String(sheetFull)); };
    setH();
    if (!grip) return;
    let d = null;
    grip.onpointerdown = (e) => { d = { y: e.clientY, h: panel.offsetHeight, moved: false }; try { grip.setPointerCapture(e.pointerId); } catch { /* synthetic */ } panel.classList.add("dragging"); };
    grip.onpointermove = (e) => { if (!d) return; const dy = e.clientY - d.y; if (Math.abs(dy) > 5) d.moved = true; if (d.moved) panel.style.setProperty("--sheet-h", Math.max(72, d.h - dy) + "px"); };
    grip.onpointerup = grip.onpointercancel = () => {
      if (!d) return;
      const H = $("#stage").clientHeight, h = panel.offsetHeight, moved = d.moved; d = null; panel.classList.remove("dragging");
      if (!moved) return; // a plain tap is handled by click
      justDragged = true; setTimeout(() => { justDragged = false; }, 60);
      if (h < H * 0.28) { closeCity(); return; }
      sheetFull = h > H * 0.66; setH();
    };
    grip.onclick = () => { if (justDragged) { justDragged = false; return; } sheetFull = !sheetFull; setH(); };
  }
  // the panel takes the focus when it opens on something new (its title, so a screen reader starts there) and hands it
  // back when it closes: to the button that opened it if that is still there, else to the map
  let panelFrom = null;
  function focusPanel() {
    if (!booted || document.querySelector("dialog[open]")) return;
    const h = panel.querySelector(".cp-banner h2"), a = document.activeElement;
    if (!h) return;
    if (a && !panel.contains(a)) panelFrom = a.tagName === "BUTTON" ? a : null;
    h.tabIndex = -1; h.focus({ preventScroll: true });
  }
  function openCity(c) {
    const changed = state.selected !== c;
    if (changed) { state.dong = null; wantDong = null; }
    state.selected = c; state.province = null;
    document.body.classList.add("panel-open");
    const p = provById[c.province];
    const pc = PROV_COLORS[c.province];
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
    const cit = citizens(c);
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
    panel.style.setProperty("--prov", pc); panel.style.setProperty("--prov-ink", inkOn(pc));
    const kpi = (v, k, key) => `<div class="stat"><div class="v">${v}</div><div class="k">${k}${key ? vt(key) : ""}</div></div>`;
    const NAV = [["sec-yield", "산출"], ["sec-people", "사람"], ["sec-work", "일과 집"], ["sec-dong", "동네"], ["sec-trade", "교역로"], ["sec-trend", "추이"], ["sec-jobs", "일자리"], ["sec-infra", "시설"], ["sec-age", "연령"]];
    panel.innerHTML = `<button type="button" class="sheet-grip" aria-label="패널 펼치기 · 접기"></button>
      <header class="cp-banner"><div class="cp-head">${LG.cityLogo(c, "cp-logo")}<div class="cp-id"><h2>${c.name}</h2>
        <div class="prov"><button type="button" class="prov-link" data-prov="${p.id}" title="${p.name} 시도 패널 열기">${p.name}</button>${p.capital === c.id ? " · 도내 최대 도시" : ""}</div>${title}</div>
        <div class="cp-size" title="도시 규모 (인구 1천 명의 2배수 단계)">${citySize(c.population)}</div>
        <button type="button" class="cp-close icon-btn" aria-label="닫기">${lucide("x", "currentColor", 18)}</button></div>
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
      ${tradeSec(c)}
      ${trend}
      ${citSec}
      <section class="cp-section" id="sec-jobs"><h3>업종별 종사자 <small>사업체 종사자 ${fmt(c.jobs_total)}명${vt("jobs_total")}</small></h3><div class="jobs">${jobRows}</div></section>
      ${LG.citySection(c)}
      ${infraSec}
      ${wonders}
      <section class="cp-section" id="sec-age"><h3>연령 구성${vt("age_hist")}</h3><div class="pyramid">${pyr}</div><div class="pyr-key"><span><i></i>64세 이하</span><span><i class="old"></i>65세 이상</span></div></section>
      ${districts}`;
    panel.querySelector(".cp-nav").innerHTML = NAV.filter(([id]) => panel.querySelector("#" + id)).map(([id, t]) => `<button type="button" data-to="${id}">${t}</button>`).join("");
    panel.querySelector(".cp-nav").onclick = (e) => { const b = e.target.closest("[data-to]"); if (b) panel.querySelector("#" + b.dataset.to)?.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" }); };
    wireSheet();
    panel.hidden = false;
    panel.querySelector(".cp-close").onclick = closeCity;
    panel.querySelector(".prov-link").onclick = () => openProvince(p, true);
    panel.querySelectorAll("[data-card]").forEach((b) => (b.onclick = () => cityCard(c, b.dataset.card).catch((err) => console.error(err))));
    panel.querySelector("[data-copy]").onclick = copyLink;
    panel.scrollTop = 0;
    if (changed) focusPanel();
    draw(); legend.refreshSelection(); hint?.render();
    if (changed) hash?.push();
    loadDongs().then(() => { if (state.selected === c) dongSection(c); });
  }
  // ---- 동네: the 행정동 of a city (data/dongs.json, fetched on first use) ----
  let DONGS = null, dongsP = null, dongCells = null, dongsOf = null, dongTiles = false;
  function loadDongs() {
    return (dongsP ||= Promise.all([loadOpt("dongs"), data.ensure(["dong"]).catch(() => null)]).then(([d]) => {
      if (!Array.isArray(d) || !W.dong) return null;
      DONGS = d; dongCells = d.map(() => []); dongsOf = {};
      // the per-tile index must agree with the table: a tile's 동 belongs to the tile's city. If it does not (a stale
      // grid file), tile-level 동 features are switched off rather than shown wrong; the list and the search still work.
      let ok = 0, n = 0;
      for (let j = 0; j < landIdx.length; j += 7) { const i = landIdx[j], x = d[W.dong[i]]; n++; if (x && x.city === cityIds[W.owner[i]]) ok++; }
      dongTiles = ok / n > 0.9;
      if (!dongTiles) console.warn(`dong index of the grid does not match dongs.json (${ok}/${n} sampled tiles agree): tile-level 동 features are off`);
      else for (const i of landIdx) { const k = W.dong[i]; if (k >= 0 && dongCells[k]) dongCells[k].push(i); }
      d.forEach((x, k) => (dongsOf[x.city] ||= []).push(k));
      return d;
    }));
  }
  const dongAt = (i) => (DONGS && dongTiles && W.dong[i] >= 0 ? DONGS[W.dong[i]] : null);
  const EXT = () => lenses.find((l) => l.id === "extinction") || {};
  let dongSort = ["pop", -1];
  function dongSection(c) {
    const sec = panel.querySelector("#sec-dong"), ids = dongsOf?.[c.id];
    if (!sec || !ids?.length) return;
    const COLS = [["name", "동"], ["pop", "인구"], ["median_age", "중위연령"], ["old_share", "고령"], ["extinction_risk", "재생산 지표"], ["jobs", "일자리"]];
    const cell = (d, k) => { const v = d[k]; if (k === "name") return d.name; if (v == null || Number.isNaN(v)) return "–";
      return k === "old_share" ? (v * 100).toFixed(0) + "%" : k === "median_age" ? v.toFixed(1) : k === "extinction_risk" ? `${v.toFixed(2)} <small>${bandOf(EXT(), v)}</small>` : fmtKo(v); };
    const [sk, dir] = dongSort;
    const rows = [...ids].sort((a, b) => { const x = DONGS[a][sk], y = DONGS[b][sk]; return sk === "name" ? dir * String(x).localeCompare(String(y), "ko") : (x == null) - (y == null) || dir * ((x ?? 0) - (y ?? 0)); });
    sec.innerHTML = `<h3>${lucide("house", UI.nacre)} 동네 <small>행정동 ${ids.length}곳${dongTiles ? " · 줄을 누르면 그 동으로" : ""}</small></h3>
      <div class="dong-scroll"><table class="dongs"><thead><tr>${COLS.map(([k, t]) => `<th${k === sk ? ` aria-sort="${dir < 0 ? "descending" : "ascending"}"` : ""}><button type="button" data-sort="${k}">${t}</button></th>`).join("")}</tr></thead>
      <tbody>${rows.map((k) => `<tr data-dong="${k}"${state.dong?.k === k ? ' class="on"' : ""} tabindex="0">${COLS.map(([f]) => `<td>${cell(DONGS[k], f)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <p class="trs-note muted">일자리는 그 동에 있는 사업체 종사자 (SGIS 2024). 인구가 적은 동은 지표가 크게 움직인다.</p>`;
    sec.hidden = false;
    sec.onclick = (e) => {
      const b = e.target.closest("[data-sort]"), tr = e.target.closest("[data-dong]");
      if (b) { dongSort = [b.dataset.sort, dongSort[0] === b.dataset.sort ? -dongSort[1] : b.dataset.sort === "name" ? 1 : -1]; dongSection(c); }
      else if (tr) pickDong(+tr.dataset.dong);
    };
    sec.onkeydown = (e) => { const tr = e.target.closest?.("[data-dong]"); if (tr && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); pickDong(+tr.dataset.dong); } };
    markDong();
    const nav = panel.querySelector(".cp-nav");
    if (nav && !nav.querySelector('[data-to="sec-dong"]')) nav.querySelector('[data-to="sec-work"]')?.insertAdjacentHTML("afterend", `<button type="button" data-to="sec-dong">동네</button>`);
  }
  const pickDong = (k) => (state.dong?.k === k ? clearDong() : flyToDong(k)); // a second press on the row lets it go
  // show one 동: open its city, put its tiles in the clear part of the map and outline them
  // (fly: move the camera to it; record: write it to the address as d=<code>. A restored link does neither twice.)
  let wantDong = null;
  async function flyToDong(k, { fly = true, record = true } = {}) {
    await loadDongs();
    const d = DONGS?.[k], cells = dongCells?.[k], c = d && cityByIdx[d.city];
    if (!c) return;
    if (!cells.length) { // smaller than one tile: no tile is its own, so show the city it belongs to
      if (fly) flyTo(c);
      if (dongTiles) toast(`${d.name}은(는) 한 칸(약 ${W.hex_km2.toFixed(1)} km²)보다 작아 따로 칠해지지 않는다. ${cityShort(c)} 전체를 보여 준다.`);
      return;
    }
    if (state.selected !== c) openCity(c);
    state.dong = { k, cells };
    if (fly) {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const i of cells) { x0 = Math.min(x0, G.cx[i]); x1 = Math.max(x1, G.cx[i]); y0 = Math.min(y0, G.cy[i]); y1 = Math.max(y1, G.cy[i]); }
      const w = Math.max(120, vw - panelW()), h = vw > 760 ? vh : vh * 0.46;
      cam.s = Math.min(40, Math.max(8, Math.min(w / ((x1 - x0 + 6) * 1.6), h / ((y1 - y0 + 6) * 1.6))));
      cam.x = (x0 + x1) / 2 - w / 2 / cam.s; cam.y = (y0 + y1) / 2 - h / 2 / cam.s;
    }
    markDong();
    draw();
    if (record) hash?.push();
  }
  function markDong() {
    panel.querySelectorAll("#sec-dong tr[data-dong]").forEach((n) => { const on = +n.dataset.dong === state.dong?.k; n.classList.toggle("on", on); if (on) n.setAttribute("aria-current", "true"); else n.removeAttribute("aria-current"); });
  }
  function clearDong(record = true) { if (!state.dong) return; state.dong = null; markDong(); draw(); if (record) hash?.push(); }
  // a link's d=<code>: outline that 동 of the open city (and go to it, unless the link carries its own camera)
  function restoreDong(c, code, fly) {
    wantDong = code;
    if (!code) { clearDong(false); return; }
    if (state.dong && DONGS[state.dong.k].code === code) { wantDong = null; return; }
    loadDongs().then(() => {
      if (wantDong !== code) return;
      wantDong = null;
      const k = state.selected === c && DONGS ? (dongsOf[c.id] || []).find((j) => DONGS[j].code === code) : null;
      if (k != null) flyToDong(k, { fly, record: false });
    });
  }
  function tradeSec(c) {
    if (!FL) return "";
    const nm = (id) => cities.find((x) => x.id === id)?.name.replace(/특별시|광역시|특별자치시/, "") || "";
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
  // 시도 패널 shares the side panel with the city panel; `frame` also moves the camera to show the whole province
  function openProvince(p, frame) {
    const changed = state.province !== p || !!state.selected;
    state.selected = null; state.province = p; state.dong = null; wantDong = null;
    document.body.classList.add("panel-open");
    panel.style.setProperty("--prov", PROV_COLORS[p.id]); panel.style.setProperty("--prov-ink", inkOn(PROV_COLORS[p.id]));
    fillProvince(p);
    if (frame && fitted) {
      const e = provOutline(p);
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let j = 0; j < e.length; j += 2) { x0 = Math.min(x0, e[j]); x1 = Math.max(x1, e[j]); y0 = Math.min(y0, e[j + 1]); y1 = Math.max(y1, e[j + 1]); }
      const off = panelW(), w = Math.max(120, vw - off), h = vw > 760 ? vh : vh * 0.46;
      cam.s = Math.min(60, Math.max(0.5, Math.min(w / ((x1 - x0) * 1.15), h / ((y1 - y0) * 1.15))));
      cam.x = (x0 + x1) / 2 - w / 2 / cam.s; cam.y = (y0 + y1) / 2 - h / 2 / cam.s;
    }
    if (changed) focusPanel();
    draw(); legend.refreshSelection(); hint?.render();
    if (changed) hash?.push();
  }
  // the 시도 panel's markup comes from province.js, fetched on first use: until it is in, the panel opens with its title
  // and a "불러오는 중" line, then fills in (if that 시도 is still the one open)
  function fillProvince(p) {
    const M = mods.province;
    panel.innerHTML = M ? M.provincePanelHtml(p, { cities, provinces, nation, YIELDS, ICON, fmt, fmtYield, ecosVintage: sources.find((x) => x.id === "ecos")?.vintage, band: (v) => bandOf(EXT(), v), VT })
      : `<button type="button" class="sheet-grip" aria-label="패널 펼치기 · 접기"></button><header class="cp-banner"><div class="cp-head"><div class="cp-id"><h2>${p.name}</h2></div>
        <button type="button" class="cp-close icon-btn" aria-label="닫기">${lucide("x", "currentColor", 18)}</button></div></header><p class="dlg-loading" role="status">불러오는 중…</p>`;
    if (M) LG.decorateProvince(panel, p);
    panel.hidden = false; panel.scrollTop = 0;
    wireSheet();
    panel.querySelector(".cp-close").onclick = closeCity;
    panel.querySelectorAll("[data-city]").forEach((b) => (b.onclick = () => flyTo(cityByIdx[b.dataset.city])));
    if (!M) need("province").then(() => { if (state.province === p) { const f = panel.contains(document.activeElement); fillProvince(p); if (f) focusPanel(); } });
  }
  function closeCity() {
    const had = state.selected || state.province;
    if (panel.contains(document.activeElement)) (panelFrom?.isConnected && panelFrom.offsetParent ? panelFrom : canvas).focus({ preventScroll: true });
    panelFrom = null;
    state.selected = null; state.province = null; state.dong = null; wantDong = null; panel.hidden = true; document.body.classList.remove("panel-open"); draw(); legend.refreshSelection(); hint?.render();
    if (had) hash?.push();
  }
  function flyTo(c) {
    cam.s = Math.max(cam.s, 14 * K * 1.6);
    const off = panelW() / 2;
    cam.x = G.cx[c.centre] - (vw / 2 - off) / cam.s; cam.y = G.cy[c.centre] - (vw > 760 ? vh / 2 : vh * 0.24) / cam.s; // on phones the sheet covers the lower half
    openCity(c);
  }

  // ---- lens dock + legend ----
  // groups are collapsible (<details>), with a filter box on top; closed groups are remembered in this browser
  const dock = $("#lens-dock");
  const DOCK_KEY = "civ.dock.closed";
  let closedGroups = [];
  try { closedGroups = JSON.parse(localStorage.getItem(DOCK_KEY) || "[]"); } catch { /* private mode */ }
  dock.innerHTML = `<button type="button" class="dock-handle" aria-expanded="false" title="렌즈 목록 펼치기">${lucide("layers", "currentColor", 16)}<span>렌즈</span><span class="dh-x">${lucide("x", "currentColor", 18)}</span></button><div class="dock-filter">${lucide("search", "currentColor", 14)}<input type="search" id="lens-filter" placeholder="렌즈 거르기" aria-label="렌즈 이름으로 거르기" autocomplete="off" spellcheck="false"></div><p class="dock-empty muted" hidden>맞는 렌즈가 없다</p>`;
  const dockGroup = (title, key = title) => {
    const d = document.createElement("details");
    d.className = "dock-group"; d.dataset.group = key; d.open = !closedGroups.includes(key);
    d.innerHTML = `<summary>${lucide(GROUP_ICONS[key] || "layers", "currentColor", 13)}<h3>${title}</h3>${lucide("chevron-down", "currentColor", 13).replace('class="ico"', 'class="ico chev"')}</summary>`;
    dock.append(d);
    return d;
  };
  let flows = { MODES: {}, mode: null, setMode() {}, flowAt: () => null, describe: () => "" }; // (flows.js, with the routes, in upgrade())
  // (re)built when the deferred lenses and trade routes arrive
  function buildDock() {
    dock.querySelectorAll(".dock-group").forEach((d) => d.remove());
    for (const g of [...new Set(lenses.map((l) => l.group))]) {
      const d = dockGroup(g);
      for (const l of lenses.filter((x) => x.group === g)) {
        const b = document.createElement("button");
        b.className = "lens-btn"; b.type = "button"; b.dataset.id = l.id;
        b.setAttribute("aria-pressed", String(l.id === state.lens));
        b.innerHTML = `${lucide(lensIcon(l), l.accent || UI.pearlDim, 16)}<span class="nm">${l.name}</span>`;
        b.onclick = () => { hint?.dismiss(); setLens(l.id); };
        d.append(b);
      }
    }
    if (Object.keys(flows.MODES).length) {
      dockGroup("교역로").insertAdjacentHTML("beforeend", Object.entries(flows.MODES).map(([k, m]) =>
        `<button class="lens-btn flow-btn" type="button" data-flow="${k}" aria-pressed="${flows.mode === k}">${lucide(m.icon || "route", m.color || UI.pearl, 16)}<span class="nm">${m.name}</span></button>`).join(""));
      dock.querySelectorAll(".flow-btn").forEach((b) => (b.onclick = () => setFlow(flows.mode === b.dataset.flow ? null : b.dataset.flow)));
    }
    dockGroup("지도 표시").insertAdjacentHTML("beforeend", `<label class="toggle"><input type="checkbox" id="tg-roads"${state.showRoads ? " checked" : ""}><span>고속도로·철도</span></label>`);
    $("#tg-roads").onchange = (e) => { state.showRoads = e.target.checked; draw(); };
  }
  buildDock();
  // phones: the dock is a rail of lens chips along the bottom; its handle opens the full grouped list as a sheet
  const dockHandle = dock.querySelector(".dock-handle");
  const railMode = () => isPhone() && !dock.classList.contains("open");
  function syncDock() { for (const d of dock.querySelectorAll(".dock-group")) d.open = railMode() || lensFilter.value ? true : !closedGroups.includes(d.dataset.group); }
  function setDockOpen(on) {
    dock.classList.toggle("open", on); dockHandle.setAttribute("aria-expanded", String(on)); syncDock(); updateScrim();
    if (on) dock.scrollTop = 0; else { dock.scrollTop = 0; dock.querySelector('.lens-btn[aria-pressed="true"]')?.scrollIntoView({ inline: "center", block: "nearest" }); }
  }
  dockHandle.onclick = () => setDockOpen(!dock.classList.contains("open"));
  window.matchMedia("(max-width: 760px)").addEventListener("change", () => setDockOpen(false));
  dock.addEventListener("toggle", (e) => {
    if (!e.target.classList?.contains("dock-group") || lensFilter.value || railMode()) return;
    closedGroups = [...dock.querySelectorAll(".dock-group:not([open])")].map((d) => d.dataset.group);
    try { localStorage.setItem(DOCK_KEY, JSON.stringify(closedGroups)); } catch { /* ignore */ }
  }, true);
  const lensFilter = $("#lens-filter");
  function filterDock() {
    const q = lensFilter.value.trim(), m = matcher(q);
    let shown = 0;
    for (const d of dock.querySelectorAll(".dock-group")) {
      const btns = [...d.querySelectorAll(".lens-btn[data-id]")];
      if (!btns.length) { d.hidden = !!q; continue; } // trade routes and map toggles hide while filtering
      let n = 0;
      for (const b of btns) { const ok = !q || m(b.textContent) >= 0; b.hidden = !ok; if (ok) n++; }
      d.hidden = n === 0; shown += n;
      d.open = q || railMode() ? true : !closedGroups.includes(d.dataset.group);
    }
    dock.querySelector(".dock-empty").hidden = shown > 0;
  }
  lensFilter.addEventListener("input", filterDock);
  lensFilter.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { const b = dock.querySelector(".lens-btn[data-id]:not([hidden])"); if (b && lensFilter.value.trim()) setLens(b.dataset.id); }
    else if (e.key === "Escape") { lensFilter.value = ""; filterDock(); lensFilter.blur(); }
  });
  function setFlow(m) { // one trade-route mode at a time, or none
    m = m && flows.MODES[m] ? m : null;
    dock.querySelectorAll(".flow-btn").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.flow === m)));
    flows.setMode(m);
    setLens(state.lens);
  }
  const curLens = () => lenses.find((l) => l.id === state.lens);
  // a lens whose value is the same for every hex of a city (city statistics, most time-travel series)
  const isCityLens = (L) => !!L.stops && !!(L.city || (L.series && !L.series.hex));
  const cityVal = (L, c) => L.value(c.centre);
  // what the legend says about the 비교 단위: the choices, the unit on screen and how its values were made
  function unitInfo() {
    const L = curLens(), V = view;
    if (!canUnit(L)) return L.cats ? { fixed: "칸 단위로만 보는 렌즈다 (묶을 값이 없다)." } : null;
    const hexy = nativeKind(L) === "h", auto = state.unitPref === "auto", name = { p: "시도", c: "시군구", h: "칸" }[V.kind];
    const hint = !auto ? "고정해 둠" : V.kind === "p" ? "확대하면 시군구" : V.kind === "c" ? (hexy ? "더 확대하면 칸, 축소하면 시도" : "축소하면 시도") : `축소하면 시군구${dongTiles ? " · 행정동 이름은 마우스를 올리면" : ""}`;
    let how = "";
    if (V.agg && !(V.kind === "c" && !hexy)) how = L.unitHow ? `${name} 값 = ${L.unitHow}.` : L.bivar ? "시도 16곳을 두 값의 3분위로 다시 나눴다." : L.city && mods.almanac ? mods.almanac.aggHow(L.city, AGGM[L.city]) : "";
    return { pref: state.unitPref, kind: V.kind, name, auto, now: `${name} 단위로 보는 중 · ${hint}`, how,
      options: [["auto", "자동"], ["p", "시도"], ["c", "시군구"], ...(hexy ? [["h", "칸"]] : [])] };
  }
  const legend = initLegend($("#legend"), {
    getLens: () => view,
    yearLabel: (L) => (L.series ? String(TL.years[TL.clampYi(L)]) : null),
    unitInfo, onUnit: (u) => setUnit(u),
    unitName: (r) => (r.isProv ? r.short : cityShort(r)),
    pick: (r) => (r.isProv ? openProvince(r, false) : flyTo(r)),
    onSource: (id) => (almanac ? almanac.open(id) : $("#btn-sources").click()),
    values: (V) => { const out = []; for (const v of V.agg ? V.unit.recs.map(V.uval) : landIdx.map((i) => V.value(i))) if (v != null && !Number.isNaN(v)) out.push(v); return out; },
    getSelected: selectedUnit,
    onFilter: () => { computeFills(); draw(); },
    // units (or land hexes) without a value; lenses whose empty cells mean zero have none
    missing: (V) => { if (!V.value) return 0; let n = 0; if (V.agg) { for (const r of V.unit.recs) { const v = V.uval(r); if (v == null || Number.isNaN(v)) n++; } } else if (!V.zero) for (const i of landIdx) { const v = V.value(i); if (v == null || Number.isNaN(v)) n++; } return n; },
    flowKey: () => (flows?.mode ? flows.MODES[flows.mode].key : null),
    flowNote: () => (flows?.mode ? `<b>${flows.MODES[flows.mode].name}</b> ${flows.MODES[flows.mode].note} 도시를 누르면 그 도시의 흐름만 남는다.` : null),
  });
  // ---- the canvas in words: its accessible name says which lens, unit and year are on screen (and what is open); a
  // polite status line announces a change of lens, unit or year once it has settled. The figures themselves are read
  // from the legend's ranking and the 도시 일람 table.
  let saidMap = "", sayTimer = 0;
  function describeMap() {
    const V = view;
    if (!V) return;
    const L = V.base, unit = V.agg ? V.unit.name : L.value ? "칸" : "";
    const year = L.series && TL ? `${TL.years[TL.clampYi(L)]}년${TL.t.change ? ` (${TL.years[TL.t.baseYi]}년 대비 변화)` : ""}` : "";
    const now = [`렌즈 ${L.name}`, unit && `${unit} 단위`, year, flows.mode && `교역로 ${flows.MODES[flows.mode].name}`].filter(Boolean).join(", ");
    const open = state.selected?.name || state.province?.name;
    canvas.setAttribute("aria-label", `${SITE.name || "대한민국"} 육각 칸 지도. ${now}${V.formula ? `. ${V.formula}` : ""}${open ? `. 열어 둔 곳: ${open}` : ""}.`);
    if (now !== saidMap) { saidMap = now; clearTimeout(sayTimer); sayTimer = setTimeout(() => { $("#map-status").textContent = now; }, 700); }
  }
  { const r = legend.render, sel = legend.refreshSelection; legend.render = () => { const P = pendingLens && lenses.find((l) => l.id === pendingLens); if (P) legend.loading(P); else { r(); describeMap(); } }; legend.refreshSelection = () => { sel(); describeMap(); }; }
  new ResizeObserver(() => $("#stage").style.setProperty("--legend-h", $("#legend").offsetHeight + "px")).observe($("#legend"));
  new ResizeObserver(() => { const h = $("#scene-strip").offsetHeight; $("#stage").style.setProperty("--strip-h", (h ? h + 8 : 0) + "px"); if (booted) draw(); }).observe($("#scene-strip"));
  // A lens whose tile arrays are not in yet (world.js ensure) is pressed at once and its legend says "불러오는 중"; the
  // map keeps the lens it shows until they arrive, then switches. Another press in the meantime wins.
  const needsOf = (L) => L.needs || (L.series?.hex ? ["pop"] : []);
  let pendingLens = null;
  const pressDock = (id, busy = false) => dock.querySelectorAll(".lens-btn[data-id]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.id === id));
    if (busy && b.dataset.id === id) b.setAttribute("aria-busy", "true"); else b.removeAttribute("aria-busy");
  });
  function setLens(id) {
    const L0 = lenses.find((l) => l.id === id), miss = L0 ? needsOf(L0).filter((k) => W.has(k) && !W.ready(k)) : [];
    if (miss.length) {
      pendingLens = id;
      pressDock(id, true);
      legend.render();
      data.ensure(miss).then(() => { if (pendingLens === id) setLens(id); }, () => {
        if (pendingLens !== id) return;
        pendingLens = null; pressDock(state.lens); legend.render(); toast("렌즈 자료를 불러오지 못했다. 다시 눌러 주세요");
      });
      return;
    }
    pendingLens = null;
    const changed = id !== state.lens;
    state.lens = id;
    pressDock(id);
    const grp = dock.querySelector(`.lens-btn[data-id="${CSS.escape(id)}"]`)?.closest("details");
    if (grp && !grp.open) grp.open = true; // a lens picked by key or link must be visible in the dock
    if (dock.classList.contains("open") && isPhone()) setDockOpen(false);
    else if (railMode()) dock.querySelector(`.lens-btn[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ inline: "center", block: "nearest" });
    const L = lenses.find((l) => l.id === id);
    if (timebar) timebar.sync();
    syncUnit();
    legend.render();
    computeFills(); draw();
    if (changed) hash?.push(); else hash?.replace();
  }

  // ---- URL hash state ----
  const camIsFit = () => { const f = fitCam(); return Math.abs(cam.s / f.s - 1) < 0.005 && Math.abs(cam.x - f.x) * cam.s < 1 && Math.abs(cam.y - f.y) * cam.s < 1; };
  const camNear = (f) => !!f && Math.abs(cam.s / f.s - 1) < 0.005 && Math.abs(cam.x - f.x) * cam.s < 1 && Math.abs(cam.y - f.y) * cam.s < 1;
  const camV = () => [+(cam.x + vw / cam.s / 2).toFixed(1), +(cam.y + vh / cam.s / 2).toFixed(1), +cam.s.toPrecision(4)];
  function readState() {
    if (state.scene && !sceneHolds()) setScene(null); // the view was changed by hand: it is no longer that scene
    if (state.scene) { const st = { l: state.lens, s: state.scene.id }; if (fitted && !camNear(state.sceneCam)) st.v = camV(); return st; }
    const L = curLens(), st = { l: state.lens };
    if (state.selected) st.c = state.selected.id;
    if (state.selected && (state.dong || wantDong)) st.d = state.dong ? DONGS[state.dong.k].code : wantDong; // (wantDong: named by the link, dongs.json still on its way)
    if (state.province) st.p = state.province.id;
    if (L.series) { const y = TL.years[TL.clampYi(L)]; if (y !== L.years.at(-1)) st.y = y; if (TL.t.change) st.m = true; }
    if (flows.mode) st.f = flows.mode;
    if (state.unitPref !== "auto") st.u = state.unitPref;
    // camera as the world point at the centre of the view plus the scale, so it survives a different window size
    if (fitted && !camIsFit()) st.v = camV();
    return st;
  }
  function applyState(st) {
    const sc = st.s ? scenes.find((x) => x.id === st.s) : null;
    if (sc) st = { ...sc.state, v: st.v }; // a scene link carries only its id (and the camera, if it was moved)
    const id = lenses.some((l) => l.id === st.l) ? st.l : "terrain";
    const L = lenses.find((l) => l.id === id);
    const f = st.f && flows.MODES[st.f] ? st.f : null;
    let redo = id !== state.lens;
    if (L.series && timebar) {
      const y = st.y ?? L.years.at(-1);
      if (redo || TL.years[TL.clampYi(L)] !== y || TL.t.change !== !!st.m) { timebar.set(st.y, !!st.m); redo = true; }
    }
    const u = ["p", "c", "h"].includes(st.u) ? st.u : "auto";
    if (u !== state.unitPref) { state.unitPref = u; redo = true; }
    if (f !== flows.mode) setFlow(f); // redraws the legend through setLens
    if (redo) setLens(id);
    const c = st.c ? cityByIdx[st.c] : null;
    const pv = !c && st.p ? provById[st.p] : null;
    if (c) { if (c !== state.selected) openCity(c); restoreDong(c, st.d || null, !st.v); }
    else if (pv) { if (pv !== state.province) openProvince(pv, false); }
    else if (state.selected || state.province) closeCity();
    setScene(sc);
    if (fitted) {
      if (sc) { if (sc.frame) frameCities(sc.frame); else if (vw <= 760) Object.assign(cam, fitCam(phoneCover())); else fit(); state.sceneCam = { ...cam }; } // phones: the whole country above the caption and the legend
      if (st.v) { cam.s = Math.min(60, Math.max(0.5, st.v[2])); cam.x = st.v[0] - vw / cam.s / 2; cam.y = st.v[1] - vh / cam.s / 2; } else if (!sc) fit();
      autoLevel(true); // a restored view picks its unit afresh, so the same link shows the same unit
      draw();
    }
  }

  // ---- 장면: curated views (scenes.js) ----
  const scenes = [];
  const rebuildScenes = () => { if (mods.scenes) scenes.splice(0, scenes.length, ...mods.scenes.makeScenes({ cities, provinces, lenses, flowModes: flows.MODES, FL, T, fmt, fmtKo })); }; // (scenes.js arrives with stage 4)
  rebuildScenes();
  function sceneHolds() {
    const lensId = pendingLens || state.lens, s = state.scene.state, L = lenses.find((l) => l.id === lensId); // (a scene's lens may still be waiting for its tiles)
    if (state.unitPref !== (s.u || "auto") || state.dong) return false;
    if (lensId !== s.l || (state.selected?.id || null) !== (s.c || null) || (state.province?.id || null) !== (s.p || null) || (flows.mode || null) !== (s.f || null)) return false;
    return !L.series || (TL.years[TL.clampYi(L)] === (s.y ?? L.years.at(-1)) && !!TL.t.change === !!s.m);
  }
  function setScene(sc) {
    const was = state.highlight;
    state.scene = sc || null; state.sceneCam = null;
    state.highlight = sc?.highlight ? new Set(sc.highlight.map((id) => cityIds.indexOf(id)).filter((o) => o >= 0)) : null;
    if (was || state.highlight) { computeFills(); draw(); }
    renderStrip(); hint?.render();
  }
  // phones: the legend and the scene caption stack above the lens rail; what they cover of the map (at most 45% is given up)
  function phoneCover() {
    const ct = canvas.getBoundingClientRect().top;
    const cover = vh - Math.min(vh, ...[$("#legend"), strip].filter((el) => !el.hidden && el.offsetHeight).map((el) => el.getBoundingClientRect().top - ct));
    return Math.max(Math.min(250, vh * 0.34), Math.min(cover + 8, vh * 0.45));
  }
  // put a set of cities in the part of the map that no panel covers
  function frameCities(idList, pad = 1.14, maxS = 60, whole = false) { // whole: every tile counts, far islands too
    // the middle 98% of the cells on each axis, so a far island (백령도, 울릉도) does not shrink the view
    const xs = [], ys = [];
    for (const id of idList) for (const i of cityByIdx[id]?.cells || []) { xs.push(G.cx[i]); ys.push(G.cy[i]); }
    if (!xs.length) return fit();
    xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
    const q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
    const m = whole ? 0 : 1, x0 = (whole ? xs[0] : q(xs, 0.01)) - m, x1 = (whole ? xs.at(-1) : q(xs, 0.99)) + m, y0 = (whole ? ys[0] : q(ys, 0.01)) - m, y1 = (whole ? ys.at(-1) : q(ys, 0.99)) + m;
    const phone = vw <= 760, open = !panel.hidden;
    const left = phone ? 0 : (vw > 1100 ? 216 : 188) + 24, right = open ? panelW() : 0, top = phone ? 8 : 0, bottom = phone ? (open ? vh * 0.52 : phoneCover()) : 96;
    const w = Math.max(80, vw - left - right), h = Math.max(80, vh - top - bottom);
    cam.s = Math.min(maxS, Math.max(0.5, Math.min(w / ((x1 - x0 || 1) * pad), h / ((y1 - y0 || 1) * pad))));
    cam.x = (x0 + x1) / 2 - (left + w / 2) / cam.s; cam.y = (y0 + y1) / 2 - (top + h / 2) / cam.s;
  }
  function openScene(id) {
    if (!scenes.some((x) => x.id === id)) return false;
    intro.dismiss();
    hash.restore({ s: id }); hash.push();
    return true;
  }
  function leaveScene() { setScene(null); hash.replace(); }
  // the strip above the map's bottom edge: cards on a first visit, then the title and caption of the scene on screen
  const strip = $("#scene-strip"), SEEN_KEY = "civ.scenes.seen";
  let introOn = false;
  try { introOn = !location.hash.replace(/^#/, "") && !localStorage.getItem(SEEN_KEY); } catch { /* private mode: no intro */ }
  const intro = { dismiss() { if (!introOn) return; introOn = false; try { localStorage.setItem(SEEN_KEY, "1"); } catch { /* ignore */ } renderStrip(); } };
  function renderStrip() {
    const sc = state.scene, x = lucide("x", "currentColor", 16);
    if (sc) {
      const k = scenes.indexOf(sc);
      strip.innerHTML = `<div class="ss-now"><h3>${sc.title}</h3><p>${sc.caption}</p><div class="ss-nav">
        <button type="button" class="icon-btn" data-ss="prev" aria-label="이전 장면" title="이전 장면">${lucide("chevron-left", "currentColor", 18)}</button><span class="count">${k + 1} / ${scenes.length}</span>
        <button type="button" class="icon-btn" data-ss="next" aria-label="다음 장면" title="다음 장면">${lucide("chevron-right", "currentColor", 18)}</button>
        <button type="button" class="icon-btn" data-ss="close" aria-label="장면 닫기" title="장면 닫기 (지도는 그대로)">${x}</button></div></div>`;
    } else if (introOn && scenes.length) {
      strip.innerHTML = `<div class="ss-head"><h3>장면</h3><p>한 번 눌러 보는 지도 ${scenes.length}장. 위쪽 ‘장면’에서 언제든 다시 연다.</p><button type="button" class="icon-btn" data-ss="close" aria-label="장면 소개 닫기">${x}</button></div>
        <div class="ss-cards">${scenes.map((s) => `<button type="button" class="ss-card" data-scene="${s.id}"><b>${s.title}</b><small>${s.caption}</small></button>`).join("")}</div>`;
    } else { strip.hidden = true; strip.innerHTML = ""; return; }
    strip.hidden = false;
  }
  strip.addEventListener("click", (e) => {
    const card = e.target.closest("[data-scene]"), b = e.target.closest("[data-ss]");
    if (card) openScene(card.dataset.scene);
    else if (b?.dataset.ss === "close") { if (state.scene) leaveScene(); else intro.dismiss(); }
    else if (b && state.scene) { const k = scenes.indexOf(state.scene) + (b.dataset.ss === "next" ? 1 : -1); openScene(scenes[(k + scenes.length) % scenes.length].id); strip.querySelector(`[data-ss="${b.dataset.ss}"]`)?.focus(); }
  });
  // ---- first visit: one line that says what this is and what to press. It goes away for good with the first lens,
  // city or search (or its close button); a scene on screen has its own caption, so the line waits ----
  const hintEl = $("#hint"), HINT_KEY = "kan.hint.seen";
  let hintOn = false, hintAfterStages = false;
  try { hintOn = !localStorage.getItem(HINT_KEY); } catch { /* private mode: no hint */ }
  hint = {
    render() {
      if (!hintOn || state.scene || !hintAfterStages) { hintEl.hidden = true; return; } // (the loading line holds its place until it has gone)
      const where = isPhone() ? "아래" : "왼쪽", r = state.selected || state.province;
      hintEl.innerHTML = `<p>${r ? `<b>${r.isProv ? r.short : cityShort(r)}</b>의 통계를 열었다. ${where} 렌즈를 누르면 지도가 인구·집값·출산율로 바뀐다.`
        : `공공데이터를 1 km 육각 칸 ${Math.round(landIdx.length / 1e4)}만 개에 담은 지도. 도시를 누르면 순위와 통계가, ${where} 렌즈를 누르면 다른 지도가 나온다.`}</p><button type="button" class="icon-btn" aria-label="안내 닫기">${lucide("x", "currentColor", 16)}</button>`;
      hintEl.hidden = false;
    },
    dismiss() { if (!hintOn) return; hintOn = false; try { localStorage.setItem(HINT_KEY, "1"); } catch { /* ignore */ } hintEl.hidden = true; draw(); },
  };
  hintEl.addEventListener("click", (e) => { if (e.target.closest("button")) hint.dismiss(); });
  hash = initHashState({ read: readState, apply: applyState });


  // ---- top bar ----
  $("#nation-yields").innerHTML = `<span class="yield" title="주민등록인구 ${nation.vintage.population}">${ICON.people}<b>${fmtKo(nation.population)}</b><small>명</small></span>` +
    Object.entries(YIELDS).map(([k, Y]) => `<span class="yield" title="${Y.name}: ${Y.what}">${ICON[k]}<b>${k === "gold" ? fmtWon(nation[k]) : fmtKo(nation[k])}</b><small>${k === "gold" ? "" : Y.unit}</small></span>`).join("") +
    `<span class="yield muted" title="중위연령">중위 ${nation.median_age}세</span>`;

  // ---- search ----
  const input = $("#search"), list = $("#search-results");
  let results = [], sel = 0;
  function renderResults() {
    input.setAttribute("aria-expanded", String(results.length > 0));
    if (results[sel]) input.setAttribute("aria-activedescendant", "sr-" + sel); else input.removeAttribute("aria-activedescendant");
    list.innerHTML = results.map((c, k) => (c.dong != null
      ? `<li role="option" id="sr-${k}" aria-selected="${k === sel}" data-k="${k}"><span>${DONGS[c.dong].name} · ${cityByIdx[DONGS[c.dong].city]?.name || ""}</span><span class="muted">동 · ${fmtKo(DONGS[c.dong].pop)}</span></li>`
      : `<li role="option" id="sr-${k}" aria-selected="${k === sel}" data-k="${k}"><span>${c.name}</span><span class="muted">${provById[c.province].short} · ${fmtKo(c.population)}</span></li>`)).join("");
    list.classList.toggle("open", results.length > 0);
  }
  // first visit: the search box is marked as the way in until it is used once
  const INVITE_KEY = "kan.search.used";
  try { if (!localStorage.getItem(INVITE_KEY)) input.parentElement.classList.add("invite"); } catch { /* private mode */ }
  input.addEventListener("focus", () => { input.parentElement.classList.remove("invite"); try { localStorage.setItem(INVITE_KEY, "1"); } catch { /* ignore */ } }, { once: true });
  input.addEventListener("input", () => {
    const q = input.value.trim();
    // cities first, then 행정동 (once dongs.json is in; it is asked for when the box is first used)
    const find = () => { const cs = q ? searchCities(cities, q, DONGS ? 7 : 10) : []; return q && DONGS ? [...cs, ...searchDongs(DONGS, q).filter((k) => cityByIdx[DONGS[k].city]).map((k) => ({ dong: k }))] : cs; };
    results = find();
    sel = 0; renderResults();
    if (!DONGS && q) loadDongs().then(() => { if (DONGS && input.value.trim() === q) { results = find(); sel = Math.min(sel, results.length - 1); renderResults(); } });
  });
  const pickResult = (r) => { hint?.dismiss(); return r.dong != null ? flyToDong(r.dong) : flyTo(r); };
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { sel = Math.min(results.length - 1, sel + 1); renderResults(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { sel = Math.max(0, sel - 1); renderResults(); e.preventDefault(); }
    else if (e.key === "Enter" && results[sel]) { pickResult(results[sel]); results = []; renderResults(); input.blur(); }
    else if (e.key === "Escape") { results = []; renderResults(); input.blur(); }
  });
  list.addEventListener("click", (e) => { const li = e.target.closest("li"); if (li) { pickResult(results[+li.dataset.k]); results = []; renderResults(); } });

  // ---- shortcuts and help ----
  const stepLens = (d) => { const k = lenses.findIndex((l) => l.id === (pendingLens || state.lens)); setLens(lenses[(k + d + lenses.length) % lenses.length].id); dock.querySelector('.lens-btn[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" }); };
  const onTime = () => !!(timebar && curLens().series);
  let helpOn = false;
  function buildHelp() { // once, after the deferred data: the rows name the trade routes and the time lenses
  if (helpOn) return; helpOn = true;
  const flowKeys = Object.keys(flows.MODES);
  $("#btn-help").onclick = null;
  mods.help.initHelp({ button: $("#btn-help"), foot: [SITE.disclaimer, SITE.not_affiliated].filter(Boolean).join(" "), groups: [
    { title: "찾기와 보기", rows: [
      { keys: ["/"], show: ["/"], label: "우리 동네 찾기", run: () => input.focus() },
      { keys: ["Escape"], show: ["Esc"], label: "도시 패널이나 대화상자 닫기", run: () => closeCity() },
      { keys: ["0"], show: ["0"], label: "지도를 처음 크기로 (전체 보기)", run: () => { fit(); draw(); } },
      { keys: ["+", "=", "-", "_"], show: ["+", "−"], label: "확대 · 축소", run: (e) => zoomAt(vw / 2, vh / 2, e.key === "+" || e.key === "=" ? 1.3 : 1 / 1.3) },
      { show: ["←", "→", "↑", "↓"], label: "지도에 초점이 있을 때 지도 옮기기" },
      { keys: ["r", "R", "ㄱ"], show: ["R"], label: "고속도로·철도 켜고 끄기", run: () => { const t = $("#tg-roads"); t.checked = !t.checked; t.onchange({ target: t }); } },
      { keys: ["u", "U", "ㅕ"], show: ["U"], label: "비교 단위 바꾸기 (자동 → 시도 → 시군구 → 칸)", run: () => { const o = unitInfo()?.options; if (!o) return false; setUnit(o[(o.findIndex((x) => x[0] === state.unitPref) + 1) % o.length][0]); } },
      { show: ["Shift"], label: "누른 채 칸을 가리키면 지형·고도·인구까지, 시도 단위에서 누르면 바로 도시" },
      { show: ["?"], label: "이 도움말" },
    ] },
    { title: "렌즈", rows: [
      { keys: ["[", "]"], show: ["[", "]"], label: "이전 · 다음 렌즈", run: (e) => stepLens(e.key === "[" ? -1 : 1) },
      ...(flowKeys.length ? [{ keys: flowKeys.map((_, k) => String(k + 1)).slice(0, 9), show: ["1", String(Math.min(9, flowKeys.length))], sep: "–",
        label: `교역로 켜고 끄기 (${flowKeys.map((k, i) => `${i + 1} ${flows.MODES[k].name}`).join(", ")})`, run: (e) => { const m = flowKeys[+e.key - 1]; setFlow(flows.mode === m ? null : m); } }] : []),
    ] },
    ...(TL ? [{ title: "시간 여행 렌즈에서", rows: [
      { keys: ["ArrowLeft", "ArrowRight"], show: ["←", "→"], label: "이전 · 다음 연도", run: (e) => (onTime() ? timebar.step(e.key === "ArrowLeft" ? -1 : 1) : false) },
      { keys: [" "], show: ["Space"], label: "재생 · 멈춤", run: () => (onTime() ? timebar.toggle() : false) },
    ] }] : []),
  ] });

  }
  // ---- sources ----
  function buildAlmanac() {
  $("#sources-list").innerHTML = sources.map((s) => `<li><b>${s.name}</b>${s.vintage ? ` (${s.vintage})` : ""}<br><span class="muted">${s.org}${s.url ? ` · <a href="${s.url}" target="_blank" rel="noopener">링크</a>` : ""} — ${s.used_for}</span></li>`).join("");
  almanac = mods.almanac.initAlmanac({ dialog: $("#sources-dialog"), sources, lenses, W, provinces, methods: AGGM, site: SITE });
  }
  // ---- share: PNG of the current view ----
  const shareBtn = $("#btn-share"), shareMenu = $("#share-menu"), shareMore = $("#btn-share-more");
  shareBtn.insertAdjacentHTML("afterbegin", lucide("download", "currentColor", 16));
  shareMenu.innerHTML = `<button type="button" role="menuitem" data-link>${lucide("link", "currentColor", 16)}링크 복사 · 보내기</button><hr><div class="menu-title">지도를 PNG로 저장</div><button type="button" role="menuitem" data-format="">${lucide("image", "currentColor", 16)}지금 화면 그대로</button>` +
    Object.entries(SHARE_FORMATS).map(([k, f]) => `<button type="button" role="menuitem" data-format="${k}">${lucide("image", "currentColor", 16)}${f.label}</button>`).join("");
  async function sharePng(format = null) {
    const L = view;
    const hov = state.hover; state.hover = -1; render(); // no hover outline in the picture
    const tick = (v) => (L.tick ? L.tick(v) : L.fmt(v).replace(/명\/km²| ha|명/, ""));
    const year = L.series ? `${TL.years[TL.clampYi(L)]}년${TL.t.change ? ` (${TL.years[TL.t.baseYi]}년 대비)` : ""}` : "";
    const d = new Date(), ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    const open = !panel.hidden && vw > 760; // the side panel covers the right of the map: centre the crop on what is visible
    shareBtn.disabled = true;
    try {
      const { saveMapPng } = await need("share");
      return await saveMapPng({ map: canvas, overlay: flows.mode ? $("#flow-layer") : null, format, centreX: open ? (vw - panelW()) / 2 / vw : 0.5,
        legend: L.bivar ? { bivar: L.bivar } : L.cats ? { cats: L.cats } : L.stops ? { ramp: { stops: L.stops, ticks: [tick(L.min), tick(lensInv(L, 0.5)), tick(L.max)],
          bands: (L.bands || []).map((b) => [b.to === Infinity ? 1 : Math.min(1, Math.max(0, lensT(L, b.to))), b.label]) }, formula: L.formula } : { formula: L.formula },
        centreY: vw <= 760 ? 0.42 : 0.5,
        caption: { scene: state.scene ? { title: state.scene.title, caption: state.scene.caption } : null, lens: L.name + (L.agg && L.kind === "p" ? " · 시도 단위" : L.agg && nativeKind(L.base) === "h" ? " · 시군구 단위" : "") + (flows.mode ? ` + ${flows.MODES[flows.mode].name}` : ""), year, city: state.selected?.name || state.province?.name || "", credit: almanac?.credit(L) || "",
          file: `hanbando-${state.scene ? state.scene.id + "-" : ""}${L.id}${L.series ? "-" + TL.years[TL.clampYi(L)] : ""}${state.selected ? "-" + state.selected.id : ""}${format ? "-" + format.replace(":", "x") : ""}-${ymd}.png` } });
    } finally { shareBtn.disabled = false; state.hover = hov; draw(); }
  }
  // ---- link copy / share sheet, with a toast ----
  const toastEl = document.createElement("div");
  toastEl.id = "toast"; toastEl.setAttribute("role", "status"); toastEl.setAttribute("aria-live", "polite"); toastEl.hidden = true;
  document.body.append(toastEl);
  let toastTimer = 0;
  function toast(msg) { toastEl.textContent = msg; toastEl.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2200); }
  // A city with nothing else changed, or a scene as it is, has a static page of its own (/c/<id>/, /s/<id>/: they carry
  // the preview card and lead back here); any other view is shared as the hash address.
  function shareUrl() {
    hash.replace(); // make sure the address shows the current view (camera writes are debounced)
    const st = readState(), base = SITE.base_url ? SITE.base_url.replace(/\/+$/, "") + "/" : new URL(".", location.href).href.split("#")[0];
    if (st.s && !st.v) return `${base}s/${encodeURIComponent(st.s)}/`;
    if (st.c && !st.s && st.l === "terrain" && Object.keys(st).every((k) => k === "c" || k === "l" || k === "v")) return `${base}c/${encodeURIComponent(st.c)}/`;
    return location.href;
  }
  async function copyLink() {
    const url = shareUrl();
    const L = curLens(), what = [state.selected?.name || state.province?.name, L.name].filter(Boolean).join(" · ");
    const { shareLink } = await need("share");
    const r = await shareLink({ url, title: SITE.name, text: `${SITE.name} — ${what}` });
    if (r === "copied") toast("링크 복사됨"); else if (r === "failed") toast("복사하지 못했다. 주소창의 주소를 복사해 주세요");
    return r;
  }
  // ---- 정보: attribution, disclaimer, report (also logo removal), corrections ----
  const about = $("#about-dialog");
  function reportText() {
    const V = view, r = selectedUnit(), v = r && V.agg && V.stops && !V.bivar ? V.uval(r) : null;
    return [`[오류 신고 · 로고 삭제 요청] ${SITE.name}`, `주소: ${shareUrl()}`, `렌즈: ${V.name}${V.agg ? ` (${V.unit.name} 단위)` : ""}`,
      `지역: ${state.selected?.name || state.province?.name || "선택 없음"}`, `값: ${v == null || Number.isNaN(v) ? "–" : V.fmt(v)}`, "", "무엇이 틀렸는지, 또는 어떤 로고를 내려야 하는지 적어 주세요:", ""].join("\n");
  }
  function openAbout() {
    const p = (t, cls = "") => (t ? `<p${cls ? ` class="${cls}"` : ""}>${t}</p>` : "");
    about.querySelector(".about").innerHTML = `${p(`<b>${SITE.name}</b>${SITE.tagline ? ` <span class="tag">— ${SITE.tagline}</span>` : ""}`)}
      <h3>출처 표기</h3>${p(ATTRIBUTION + ".")}${p(SITE.license_note)}
      <h3>알아 둘 점</h3>${p(SITE.disclaimer)}${p(SITE.logo_note)}${p(SITE.not_affiliated, "muted")}
      <div class="about-actions"><button type="button" class="ghost" data-about="report">${lucide("messages-square")}오류 신고 · 로고 삭제 요청</button>
        <button type="button" class="ghost" data-about="corr">${lucide("clock")}정정 기록</button><button type="button" class="ghost" data-about="alm">${lucide("book-text")}알마낙 · 자료 출처</button></div>
      <div class="about-out" aria-live="polite"></div>`;
    if (!about.open) about.showModal();
  }
  about.addEventListener("click", async (e) => {
    if (e.target === about) { about.close(); return; }
    const k = e.target.closest("[data-about]")?.dataset.about, out = about.querySelector(".about-out");
    if (k === "alm") { about.close(); $("#btn-sources").click(); }
    else if (k === "report") {
      const body = reportText(), subject = `[${SITE.name}] 오류 신고 · 로고 삭제 요청`, url = SITE.report_url;
      if (url) { // a mail address or a form: open it with the view filled in
        const q = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        window.open(/^mailto:/.test(url) ? `${url}${url.includes("?") ? "&" : "?"}${q}` : `${url}${url.includes("?") ? "&" : "?"}${q}`, "_blank", "noopener");
        out.innerHTML = `<p class="muted">신고 창을 열었다. 열리지 않으면 아래 내용을 복사해 보내 주세요.</p><textarea readonly aria-label="신고 내용">${body}</textarea>`;
      } else out.innerHTML = `<h3>오류 신고 · 로고 삭제 요청</h3><p class="muted">받는 주소를 준비하고 있다. 아래 내용을 복사해 두었다가 보내 주세요. 지금 보던 화면의 주소와 값이 들어 있다.</p>
        <textarea aria-label="신고 내용">${body}</textarea><div class="about-actions"><button type="button" class="ghost" data-about="copy">${lucide("link")}내용 복사</button></div>`;
    } else if (k === "copy") {
      const t = out.querySelector("textarea");
      try { await navigator.clipboard.writeText(t.value); toast("신고 내용 복사됨"); } catch { t.select(); toast("내용을 선택했다. 복사해 주세요"); }
    } else if (k === "corr") {
      out.innerHTML = `<h3>정정 기록</h3><p class="muted" role="status">불러오는 중…</p>`;
      const list = await loadOpt("corrections");
      out.innerHTML = `<h3>정정 기록</h3>` + (Array.isArray(list) && list.length ? `<ul class="corr">${list.map((c) => `<li><b>${c.what || ""}</b><small>${c.date || ""}</small>${c.detail || ""}</li>`).join("")}</ul>` : `<p class="muted">아직 정정한 기록이 없다.</p>`);
    }
  });
  $("#btn-about").onclick = openAbout;
  $("#btn-link").innerHTML = lucide("link", "currentColor", 16) + `<span class="lbl">링크 복사</span>`;
  $("#btn-link").onclick = copyLink;

  // ---- city card: "우리 동네 전국 N위" ----
  async function cityCard(c, format) {
    const { saveCityCard } = await need("sharecard");
    const L = curLens(), total = cities.length;
    const rankOf = (f) => { const v = f(c); if (v == null || Number.isNaN(v)) return null; let r = 1; for (const o of cities) { const x = f(o); if (x != null && x > v) r++; } return r; };
    const tk = (v) => (L.tick ? L.tick(v) : L.fmt(v));
    let hero;
    if (isCityLens(L) && cityVal(L, c) != null) {
      const yr = L.series ? ` ${TL.years[TL.clampYi(L)]}년` : L.city && VT[L.city] != null ? ` (${VT[L.city]})` : "";
      hero = { label: L.name + yr, value: L.fmt(cityVal(L, c)), rank: rankOf((o) => cityVal(L, o)), total: cities.filter((o) => cityVal(L, o) != null).length, src: almanac?.sourceIds(L) || [] };
    } else hero = { label: `인구${VT.population != null ? ` (${VT.population})` : ""}`, value: fmt(c.population) + "명", rank: c.ranks.population, total, src: ["pop"] };
    // the four figures this city ranks best on
    const pool = [
      { label: "인구", value: fmt(c.population) + "명", rank: c.ranks.population, src: "pop" },
      ...Object.entries(YIELDS).map(([k, Y]) => ({ label: `${Y.name} · ${Y.what.split("(")[0].trim()}`, value: fmtYield(k, c.yields[k]), rank: c.ranks[k], src: { food: "farm", gold: "grdp" }[k] || "jobs" })),
      c.grdp_per_capita_manwon != null ? { label: "1인당 GRDP", value: fmt(c.grdp_per_capita_manwon) + "만원", rank: c.ranks.grdp_per_capita_manwon, src: "grdp" } : null,
      c.wage_avg_manwon != null ? { label: "평균 급여", value: fmt(c.wage_avg_manwon) + "만원", rank: c.ranks.wage_avg_manwon, src: "wage" } : null,
      c.apt_price_per_m2_manwon != null ? { label: "아파트값", value: fmt(c.apt_price_per_m2_manwon) + "만원/㎡", rank: c.ranks.apt_price_per_m2_manwon, src: "rtms" } : null,
      c.heritage_total ? { label: "국가유산", value: fmt(c.heritage_total) + "건", rank: c.ranks.heritage_total, src: "heritage" } : null,
    ].filter((s) => s && s.rank != null && !(hero.label.startsWith("인구") && s.label === "인구"));
    const stats = pool.sort((a, b) => a.rank - b.rank).slice(0, 4);
    // the city's hexes in the current lens colours, with a ring of neighbours for context
    const cardFills = view.kind === nativeKind(L) || !canUnit(L) ? fills : fillsFor(viewOf(L, nativeKind(L)), null, null); // the card keeps the lens's own unit
    const drawMap = (g, x, y, w, h) => {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const i of c.cells) { x0 = Math.min(x0, G.cx[i]); x1 = Math.max(x1, G.cx[i]); y0 = Math.min(y0, G.cy[i]); y1 = Math.max(y1, G.cy[i]); }
      const s = Math.min(w / (x1 - x0 + 8), h / (y1 - y0 + 8)), ox = x + w / 2 - ((x0 + x1) / 2) * s, oy = y + h / 2 - ((y0 + y1) / 2) * s;
      const mine = new Set(c.cells), k = G.corners, grow = 1 + 0.6 / s;
      const r0 = Math.max(0, Math.floor((y - oy) / s / 1.5) - 1), r1 = Math.min(W.rows - 1, Math.ceil((y + h - oy) / s / 1.5) + 1);
      const c0 = Math.max(0, Math.floor((x - ox) / s / SQ3) - 1), c1 = Math.min(W.cols - 1, Math.ceil((x + w - ox) / s / SQ3) + 1);
      for (let r = r0; r <= r1; r++) for (let q = c0; q <= c1; q++) {
        const i = r * W.cols + q;
        if (W.owner[i] < 0 && W.terrain[i] === 0) continue;
        g.beginPath();
        for (let j = 0; j < 6; j++) g.lineTo(ox + (G.cx[i] + k[j][0] * grow) * s, oy + (G.cy[i] + k[j][1] * grow) * s);
        g.closePath(); g.fillStyle = cardFills[i] === NA.key ? NA.fill : cardFills[i]; g.globalAlpha = mine.has(i) || W.owner[i] < 0 ? 1 : 0.42; g.fill();
      }
      g.globalAlpha = 1; g.beginPath();
      for (const i of c.cells) for (const j of G.nb(i)) if (!mine.has(j)) {
        const dx = G.cx[j] - G.cx[i], dy = G.cy[j] - G.cy[i];
        const e = k.map((p, n) => [p[0] * dx + p[1] * dy, n]).sort((a, b) => b[0] - a[0]);
        const a = k[e[0][1]], b = k[e[1][1]];
        g.moveTo(ox + (G.cx[i] + a[0]) * s, oy + (G.cy[i] + a[1]) * s); g.lineTo(ox + (G.cx[i] + b[0]) * s, oy + (G.cy[i] + b[1]) * s);
      }
      g.lineCap = "round"; g.strokeStyle = "rgba(15,23,30,.85)"; g.lineWidth = Math.max(3, w / 90); g.stroke();
      g.strokeStyle = UI.pearl; g.lineWidth = Math.max(1.5, w / 180); g.stroke();
    };
    const d = new Date(), ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    return saveCityCard({ name: c.name, province: provById[c.province].name, title: c.title?.name || "", color: PROV_COLORS[c.province] || UI.nacre, hero, stats, drawMap, lens: L.name,
      // the line at the foot credits the figures printed on the card: the headline first, then the four below it
      credit: almanac?.creditIds([...hero.src, ...stats.map((x) => x.src)]) || "행정안전부 · 통계청", file: `hanbando-card-${c.id}-${L.id}-${format.replace(":", "x")}-${ymd}.png` }, format);
  }

  // ---- menus: a popover under a top-bar button, a bottom sheet over a scrim on phones; one open at a time ----
  const scrim = document.createElement("div");
  scrim.className = "scrim"; scrim.hidden = true; document.body.append(scrim);
  const openMenus = new Set();
  function updateScrim() { scrim.hidden = !(isPhone() && (openMenus.size || dock.classList.contains("open"))); }
  function closeMenus() { for (const m of [...openMenus]) m(false); }
  scrim.onclick = () => { closeMenus(); setDockOpen(false); };
  function initMenu(btn, el, alt = null) { // alt: the button that opens the menu where `btn` is not shown
    const set = (on) => {
      if (on) closeMenus();
      if (!on && el.contains(document.activeElement)) (btn.offsetParent ? btn : alt)?.focus({ preventScroll: true }); // the focus does not vanish with the menu
      el.hidden = !on; btn.setAttribute("aria-expanded", String(on));
      if (on) { openMenus.add(set); el.querySelector("button")?.focus({ preventScroll: true }); } else openMenus.delete(set);
      updateScrim();
    };
    el.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.stopPropagation(); set(false); return; }
      const items = [...el.querySelectorAll("button")], k = items.indexOf(document.activeElement); // arrow keys walk the items, as in any menu
      const to = e.key === "ArrowDown" ? (k + 1) % items.length : e.key === "ArrowUp" ? (k - 1 + items.length) % items.length : e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : -1;
      if (to >= 0 && items.length) { e.preventDefault(); e.stopPropagation(); items[to].focus(); }
    });
    return set;
  }
  document.addEventListener("pointerdown", (e) => { if (openMenus.size && !e.target.closest(".menu-wrap")) closeMenus(); });
  $("#btn-share-more").innerHTML = lucide("chevron-down", "currentColor", 14);
  $("#btn-help").innerHTML = lucide("circle-question-mark", "currentColor", 17);
  $("#btn-more").innerHTML = lucide("ellipsis", "currentColor", 18);
  $("#btn-scenes").insertAdjacentHTML("afterbegin", lucide("clapperboard", "currentColor", 16));
  document.querySelectorAll(".dlg-head .icon-btn").forEach((b) => { b.innerHTML = lucide("x", "currentColor", 18); });
  // share: with the caret on screen the button saves the view as it is and the caret offers the crops; without it (tablet, phone) the button opens the list
  const toggleShareMenu = initMenu(shareMore, shareMenu, shareBtn);
  shareBtn.onclick = () => (shareMore.offsetParent ? sharePng().catch((err) => { console.error(err); toast("이미지를 만들지 못했다. 다시 눌러 주세요"); }) : toggleShareMenu(shareMenu.hidden));
  shareMore.onclick = () => toggleShareMenu(shareMenu.hidden);
  shareMenu.onclick = (e) => {
    if (e.target.closest("[data-link]")) { toggleShareMenu(false); copyLink(); return; }
    const b = e.target.closest("[data-format]");
    if (b) { toggleShareMenu(false); sharePng(b.dataset.format || null).catch((err) => { console.error(err); toast("이미지를 만들지 못했다. 다시 눌러 주세요"); }); }
  };
  // scenes
  const sceneMenu = $("#scene-menu"), toggleScenes = initMenu($("#btn-scenes"), sceneMenu);
  $("#btn-scenes").onclick = () => {
    sceneMenu.innerHTML = scenes.length ? `<div class="menu-title">한 번 눌러 보는 지도 · 링크와 저장한 이미지에 제목이 함께 간다</div>` + scenes.map((s) =>
      `<button type="button" role="menuitem" class="scene-item" data-scene="${s.id}"${state.scene === s ? ' aria-current="true"' : ""}>${lucide(s.icon || "clapperboard", "currentColor", 16)}<span><b>${s.title}</b><small>${s.caption}</small></span></button>`).join("")
      : `<div class="menu-title">지금 불러온 자료로는 만들 수 있는 장면이 없다.</div>`;
    if (!upgraded) sceneMenu.insertAdjacentHTML("beforeend", `<div class="menu-title" role="status">장면을 더 불러오는 중…</div>`);
    toggleScenes(sceneMenu.hidden);
  };
  sceneMenu.onclick = (e) => { const b = e.target.closest("[data-scene]"); if (b) { toggleScenes(false); openScene(b.dataset.scene); } };
  // everything the narrow top bar has no room for
  const moreMenu = $("#more-menu"), toggleMore = initMenu($("#btn-more"), moreMenu);
  moreMenu.innerHTML = [["btn-advisors", "messages-square", "조언자 보고"], ["btn-explorer", "table-2", "도시 일람"], ["btn-sources", "book-text", "알마낙 · 자료 출처"], ["btn-link", "link", "링크 복사 · 보내기"], ["btn-help", "circle-question-mark", "단축키"], ["btn-about", "info", "정보 · 출처 · 오류 신고"]]
    .map(([id, ico, label]) => `<button type="button" role="menuitem" data-btn="${id}">${lucide(ico, "currentColor", 16)}${label}</button>`).join("");
  $("#btn-more").onclick = () => toggleMore(moreMenu.hidden);
  moreMenu.onclick = (e) => { const b = e.target.closest("[data-btn]"); if (b) { toggleMore(false); document.getElementById(b.dataset.btn).click(); } };

  // ---- deferred data: layers, trade routes, time series, catalog lenses, vintages, sources, logos ----
  let upgraded = false;
  // Until it arrives every control still answers: a dialog opens at once with a "불러오는 중" line and fills in when
  // the data lands; the dock and the scene menu say that more is on the way.
  let wantHelp = false;
  for (const [btn, dlg] of [["btn-advisors", "advisors-dialog"], ["btn-explorer", "explorer-dialog"], ["btn-sources", "sources-dialog"]]) {
    document.getElementById(btn).onclick = () => {
      const d = document.getElementById(dlg);
      if (!d.querySelector(".dlg-loading")) d.querySelector(".dlg-body").insertAdjacentHTML("afterbegin", `<p class="dlg-loading" role="status">불러오는 중…</p>`);
      if (!d.open) d.showModal();
    };
  }
  $("#btn-help").onclick = () => { wantHelp = true; toast("도움말을 불러오는 중…"); };
  dock.insertAdjacentHTML("beforeend", `<p class="dock-more muted" role="status">렌즈와 교역로를 더 불러오는 중…</p>`);
  function upgrade([ly, fl, tr, vtj, catalog, tj, src, aggm, lg]) {
    if (upgraded) return; upgraded = true;
    if (ly) { LY = { rivers: [], facilities: [], wonders: [], parks: [], ...ly }; indexFacilities(); }
    FL = fl; TR = tr; VT = vtj || {}; T = tj; sources = Array.isArray(src) ? src : []; AGGM = aggm || {};
    if (lg) LG = lg;
    // lenses: the catalog adds city indicators, the time series its own group; the list object stays the same
    let list = Array.isArray(catalog) && catalog.length ? makeLenses(W, cityAt, cities, provinces, catalog, { fmt, fmtYield, hexRgb, nation }) : [...lenses];
    if (T) { TL = mods.timeline.makeTimeline(T, { W, cityAt, cities, provinces, fmt, fmtWon }); list.push(...TL.lenses); }
    lenses.splice(0, lenses.length, ...groupLenses(list));
    for (const l of lenses) if (l.stops) l._ramp = ramp(l.stops);
    views.clear(); view = null;
    if (FL || TR) flows = mods.flows.initFlows({ F: FL, T: TR, G, cities, getCam: () => cam, getSize: () => [vw, vh, dpr], getSelected: () => state.selected, fmt, fmtKo });
    dock.querySelector(".dock-more")?.remove();
    document.querySelectorAll(".dlg-loading").forEach((n) => n.remove());
    buildDock(); filterDock();
    if (TL) timebar = mods.timeline.initTimebar(TL, { getLens: () => lenses.find((l) => l.id === state.lens), onChange: () => setLens(state.lens) });
    rebuildScenes();
    buildHelp(); buildAlmanac();
    mods.panels.initPanels({ cities, provinces, nation, LY, flyTo, fmt, fmtWon, PROV_COLORS, openProvince: (id) => openProvince(provById[id], true),
      extraCols: lenses.filter((l) => l.catalog).map((l) => ({ key: l.city, name: l.name, fmt: l.tick })) });
    $("#btn-sources").onclick = () => almanac?.open();
    if ($("#explorer-dialog").open) $("#explorer-dialog .ex-tools input").focus();
    if (wantHelp) $("#btn-help").click();
    if (booted) { // the map was already up: redraw what the new data changes
      addLogoCss();
      if (!lenses.some((l) => l.id === state.lens)) state.lens = "terrain";
      const pend = pendingLens;
      setLens(state.lens);
      if (pend && pend !== state.lens && lenses.some((l) => l.id === pend)) setLens(pend); // a lens still waiting for its tiles keeps waiting
      if (state.selected) { const top = panel.scrollTop; openCity(state.selected); panel.scrollTop = top; }
      else if (state.province) openProvince(state.province, false);
      renderStrip(); staticKey = ""; draw();
    }
  }
  // logos.css (the government emblem in the top bar, logo frames) is added once the map answers, so no logo image is
  // asked for before then
  let logoCss = false;
  function addLogoCss() {
    if (logoCss) return; logoCss = true;
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "css/logos.css"; document.head.append(l);
  }
  // Per-lens tile arrays not yet asked for are fetched while the page is idle, two at a time, the likeliest lenses
  // first (the 사람 group sits at the top of the dock), so a later lens switch finds them in.
  const PREFETCH = ["median_age", "old_share", "extinction_risk", "young_share", "dong", "jobs", "yields.gold", "yields.production", "yields.science", "yields.culture", "yields.food",
    "heritage", "christian", "buddhist", "university", "temp", "precip", "relief", "elev_max", "river", "national_treasure"];
  let prefetching = false;
  function prefetchTiles() {
    if (prefetching) return; prefetching = true;
    const queue = [...new Set([...PREFETCH, ...data.arrays()])].filter((k) => W.has(k) && !W.ready(k));
    const idle = window.requestIdleCallback || ((f) => setTimeout(f, 50));
    const next = () => { const k = queue.shift(); if (k) idle(() => data.ensure([k], "low").catch(() => {}).then(next)); };
    next(); next();
  }
  // Web fonts never hold up the map: both stylesheets are added once it is on screen, and the canvas is redrawn when
  // a face arrives (banners are set in Gowun Batang).
  function loadFonts() {
    for (const href of ["https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css",
      "https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@400;700&display=swap"]) {
      const l = document.createElement("link"); l.rel = "stylesheet"; l.href = href; document.head.append(l);
    }
    document.fonts?.addEventListener?.("loadingdone", () => { staticKey = ""; draw(); });
  }

  // Stage 4 is asked for now that the first view's own files are in. A link that needs deferred data (a time lens, a
  // catalog lens, a trade route, a scene) waits for it; any other view is shown at once, with a short grace so a fast
  // connection gets everything in one go. A link's lens also waits for its tile arrays.
  const initial = parseHash(location.hash);
  const needsAll = !!(initial.s || initial.f || initial.y != null || initial.m || (initial.l && !lenses.some((l) => l.id === initial.l)));
  later(); loadSurround();
  // (the grace applies only when the first files came quickly; a slow link shows the map without waiting)
  const got = await (needsAll ? later() : Promise.race([later(), new Promise((r) => setTimeout(r, performance.now() < 2500 ? 150 : 0))]));
  if (got) upgrade(got); else later().then(upgrade).catch((err) => console.error(err));
  later().catch(() => null).then(() => prefetchTiles());
  {
    const sc = initial.s ? scenes.find((x) => x.id === initial.s) : null, L0 = lenses.find((l) => l.id === (sc ? sc.state.l : initial.l));
    if (L0) await data.ensure(needsOf(L0)).catch(() => {});
  }
  // the lens is set right away; the rest of a shared link (city, year, routes, camera) needs the canvas size, so it
  // is applied on the first layout, and only then does the app start writing to the hash
  setLens(lenses.some((l) => l.id === initial.l) ? initial.l : "terrain");
  const stagesGone = stagesDone();
  document.body.classList.add("live");
  new ResizeObserver(() => {
    resize();
    if (!fitted && vw > 0 && vh > 0) {
      fit(); fitted = true; hash.restore(initial);
      // a link to a city that carries no camera (the /c/<id>/ share pages): show where the city is, with its neighbours
      // around it, in the part of the map the panel leaves free
      if (state.selected && !initial.v && !state.scene) { frameCities([state.selected.id], 2.1, 60, true); autoLevel(true); } // the city spans a little under half of the free map
      hash.start(); hash.replace(); draw();
      stagesGone.then(() => { hintAfterStages = true; hint.render(); draw(); });
    }
  }).observe(canvas);
  renderStrip();
  booted = true;
  window.__app = { W, G, cam, cities, provinces, state, lenses, scenes, get placer() { return placer; }, PRIO, openScene, leaveScene, setLens, setFlow, flyTo, draw, fit, readState, applyState, sharePng, openProvince, copyLink, cityCard, flyToDong, loadDongs,
    get unit() { return view.kind; }, get view() { return view; }, setUnit, viewOf,
    bench: () => { staticKey = ""; const t = performance.now(); render(); return Math.round(performance.now() - t); } };
  if (upgraded) addLogoCss();
  (window.requestIdleCallback || setTimeout)(loadFonts);
}
