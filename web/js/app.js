import { drawNeighborLines, drawNeighborLabels } from "./neighbors.js";
import { applyDmz, drawDmzLand, drawDmzLine, onDmzLand } from "./dmz.js";
import { lucide } from "./icons.js";
import { fmt, fmtYield, shortName, ymd, quantile } from "./numbers.js";
import { cityPanelHtml } from "./citypanel.js";
import { initCompare } from "./compare.js";
import { initQuiz } from "./quiz.js";
import { similarSection } from "./similar.js";
import { toast } from "./toast.js";
import { initAbout } from "./about.js";
import { makeEasterEgg } from "./easteregg.js";
import { makeDongs, dongTableHtml } from "./dongs.js";
import { makeTip, iconTipHtml, metroTipHtml, cellDetailHtml } from "./tips.js";
import { placeBanners, MAJOR } from "./banners.js";
import { locate, loadHome, saveHome, forgetHome } from "./locate.js";
import { initDock } from "./dock.js";
import { initYieldBar } from "./yieldbar.js";
import { POWER, PRIO, makePlacer, indexFacilities, claimWonders, drawSurroundLabels, drawIcons } from "./overlays.js";
import { initLegend, lensT, lensInv } from "./legend.js";
import { initHashState, parseHash } from "./hashstate.js";
import { initSearchBox } from "./search.js";
import { SHARE_FORMATS } from "./formats.js";
import { makeLenses, YIELDS, bandOf } from "./lenses.js";
import { SITE, siteReady } from "./site.js";
import { UI, YIELD_COLORS, HEALTH_COLOR, PROV_COLORS, TERRAIN_COLORS, NA, naPattern, inkOn } from "./palettes.js";
import { worldLoader, geometry, pickHex, fitCamera, homeCamera, clampCamera, minScale, TBASE_OF, builtUpOf, terrainColor, hexRgb, mix, rgb, SQ3, pixelRatio, edgePath } from "./world.js";
import { makeSprites } from "./terrainsprites.js";
import { citySize, makeMetros } from "./banner.js";
import { makeBuildings } from "./buildings.js";
import { makeCityTiles } from "./citytiles.js";
import { stage, stagesDone, handoff } from "./stages.js";
import { makeTerrain3d } from "./terrain3d.js";
import { makeCityView, ZOOM as CITY_ZOOM } from "./cityview.js";
import { makeLife } from "./life.js";
import { makeFeel } from "./feel.js";
import { makeDongChips, chipTipHtml } from "./dongchips.js";
import { drawShields } from "./roadsigns.js";
import { makeSeabed, seaName } from "./seabed.js";
import { initGrade, gradeName } from "./grade.js";
import { initChat } from "./chat.js";
import { drawSeaRoutes, drawWaves, makeFerries } from "./searoutes.js";
import { makeMarineParks } from "./marineparks.js";
import { deckRuns } from "./bridges.js";
// Renders Korea as a hex map from web/data/*.json (built by scripts/build.py). boot.js draws the first picture and
// calls main(); the modules a first view does not need (panels, time travel, trade routes, help, almanac, share
// pictures, scenes, logos, the 시도 panel) are fetched once the map answers (later() below).
const lazy = { // module → its import, started once
  panels: () => import("./panels.js"), timeline: () => import("./timeline.js"), flows: () => import("./flows.js"), help: () => import("./help.js"),
  almanac: () => import("./almanac.js"), share: () => import("./share.js"), sharecard: () => import("./sharecard.js"), province: () => import("./province.js"),
  logos: () => import("./logos.js"), scenes: () => import("./scenes.js"), landmarks: () => import("./landmarks.js"),
  wonder3d: () => import("./wonder3d.js"), real3d: () => import("./real3d.js"), dokdo: () => import("./dokdo.js"), busan: () => import("./busan.js"),
};
// 독도's feature page (dokdo.js) plays music; the AudioContext is made here, inside the click, so every browser lets it sound
const openDokdo = () => {
  let ac = null;
  try { if (localStorage.getItem("kan.dokdo.music") !== "off") { const AC = window.AudioContext || window.webkitAudioContext; if (AC) { ac = new AC(); ac.resume?.(); } } } catch { ac = null; }
  return need("dokdo").then((m) => m.openDokdo({ ac }));
};
const mods = {}, modP = {};
const need = (name) => (modP[name] ||= lazy[name]().then((m) => (mods[name] = m)));
// 실사 3D spots (real3d.js, data/real3d/<spot>.json): 시군구 id → spot
const REAL3D = { 26350: "haeundae" };
const SURROUND_LAND = "#3d5049"; // neighbouring land without data: between sea and terrain, deliberately quiet
const $ = (s) => document.querySelector(s);
// 은/는, 이/가 …: the particle that fits the last syllable of a name (a final consonant or not)
const josa = (w, withCoda, without) => { const ch = String(w).trim().slice(-1).charCodeAt(0); return w + (ch >= 0xac00 && ch <= 0xd7a3 && (ch - 0xac00) % 28 ? withCoda : without); };

const ICON = {
  ...Object.fromEntries(Object.entries(YIELDS).map(([k, Y]) => [k, lucide(Y.icon, Y.color)])),
  people: lucide("users", UI.pearl), health: lucide("heart-pulse", HEALTH_COLOR), trade: lucide("route", UI.nacre), rail: lucide("train-front", UI.pearl),
  growth: lucide("trending-up", UI.nacre), heritage: lucide("landmark", YIELD_COLORS.gold), factory: lucide("factory", UI.nacre),
};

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
  let LY = { rivers: [], facilities: [], wonders: [], parks: [] }, SHIELDS = null, FL = null, TR = null, VT = {}, T = null, TL = null, sources = [], AGGM = {};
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
  const lenses = makeLenses(W, cityAt, cities, provinces, [], { hexRgb, nation });
  const groupLenses = (list) => { // keep each group's lenses together (one heading per group), groups in order of first appearance
    const order = [...new Set(list.map((l) => l.group))];
    return order.flatMap((g) => list.filter((l) => l.group === g));
  };
  lenses.splice(0, lenses.length, ...groupLenses(lenses));
  let timebar = null;
  let egg = null; // 해운대구 이스터에그 (easteregg.js), set up with the 정보 dialog
  const provById = Object.fromEntries(provinces.map((p) => [p.id, p]));
  const provIdx = Object.keys(provById).sort();
  const cityByIdx = W.owner.length ? Object.fromEntries(cities.map((c) => [c.id, c])) : {};
  const cityIds = cities.map((c) => c.id).sort();
  const cityOfOwner = (o) => (o >= 0 ? cityByIdx[cityIds[o]] : null);

  // unitPref: the 비교 단위 chosen by hand ("p" 시도, "c" 시군구, "h" 칸) or "auto" (by zoom)
  let tour = null; // 틀어 두기 (tour.js), made on first use
  const state = { lens: "terrain", hover: -1, selected: null, province: null, showRoads: true, showLandmarks: true, scene: null, highlight: null, sceneCam: null, unitPref: "auto" };
  const cityByOwner = cityIds.map((id) => cityByIdx[id]), provByIdx = provIdx.map((id) => provById[id]);
  const UNIT = { p: { key: "p", name: "시도", recs: provByIdx, idx: W.province }, c: { key: "c", name: "시군구", recs: cityByOwner, idx: W.owner } };
  const canvas = $("#map"), mainCtx = canvas.getContext("2d");
  let ctx = mainCtx; // drawing helpers use `ctx`; render() points it at the offscreen cache while drawing the map
  const sc = document.createElement("canvas"), sctx = sc.getContext("2d");
  let staticKey = "", fillsVer = 0;
  // the map layer's camera and the rest of its key, for drawing it moved while the camera is in motion (render)
  let staticRest = "", scCam = null, inMotion = false, lastFull = 0, movedFrames = 0, settleTimer = 0, fullDraws = 0;
  // scDpr: the pixel density the map layer was last drawn at. A drawing made while the camera moves (the occasional
  // refresh during a long drag or pinch, a fly-to) is made at density 1: a quarter of the pixels on a 2× screen, which
  // on a phone was most of what made each of those refreshes a visible hitch. Once the camera rests it is drawn sharp.
  let scDpr = 1;
  // Sharpening late: where drawing the layer sharp is slow (sharpCost, measured: a phone), the soft layer stays on screen
  // a little longer after the camera stops and the sharp one is drawn when the page is idle, so a finger that comes
  // back for the next drag right away does not land on that long frame.
  let sharpCost = 0, idleWait = 0;
  const SHARP_SLOW = 40, SHARP_LATER = 260;
  function settle() {
    const atLayer = scCam && scCam.x === cam.x && scCam.y === cam.y && scCam.s === cam.s; // the next drawing is the sharp one
    if (atLayer && scDpr !== dpr && sharpCost > SHARP_SLOW) {
      const at = cam.x + "," + cam.y + "," + cam.s;
      idleWait = setTimeout(() => {
        idleWait = 0;
        (window.requestIdleCallback || setTimeout)(() => { if (at === cam.x + "," + cam.y + "," + cam.s && !idleWait) { inMotion = false; draw(); } }, { timeout: 400 });
      }, SHARP_LATER);
      return;
    }
    inMotion = false; draw();
  }
  const MOTION_IDLE = 140, MOTION_FULL = 450;
  const t3 = makeTerrain3d({ W, G, onChange: () => { staticKey = ""; draw(); hash?.replace(); } });
  const K = W.R / 2500;
  const cam = { s: 6, x: 0, y: 0 }; // s = px per hex radius; (x, y) = world point at canvas top-left
  let dpr = 1, vw = 0, vh = 0, pixelH = 0; // pixelH: the studio (studio.js) asks for a canvas exactly this many pixels tall

  function resize() {
    dpr = pixelH && canvas.clientHeight ? pixelH / canvas.clientHeight : pixelRatio(); // the studio asks for an exact height; else capped (world.js)
    vw = canvas.clientWidth; vh = canvas.clientHeight;
    canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
    draw();
  }
  // (the same frame boot.js drew; once the surrounding land is in, held inside it as clampCam would, so "fitted" is one
  // camera whichever of the two the first frames used)
  const fitCam = (cover) => clampCamera(fitCamera(G, vw, vh, cover), G, vw, vh, SUR?.bounds);
  function fit() { Object.assign(cam, fitCam()); }
  // the first view of a bare address: 부산 in the middle (world.js homeCamera); "0" and 전체 보기 still fit the country
  function goHomeView() { Object.assign(cam, clampCamera(homeCamera(G, W, vw, vh, provIdx.indexOf("26")), G, vw, vh, SUR?.bounds)); }
  // The view never leaves the drawn world: the surrounding land's extent once loaded, a margin around the grid before.
  // So zooming out stops when the map fills the screen, and panning stops at its edge — no empty band.
  const clampCam = () => clampCamera(cam, G, vw, vh, SUR?.bounds);
  // Land around the country (북한, 중국 동해안, 일본 서부·대마도): background only, no statistics. data/surround.json
  let SUR = null;
  // the camera untouched since the first fit is fitted again inside the new bounds (one first view, however the loads race)
  const loadSurround = () => loadOpt("surround").then((d) => { if (d && Array.isArray(d.polys)) { const was = fitted && camIsFit(); SUR = d; if (was) { fit(); hash?.replace(); } staticKey = ""; draw(); } }); // (stage 4)
  // 이웃 나라 도시·도 이름 (neighbors.js): loaded after the surrounding land, background only
  let NBR = null;
  const loadNeighbors = () => loadOpt("neighbors").then((d) => { if (d && Array.isArray(d.cities)) { NBR = d; staticKey = ""; draw(); } });
  // 휴전선 as a land border (dmz.js, data/dmz.json): the tiles past it stop being coast water, the line is drawn
  let DMZ = null;
  const loadDmz = () => loadOpt("dmz").then((d) => { if (d && Array.isArray(d.skip)) { applyDmz(W, G, d); G.edges(); DMZ = d; fillsVer++; staticKey = ""; draw(); } });
  // 바다 수심: depth bands and 등심선 under everything (seabed.js, data/bathymetry.json)
  let SEA = null, MP = null; // MP: 해상·해안 국립공원의 바다 구역 (marineparks.js), once layers.json is in
  const loadSeabed = () => loadOpt("bathymetry").then((d) => { if (d && Array.isArray(d.bands)) { SEA = makeSeabed(d); staticKey = ""; draw(); } }); // (stage 4)
  // 뱃길: ferry routes and the ferries on them (searoutes.js, data/sea_routes.json)
  let ROUTES = null, ferries = null;
  const loadRoutes = () => loadOpt("sea_routes").then((d) => {
    if (!d?.routes) return;
    ROUTES = d;
    const fc = document.createElement("canvas");
    fc.id = "ferry-layer"; fc.setAttribute("aria-hidden", "true"); canvas.after(fc);
    ferries = makeFerries({ canvas: fc, cam, doc: d, metrics: () => ({ vw, vh, dpr }), reducedMotion, getBoxes: () => placer?.boxes || [],
      active: () => (state.lens === "terrain" || state.lens === "political") && cam.s / K >= 2.5 && !cityView.city && !document.hidden });
    staticKey = ""; draw();
  }); // (stage 4)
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
  const buildings = makeBuildings({ W, G, ensure: data.ensure, onData: () => { staticKey = ""; draw(); } }); // 2.5D blocks on built-up tiles
  // 도시 뷰 세분화 (citytiles.js): the framed city's tiles cut into lots, each with its 아파트, 학교, 병원, 역 …
  const cityTiles = makeCityTiles({ W, G, ensure: data.ensure, onData: () => { staticKey = ""; draw(); }, builtUp, level: (i) => buildings.level(i), extras: (i) => tileExtras(i) });
  let extrasOf = null, extrasCity = null;
  function tileExtras(i) { // a city's tiles' own things, worked out once per city: 시청·구청, stations, ports, airports, plants, landmarks
    const c = cityView.city;
    if (c !== extrasCity) {
      extrasCity = c; extrasOf = new Map();
      const at = (j) => { let e = extrasOf.get(j); if (!e) extrasOf.set(j, (e = {})); return e; };
      if (c) {
        const mine = new Set(c.cells);
        at(c.centre).hall = true;
        for (const st of TR?.stations || []) if (st.x != null) { const j = pickHex(W, st.x, st.y); if (mine.has(j)) at(j).stations = (at(j).stations || 0) + 1; }
        for (const f of LY.facilities) if (mine.has(f.cell)) { const e = at(f.cell); if (f.kind === "station") e.stations = Math.max(1, e.stations || 0); else e[f.kind] = true; }
        for (const h of BSN ? BSN.harbor(c.id) : []) for (const [x, y] of [[h.x, h.y], ...(h.quays || [])]) for (const j of ((h0) => (h0 >= 0 ? [h0, ...G.nb(h0)] : []))(pickHex(W, x, y))) if (mine.has(j) && W.terrain[j] > 0) at(j).port = true;
        if (LMK) for (const lm of LMK.ofCity(c.id)) if (lm.cat !== "bridge" && mine.has(lm.cell)) at(lm.cell).keep = true;
      }
    }
    return extrasOf.get(i) || {};
  }
  let fills = [];

  // ---- 비교 단위 (comparison unit): 시도 16곳 · 시군구 230곳 · 칸 ----
  // A lens is shown through a "view": the lens itself at its native unit, or a derived object (prototype = the lens)
  // whose values, colour range and format are those of the unit. Everything on screen reads the view.
  const nativeKind = (L) => (L.bivar || isCityLens(L) ? "c" : "h");
  const canUnit = (L) => !!((L.stops || L.bivar) && (L.unitVal || L.bivar));
  // colour range of a lens over a set of units: 16 시도 → min–max; 230 시군구 → 2nd–98th percentile;
  // a diverging lens keeps its reference value at the centre and reaches the farthest unit (95th percentile for cities)
  function unitRange(L, kind, vals) {
    const log = L.scale === "log";
    const a = vals.filter((v) => v != null && !Number.isNaN(v) && (!log || v > 0)).sort((x, y) => x - y);
    if (!a.length) return [L.min, L.max];
    if (L.mid != null) {
      const d = a.map((v) => Math.abs(log ? Math.log(v / L.mid) : v - L.mid)).sort((x, y) => x - y);
      const sp = (kind === "p" ? d.at(-1) : quantile(d, 0.95)) || (log ? 1 : Math.abs(L.mid) || 1);
      return log ? [L.mid / Math.exp(sp), L.mid * Math.exp(sp)] : [L.mid - sp, L.mid + sp];
    }
    const lo = kind === "p" ? a[0] : quantile(a, 0.02);
    let hi = kind === "p" ? a.at(-1) : quantile(a, 0.98);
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
    const rest = [vw, vh, dpr, state.lens, fillsVer, state.showRoads, state.selected?.id, state.province?.id, state.dong?.k, cityView.on && LMK ? 1 : 0].join("|");
    const key = [cam.x, cam.y, s, rest].join("|");
    // While the camera is moving (a drag, a pinch, the wheel, a fly-to) the map layer is not drawn again on every frame:
    // the last one is moved and scaled to where it now belongs, and drawn afresh once the camera has been still for a
    // moment (or every MOTION_FULL ms during a long gesture, so the edges it uncovers fill in). On a phone the full layer
    // is most of a frame's cost; this keeps the gesture at the screen's rate. Anything else that changes (lens, selection,
    // size) draws it in full at once.
    const now = performance.now();
    let moved = null;
    if (key !== staticKey) {
      // (staticKey = "" asks for a full drawing; a soft layer for the same camera is not a camera move: see scDpr)
      const camOnly = staticKey !== "" && rest === staticRest && scCam && (cam.x !== scCam.x || cam.y !== scCam.y || s !== scCam.s);
      // "in motion" = the frame before this one moved the camera too (not a time window: a slow phone's frames are far
      // apart). A long gesture still gets a full drawing now and then: after MOTION_FULL ms and at least 8 moved frames
      // (a frame count too, since the canvas rasterises later than render() returns and its cost cannot be timed here).
      if (camOnly && inMotion && (now - lastFull < MOTION_FULL || movedFrames < 8)) { moved = scCam; movedFrames++; }
      if (camOnly) { inMotion = true; clearTimeout(settleTimer); clearTimeout(idleWait); idleWait = 0; settleTimer = setTimeout(settle, MOTION_IDLE); }
    }
    if (key !== staticKey && !moved) {
      const sd = inMotion && dpr > 1.25 ? 1 : dpr; // (see scDpr)
      // a soft drawing keeps a key that never matches, so the first frame at rest draws it again at full density
      staticKey = sd === dpr ? key : "soft|" + key; staticRest = rest; scCam = { x: cam.x, y: cam.y, s }; lastFull = now; fullDraws++; movedFrames = 0; scDpr = sd;
      hash?.later();
      const sw = sd === dpr ? canvas.width : Math.max(1, Math.round(canvas.width * sd / dpr)), sh = sd === dpr ? canvas.height : Math.max(1, Math.round(canvas.height * sd / dpr));
      if (sc.width !== sw || sc.height !== sh) { sc.width = sw; sc.height = sh; }
      const t0 = performance.now();
      ctx = sctx;
      ctx.setTransform(sd, 0, 0, sd, 0, 0);
      ctx.fillStyle = TERRAIN_COLORS.ocean; ctx.fillRect(0, 0, vw, vh);
      const r0 = Math.max(0, Math.floor(cam.y / 1.5) - 1), r1 = Math.min(W.rows - 1, Math.ceil((cam.y + vh / s) / 1.5) + 1);
      const c0 = Math.max(0, Math.floor(cam.x / SQ3) - 1), c1 = Math.min(W.cols - 1, Math.ceil((cam.x + vw / s) / SQ3) + 1);
      ctx.setTransform(sd * s, 0, 0, sd * s, -cam.x * s * sd, -cam.y * s * sd);
      if (SEA) SEA.draw(ctx, s, zs);
      if (SUR) { // neighbouring land: one muted tone under everything, a faint coast line
        SUR.path ||= SUR.polys.reduce((p, { ring: r }) => { p.moveTo(r[0][0], r[0][1]); for (let j = 1; j < r.length; j++) p.lineTo(r[j][0], r[j][1]); p.closePath(); return p; }, new Path2D());
        ctx.fillStyle = SURROUND_LAND; ctx.fill(SUR.path);
        ctx.strokeStyle = "rgba(242,234,216,.3)"; ctx.lineWidth = 1 / s; ctx.stroke(SUR.path);
        drawNeighborLines(ctx, NBR, s);
      }
      drawDmzLand(ctx, DMZ);
      const grow = 1 + 0.6 / s; // overlap hexes slightly to hide seams
      const byColor = new Map();
      const wide = s >= 3.2 && (r1 - r0) * (c1 - c0) > 12000; // a wide view: the cached whole-grid paths (hexPaths)
      if (s >= 3.2 && !wide) for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const i = r * W.cols + c;
        if (W.owner[i] < 0 && W.terrain[i] === 0) continue; // deep ocean = background
        const f = fills[i];
        let a = byColor.get(f); if (!a) byColor.set(f, (a = [])); a.push(i);
      }
      const tiny = s < 3.2; // hexes this small are drawn as offset bricks: same tiling, a fraction of the path work
      if (tiny) { // … and the bricks are one small picture, a pixel per half brick, scaled up without smoothing (tinyBricks)
        const b = tinyBricks();
        ctx.save(); ctx.imageSmoothingEnabled = false;
        ctx.drawImage(b, -SQ3 / 2, -0.75, b.width * SQ3 / 2, b.height * 1.5);
        ctx.restore();
      } else if (wide) for (const [f, p] of hexPaths(s)) {
        if (f === NA.key) { naFill.setTransform(new DOMMatrix().scale(1 / s)); ctx.fillStyle = naFill; } else ctx.fillStyle = f;
        ctx.fill(p);
      } else for (const [f, arr] of byColor) {
        ctx.beginPath();
        for (const i of arr) {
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
      if (t3.active(state.lens, s)) t3.draw(ctx, { r0, r1, c0, c1, s, fills }); // 3D 지형: walls over the lower tiles' tops
      if (state.lens === "terrain" && s > 9) drawGlyphs(r0, r1, c0, c1);
      const lines = (arr, style, w) => {
        ctx.strokeStyle = style; ctx.lineWidth = w / s; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke(edgePath(arr)); // (world.js: the sides joined into runs, built once)
      };
      if (MP && (state.lens === "terrain" || state.lens === "political")) MP.fill(ctx, s, { r0, r1, c0, c1 });
      const seaMap = state.lens === "terrain" || state.lens === "political"; // 뱃길 and 물결무늬 (searoutes.js)
      if (state.lens === "terrain") drawWaves(ctx, { W, G, r0, r1, c0, c1, s, zs });
      lines(G.coastEdges, "rgba(242,234,216,.55)", zs > 6 ? 1.2 : 0.7);
      drawDmzLine(ctx, DMZ, s, zs);
      if (seaMap && ROUTES) drawSeaRoutes(ctx, ROUTES, { s, zs });
      // Civ roads (고속도로) and railroads (간선철도)
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      if (state.showRoads && zs >= 3.5) {
        const poly = linesPath;
        // 도시 뷰 comes in close enough that the map's wide strokes would be half a tile wide: there roads and rails
        // keep to the size of a street (world units), so its cars and trains (life.js) fit on them
        const wid = (px, cap) => (cityView.on ? Math.min(px, cap * s) : px) / s;
        if (LY.railways) {
          const rp = poly(LY.railways); ctx.strokeStyle = "rgba(30,30,34,.75)"; ctx.lineWidth = wid(Math.max(1.6, zs * 0.14), 0.09); ctx.stroke(rp);
          if (zs > 9) { ctx.setLineDash([1.2 / s, 4 / s]); ctx.strokeStyle = "rgba(220,215,200,.9)"; ctx.lineWidth = wid(Math.max(3.5, zs * 0.3), 0.15); ctx.stroke(rp); ctx.setLineDash([]); }
        }
        if (LY.motorways) {
          const mp = poly(LY.motorways); ctx.strokeStyle = "rgba(120,80,40,.55)"; ctx.lineWidth = wid(Math.max(2.4, zs * 0.2), 0.2); ctx.stroke(mp);
          ctx.strokeStyle = "rgba(226,196,140,.85)"; ctx.lineWidth = wid(Math.max(1.2, zs * 0.1), 0.14); ctx.stroke(mp);
        }
      }
      for (const rv of LY.rivers) {
        if (!rv.major && zs < 5) continue;
        ctx.strokeStyle = state.lens === "terrain" ? "#5d9cc4" : "rgba(130,190,230,.7)";
        ctx.lineWidth = (rv.major ? Math.max(2, zs * 0.22) : Math.max(1, zs * 0.1)) / s; ctx.stroke(linesPath(rv.lines));
      }
      if (state.lens === "terrain" || state.lens === "political") {
        ctx.setLineDash([3 / s, 3 / s]);
        lines(G.parkEdges, "rgba(170,230,150,.9)", zs > 10 ? 2 : 1.2);
        ctx.setLineDash([]);
      }
      // 시도 단위: no city borders, province borders drawn heavier over a dark casing
      if (zs > 3 && !unitP) lines(G.cityEdges, "rgba(20,20,20,.4)", zs > 10 ? 1.2 : 0.6);
      if (unitP) lines(G.provEdges, "rgba(20,17,12,.6)", zs > 10 ? 5.5 : 4);
      lines(G.provEdges, unitP ? "rgba(255,248,230,.95)" : "rgba(255,248,230,.85)", unitP ? (zs > 10 ? 3.4 : 2.2) : zs > 10 ? 3 : 1.6);
      if (state.highlight) for (const o of state.highlight) outlineCity(cityOfOwner(o), UI.pearl, 1.6);
      if (state.dong) { outlineCells(state.dong.cells, "rgba(20,17,12,.85)", 5); outlineCells(state.dong.cells, UI.pearl, 2.2); }
      if (state.province) {
        const e = provOutline(state.province);
        ctx.beginPath();
        for (let j = 0; j < e.length; j += 4) { ctx.moveTo(e[j], e[j + 1]); ctx.lineTo(e[j + 2], e[j + 3]); }
        ctx.lineJoin = "round"; ctx.lineCap = "round";
        ctx.strokeStyle = "rgba(20,17,12,.8)"; ctx.lineWidth = 6 / s; ctx.stroke();
        ctx.strokeStyle = "#9fd3c7"; ctx.lineWidth = 3 / s; ctx.stroke();
      }
      ctx = mainCtx;
      // how long a sharp drawing takes here, to the next frame (the canvas rasterises after render returns)
      if (sd === dpr && dpr > 1.25) requestAnimationFrame((t) => { sharpCost = sharpCost ? 0.6 * sharpCost + 0.4 * (t - t0) : t - t0; });
    }
    // the map layer as drawn for scCam, mapped to the camera now: device pixel p → p·(s/s₀) + (x₀ − x)·s·dpr
    const f = dpr / scDpr; // (a soft layer is scaled up to the screen's density)
    const blit = moved ? [f * s / moved.s, 0, 0, f * s / moved.s, (moved.x - cam.x) * s * dpr, (moved.y - cam.y) * s * dpr] : [f, 0, 0, f, 0, 0];
    if (moved) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = TERRAIN_COLORS.ocean; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    ctx.setTransform(...blit);
    ctx.drawImage(sc, 0, 0);
    cityView.backdrop(ctx, sc, staticKey, blit); // 도시 뷰: the map around the city out of focus
    if (state.hover >= 0 && W.owner[state.hover] >= 0) {
      ctx.setTransform(dpr * s, 0, 0, dpr * s, -cam.x * s * dpr, -cam.y * s * dpr);
      const i = state.hover; ctx.beginPath();
      const hp = unitP ? provByIdx[W.province[i]] : null;
      if (hp) { const e = provOutline(hp); for (let j = 0; j < e.length; j += 4) { ctx.moveTo(e[j], e[j + 1]); ctx.lineTo(e[j + 2], e[j + 3]); } ctx.lineCap = "round"; } // the whole 시도 lights up
      else { ctx.moveTo(G.cx[i] + k[0][0], G.cy[i] + k[0][1]); for (let j = 1; j < 6; j++) ctx.lineTo(G.cx[i] + k[j][0], G.cy[i] + k[j][1]); ctx.closePath(); }
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 2 / s; ctx.stroke();
    }
    if (flash) { // regions the legend just pointed at: a warm outline that glows up three times and fades (paintFlash)
      const t = (performance.now() - flash.t0) / flash.dur;
      if (t >= 1) flash = null;
      else {
        const a = reducedMotion() ? (t < 0.7 ? 1 : (1 - t) / 0.3) : Math.sin(Math.PI * 3 * t) ** 2 * (1 - 0.35 * t);
        ctx.setTransform(dpr * s, 0, 0, dpr * s, -cam.x * s * dpr, -cam.y * s * dpr);
        ctx.lineJoin = "round"; ctx.lineCap = "round";
        const wide = 1 + 0.6 * a; // the line swells as it brightens
        ctx.strokeStyle = `rgba(20,17,12,${(0.55 * a).toFixed(3)})`; ctx.lineWidth = 7 * wide / s; ctx.stroke(flash.path); // casing: reads on pale fills too
        if (!isPhone()) { ctx.shadowColor = `rgba(255,190,40,${a.toFixed(3)})`; ctx.shadowBlur = 14 * dpr; } // glow (phones skip the blur)
        ctx.strokeStyle = `rgba(255,198,52,${a.toFixed(3)})`; ctx.lineWidth = 4.2 * wide / s; ctx.stroke(flash.path);
        ctx.shadowBlur = 0; ctx.shadowColor = "transparent";
        ctx.strokeStyle = `rgba(255,252,232,${a.toFixed(3)})`; ctx.lineWidth = 1.6 * wide / s; ctx.stroke(flash.path);
        draw(); // next frame (the static layer is only blitted)
      }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Everything drawn over the tiles claims its place in one registry (`placer`), in order of importance: the floating
    // panels, the open city's banner, the other banners, wonders and their names, parks and heritage sites, facility
    // badges, institution logos. Banners are laid out first and painted last, so they win their spots and stay on top;
    // the open city's outline goes over the markers and under the banners.
    placer = makePlacer(uiBoxes(), vw, vh);
    const at = { toScreen, G, vw, vh, placer };
    // the big cities (특례시 size and up, and the open city with its neighbours) claim their banner spots before the World
    // Heritage icons, so 서울 is never left unnamed because 종묘 sits on its pin; the rest come after the icons
    const paintBig = layoutBanners(true);
    wonderSpots = claimWonders(LY.wonders, { ...at, r: zs >= 10 ? 10 : 7, nudge: zs < 10 });
    const paintRest = layoutBanners(false), paintBanners = () => { paintRest(); paintBig(); };
    const paintChips = dongChips.layout(ctx, { city: state.selected, s, toScreen, vw, vh, placer, lens: state.lens, current: state.dong?.k }); // 행정동 chips (dongchips.js)
    const surHits = drawSurroundLabels(ctx, SUR, { ...at, zs }); // 독도's mark is clickable
    const lmHits = LMK && state.showLandmarks ? LMK.draw(ctx, { ...at, zs, clear: rimCells(state.selected), focus: cityView.on ? { id: cityView.city.id, s, span: bridgeSpan } : null }) : []; // landmarks.js: bridges, towers, hanok …
    iconHits = drawIcons(ctx, { ...at, s: zs, G, LG, LY, wonderSpots, iconsByCell, clear: rimCells(state.selected), selected: state.selected });
    iconHits.unshift(...lmHits);
    iconHits.push(...surHits);
    if (state.showRoads) iconHits.push(...drawShields(ctx, SHIELDS, { ...at, zs }));
    for (const h of LG.drawPlaces(ctx, { toScreen, G, s: cam.s / K, vw, vh, avoid: placer.raw, selected: state.selected, placer })) iconHits.push(h); // (logos.js claims its own boxes in the placer)
    drawNeighborLabels(ctx, NBR, { ...at, zs }); // 북한·중국·일본 cities and provinces: last, so every Korean name wins its place
    if (state.selected && !cityView.paint(ctx)) { // dark casing, then the nacre line (도시 뷰 paints its veil and glow instead)
      ctx.setTransform(dpr * s, 0, 0, dpr * s, -cam.x * s * dpr, -cam.y * s * dpr);
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      outlineCells(state.selected.cells, "rgba(20,17,12,.9)", 6.5); outlineCells(state.selected.cells, UI.nacre, 3.2);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    paintChips();
    paintBanners();
    drawMinimapView();
    life.wake(); ferries?.wake(); // 도시 뷰's cars, people and boats (life.js) run on their own canvas while the mode is on
  }

  // The whole grid at the zoom where a hex is a few pixels: tile (r, c) covers pixels 2c + (r & 1) and the next one of row
  // r, so odd rows sit half a tile over, as the hexes do. Deep ocean is left clear. Remade when the fills change.
  let bricks = null, bricksVer = -1;
  function tinyBricks() {
    if (bricks && bricksVer === fillsVer) return bricks;
    bricksVer = fillsVer;
    const w = 2 * W.cols + 1, h = W.rows;
    bricks ||= document.createElement("canvas"); bricks.width = w; bricks.height = h;
    const g = bricks.getContext("2d"), img = g.createImageData(w, h), px = new Uint32Array(img.data.buffer);
    const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true }), seen = new Map();
    const u32 = (f) => { // any CSS colour → RGBA as one little-endian word (the hatch of 자료 없음 as its ground colour)
      let v = seen.get(f);
      if (v === undefined && f.startsWith("rgb(")) { const [r, g2, b] = f.slice(4, -1).split(","); v = ((255 << 24) | (b << 16) | (g2 << 8) | +r) >>> 0; seen.set(f, v); } // (rgb() from world.js: most tiles)
      if (v === undefined) {
        probe.clearRect(0, 0, 1, 1); probe.fillStyle = f === NA.key ? NA.fill : f; probe.fillRect(0, 0, 1, 1);
        const d = probe.getImageData(0, 0, 1, 1).data; v = ((d[3] << 24) | (d[2] << 16) | (d[1] << 8) | d[0]) >>> 0; seen.set(f, v);
      }
      return v;
    };
    for (let r = 0; r < h; r++) for (let c = 0; c < W.cols; c++) {
      const i = r * W.cols + c;
      if (W.owner[i] < 0 && W.terrain[i] === 0) continue;
      const v = u32(fills[i]), o = r * w + 2 * c + (r & 1);
      px[o] = v; px[o + 1] = v;
    }
    g.putImageData(img, 0, 0);
    return bricks;
  }

  // polylines ([[x, y], …] each) as one Path2D: roads, rails, rivers. Seen whole (the view holds most of the country)
  // the path is built once per array; zoomed in, only the lines whose box meets the view go in, so the stroke and its
  // dashes are not worked out for the whole country on every drawing.
  const linesPaths = new WeakMap(), linesBoxes = new WeakMap();
  function linesPath(arr) {
    const x0 = cam.x, y0 = cam.y, x1 = x0 + vw / cam.s, y1 = y0 + vh / cam.s;
    if ((x1 - x0) * (y1 - y0) < G.width * G.height * 0.25) {
      let b = linesBoxes.get(arr);
      if (!b) {
        b = new Float32Array(arr.length * 4);
        arr.forEach((ln, k) => { let a = Infinity, c = Infinity, d = -Infinity, e = -Infinity; for (const [x, y] of ln) { a = Math.min(a, x); c = Math.min(c, y); d = Math.max(d, x); e = Math.max(e, y); } b.set([a, c, d, e], k * 4); });
        linesBoxes.set(arr, b);
      }
      const p = new Path2D(), m = 2;
      for (let k = 0; k < arr.length; k++) {
        if (b[k * 4] > x1 + m || b[k * 4 + 2] < x0 - m || b[k * 4 + 1] > y1 + m || b[k * 4 + 3] < y0 - m) continue;
        const ln = arr[k]; p.moveTo(ln[0][0], ln[0][1]); for (let j = 1; j < ln.length; j++) p.lineTo(ln[j][0], ln[j][1]);
      }
      return p;
    }
    let p = linesPaths.get(arr);
    if (!p) { p = new Path2D(); for (const ln of arr) { p.moveTo(ln[0][0], ln[0][1]); for (let j = 1; j < ln.length; j++) p.lineTo(ln[j][0], ln[j][1]); } linesPaths.set(arr, p); }
    return p;
  }

  // The hexes of the whole grid as one Path2D per fill colour, for the zooms where most of the country is on screen:
  // building tens of thousands of hexagons point by point was most of a redraw there. Remade when the fills change or
  // the zoom moves to another half octave (the overlap that hides seams depends on it).
  // A few zoom buckets are kept (for the current fills): building them takes a large part of a second, and zooming
  // back and forth across a bucket edge used to build them again on every crossing (a hitch each time).
  const hexCaches = new Map(); let hexVer = -1;
  function hexPaths(s) {
    const b = Math.round(Math.log2(s) * 2);
    if (hexVer !== fillsVer) { hexVer = fillsVer; hexCaches.clear(); }
    let hexCache = hexCaches.get(b);
    if (hexCache) { hexCaches.delete(b); hexCaches.set(b, hexCache); return hexCache; }
    hexCache = new Map(); hexCaches.set(b, hexCache);
    if (hexCaches.size > 4) hexCaches.delete(hexCaches.keys().next().value);
    // written as SVG path text and parsed once per colour: ~280,000 moveTo/lineTo calls into the browser took a fifth
    // of a second on a fast laptop (and most of a second on a phone); the same path as text parses in a few ms
    const k = G.corners, grow = 1 + 0.6 / 2 ** (b / 2), parts = new Map();
    const ox = k.map((c) => c[0] * grow), oy = k.map((c) => c[1] * grow), r3 = (v) => Math.round(v * 1000) / 1000;
    for (let i = 0; i < G.n; i++) {
      if (W.owner[i] < 0 && W.terrain[i] === 0) continue;
      let a = parts.get(fills[i]); if (!a) parts.set(fills[i], (a = []));
      const x = G.cx[i], y = G.cy[i];
      a.push("M" + r3(x + ox[0]) + " " + r3(y + oy[0]) + "L" + r3(x + ox[1]) + " " + r3(y + oy[1]) + " " + r3(x + ox[2]) + " " + r3(y + oy[2]) + " " +
        r3(x + ox[3]) + " " + r3(y + oy[3]) + " " + r3(x + ox[4]) + " " + r3(y + oy[4]) + " " + r3(x + ox[5]) + " " + r3(y + oy[5]) + "Z");
    }
    for (const [f, a] of parts) hexCache.set(f, new Path2D(a.join("")));
    return hexCache;
  }

  const sprites = makeSprites(W);
  function drawGlyphs(r0, r1, c0, c1) {
    const s = cam.s;
    // 도시 뷰: a landmark of the city stands on its tile in place of that tile's blocks (landmarks.js)
    const keep = cityView.on && LMK ? new Set(LMK.ofCity(cityView.city.id).filter((lm) => lm.cat !== "bridge").map((lm) => lm.cell)) : null;
    // 도시 뷰, close in: the city's own tiles (all but its mountains) are cut into lots (citytiles.js)
    let lots = null;
    if (cityView.on && cityTiles.levelOf(s)) {
      const own = W.owner[cityView.city.centre], list = [];
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const i = r * W.cols + c; if (W.owner[i] === own && W.terrain[i] !== 5 && W.terrain[i] > 0) list.push(i); }
      lots = cityTiles.draw(ctx, list, { s, dpr, city: cityView.city });
    }
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = r * W.cols + c; if (W.owner[i] < 0) continue;
      const t = W.terrain[i], x = G.cx[i], y = G.cy[i];
      if (keep?.has(i) || lots?.has(i)) continue;
      if (builtUp(i)) { buildings.draw(ctx, i, s, dpr); continue; } // blocks of a built-up district (buildings.js)
      sprites.draw(ctx, i, x, y, s * dpr); // illustrated terrain (terrainsprites.js)
    }
  }

  const outlineCity = (city, color, w) => outlineCells(city.cells, color, w);
  function outlineCells(list, color, w) {
    const e = G.outline(list);
    ctx.beginPath();
    for (let j = 0; j < e.length; j += 4) { ctx.moveTo(e[j], e[j + 1]); ctx.lineTo(e[j + 2], e[j + 3]); }
    ctx.strokeStyle = color; ctx.lineWidth = w / cam.s; ctx.stroke();
  }

  // outer boundary of a province (edges shared with another province or the sea), computed once per province
  const provOutlines = {};
  function provOutline(p) {
    if (provOutlines[p.id]) return provOutlines[p.id];
    const idx = provIdx.indexOf(p.id);
    return (provOutlines[p.id] = new Float32Array(G.outline(landIdx.filter((i) => W.province[i] === idx), (j) => W.province[j] === idx)));
  }

  // tiles on either side of the open city's border: markers stay off them so the outline reads
  let rimOf = null, rim = new Set();
  function rimCells(c) {
    if (c === rimOf) return rim;
    rimOf = c; rim = c ? G.rim(c.cells) : new Set();
    return rim;
  }
  let wonderSpots = [], iconHits = [], iconsByCell = new Map(), placer = makePlacer(), LMK = null, BSN = null;
  const iconAt = (x, y) => iconHits.slice().reverse().find((h) => (h.x - x) ** 2 + (h.y - y) ** 2 <= (h.r + 2) ** 2);

  let bannerHits = [];
  const byPop = [...cities].sort((a, b) => b.population - a.population);
  // zoomed out, the 자치구 of one metro share a single banner ("서울", "부산") (banner.js)
  const metros = makeMetros(cities, G);
  const byPopOverview = [...cities.filter((c) => !c.metro), ...Object.values(metros)].sort((a, b) => b.population - a.population);
  const provByPop = [...provinces].sort((a, b) => b.population - a.population);
  // a metro banner stands for a whole 시도 when that 시도 is nothing but the metro's 자치구 (서울, 부산 …; not 광주)
  for (const m of Object.values(metros)) { const p = provById[m.province]; m.prov = p && p.cities.length === m.members.length ? p : null; }
  // zoomed out (where a metro shows one banner, not its 자치구), a click on a 광역시 is a click on the 광역시 itself:
  // the 시도 opens first, and a second click on it reaches the 자치구 (as in 시도 단위). The 시도 when that holds, else null.
  // (A 자치구 of that metro already open lets the next one open too.)
  const metroProvAt = (c) => (c?.metro && view && view.kind !== "p" && cam.s / K < 7 && state.selected?.metro !== c.metro ? metros[c.metro]?.prov || null : null);
  // Banners follow the 비교 단위: one per 시도 (at its `centre`) in 시도 mode, cities otherwise. With a value lens on,
  // the chip shows that unit's value of the lens; 지형 and 행정구역 keep the Civ size number.
  // the floating panels, in canvas coordinates: a banner under one of them is moved (시도) or left out (city)
  const UI_BOXES = ["#lens-dock", "#legend", "#scene-strip", "#minimap", "#timebar", "#btn-about", "#hint", "#city-panel", "#compare-tray"].map($);
  $("#stage").append(t3.button); UI_BOXES.push(t3.button); // the 3D 지형 switch (terrain3d.js)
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
  let bannerRows = 0;
  function layoutBanners(major) {
    const s = cam.s / K, zoomedOut = s < 7;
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
    // largest first, so the big places win a contested spot; the city that is open goes before all of them, and the
    // cities around it next, so its neighbours are named before a far-away big city takes the room
    const order = unitP ? provByPop : zoomedOut ? byPopOverview : byPop, first = !unitP && state.selected && order.includes(state.selected) ? state.selected : null;
    const head = first ? [first, ...neighboursOf(first).filter((c) => order.includes(c))] : [], inHead = new Set(head);
    const all = first ? [...head, ...order.filter((c) => !inHead.has(c))] : order;
    const isMajor = (c) => unitP || inHead.has(c) || c.population >= MAJOR;
    const r = placeBanners(ctx, { order: all.filter((c) => isMajor(c) === major), first, unitP, figure, s, toScreen, G, vw, vh, placer, LG,
      selected: state.selected, province: state.province, rows: major ? undefined : bannerRows });
    if (major) { bannerHits = r.hits; bannerRows = r.rowsLeft; } else bannerHits = [...bannerHits, ...r.hits];
    return r.paint;
  }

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
  // a click on the minimap glides the view there; a drag on it carries the view along under the pointer
  let mmDrag = null;
  const mmWorld = (e) => { const r = mm.getBoundingClientRect(); return [(e.clientX - r.left - mmo[0]) / mms, (e.clientY - r.top - mmo[1]) / mms]; };
  const centreOn = ([wx, wy]) => { cam.x = wx - vw / cam.s / 2; cam.y = wy - vh / cam.s / 2; draw(); };
  mm.addEventListener("pointerdown", (e) => {
    stopFling();
    try { mm.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    mmDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, glide: 0 };
    mm.classList.add("dragging");
  });
  mm.addEventListener("pointermove", (e) => {
    if (!mmDrag || e.pointerId !== mmDrag.id) return;
    if (!mmDrag.moved && Math.abs(e.clientX - mmDrag.x) + Math.abs(e.clientY - mmDrag.y) < 3) return;
    mmDrag.moved = true; centreOn(mmWorld(e));
  });
  const mmEnd = (e) => {
    if (!mmDrag || e.pointerId !== mmDrag.id) return;
    const d = mmDrag; mmDrag = null; mm.classList.remove("dragging");
    if (d.moved || e.type !== "pointerup") return;
    const [wx, wy] = mmWorld(e);
    panBy((wx - (cam.x + vw / cam.s / 2)) * cam.s, (wy - (cam.y + vh / cam.s / 2)) * cam.s); // (eased, or a jump when motion is reduced)
  };
  mm.addEventListener("pointerup", mmEnd);
  mm.addEventListener("pointercancel", mmEnd);

  // ---- interaction ----
  // one pointer pans (or, without moving, picks); two pointers pinch: the world point under their midpoint stays
  // under it while the distance between them sets the scale. touch-action: none on the canvas keeps the page still.
  let drag = null, pinch = null;
  const pts = new Map();
  const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const pinchNow = () => { const [a, b] = [...pts.values()]; return { d: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])), mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2 }; };
  canvas.addEventListener("pointerdown", (e) => {
    stopFling(); zAnim = null;
    pts.set(e.pointerId, local(e));
    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    intro?.dismiss(); panAnim = 0; hideChip();
    if (pts.size === 2) { const p = pinchNow(); pinch = { d: p.d, s: cam.s, wx: p.mx / cam.s + cam.x, wy: p.my / cam.s + cam.y }; drag = null; hideTip(); return; }
    if (pts.size === 1) drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false, trail: [[e.clientX, e.clientY, e.timeStamp]] };
  });
  canvas.addEventListener("pointermove", (e) => {
    const [mx, my] = local(e);
    if (pts.has(e.pointerId)) pts.set(e.pointerId, [mx, my]);
    if (pinch && pts.size >= 2) {
      const p = pinchNow(), want = pinch.s * (p.d / pinch.d);
      // pinched past the end of the zoom: a bump, once each time the fingers go past it
      const over = want > zoomMax() * 1.06 ? "in" : want < zoomMin() * 0.94 ? "out" : null;
      if (over && pinch.over !== over) feel.limit(over, e.pointerType === "touch");
      pinch.over = over;
      cam.s = Math.min(zoomMax(), Math.max(0.5, want));
      cam.x = pinch.wx - p.mx / cam.s; cam.y = pinch.wy - p.my / cam.s; draw(); return;
    }
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > (e.pointerType === "touch" ? 8 : 3)) { drag.moved = true; canvas.classList.add("dragging"); }
      drag.trail.push([e.clientX, e.clientY, e.timeStamp]); if (drag.trail.length > 8) drag.trail.shift();
      if (drag.moved) {
        const x = drag.cx - dx / cam.s, y = drag.cy - dy / cam.s;
        cam.x = x; cam.y = y; clampCam();
        feel.rubber((cam.x - x) * cam.s, (cam.y - y) * cam.s); // past the edge: the map gives like a rubber band (feel.js)
        hideTip(); draw();
      }
      return;
    }
    if (e.pointerType === "touch" || !view) return; // no hover on touch: a tap opens the city (nor before the map answers)
    const i = pickHex(W, mx / cam.s + cam.x, my / cam.s + cam.y);
    if (i !== state.hover) { state.hover = i; draw(); legend.setHover(i >= 0 && W.owner[i] >= 0 && view.stops && !view.bivar ? view.value(i) : null); }
    const dh = dongChips.hit(mx, my);
    if (dh) { tip.innerHTML = chipTipHtml(dongs.list[dh.k], state.lens); placeTip(mx, my); return; }
    const b = bannerAt(mx, my), ic = !b && iconAt(mx, my), fl = !b && !ic && flows.mode && flows.flowAt(mx, my);
    const who = !b && !ic && cityView.on && life.personAt(mx / cam.s + cam.x, my / cam.s + cam.y, cam.s); // 도시 뷰: the person under the pointer (life.js)
    if (who) { tip.innerHTML = personTipHtml(who); placeTip(mx, my); return; }
    if (fl) { tip.innerHTML = flows.describe(fl); placeTip(mx, my); return; }
    if (b?.prov) showUnitTip(b.prov, mx, my, "눌러서 시도 보기");
    else if (b && b.city.isMetro) { tip.innerHTML = metroTipHtml(b.city, b.city.prov && state.province !== b.city.prov ? `눌러서 ${b.city.prov.name} 보기` : "눌러서 확대"); placeTip(mx, my); }
    else if (b) showUnitTip(b.city, mx, my, "눌러서 도시 보기"); else if (ic) showIconTip(ic, mx, my); else if (i >= 0 && W.owner[i] >= 0) showCellTip(i, mx, my, e.shiftKey); else if (!seaTip(mx, my)) hideTip();
  });
  // over the open sea: its name and depth band (seabed.js)
  function seaTip(mx, my) {
    if (!SEA) return false;
    const x = mx / cam.s + cam.x, y = my / cam.s + cam.y;
    if (SUR && SUR.polys.some((p) => onRing(p.ring, x, y))) return false; // neighbouring land is not sea
    if (onDmzLand(DMZ, pickHex(W, x, y))) return false; // nor is the land by 휴전선
    const mp = MP?.at(pickHex(W, x, y)), depth = `<div class="t-sub">${SEA.label(SEA.bandAt(x, y))}</div>`;
    tip.innerHTML = mp ? MP.tipHtml(mp) + depth : `<div class="t-head">${seaName(SUR, x, y) || "바다"}</div>${depth}`;
    placeTip(mx, my);
    return true;
  }
  const onRing = (r, x, y) => {
    let c = false;
    for (let a = 0, b = r.length - 1; a < r.length; b = a++) if ((r[a][1] > y) !== (r[b][1] > y) && x < ((r[b][0] - r[a][0]) * (y - r[a][1])) / (r[b][1] - r[a][1]) + r[a][0]) c = !c;
    return c;
  };
  const endPointer = (e) => {
    const [mx, my] = local(e);
    pts.delete(e.pointerId);
    feel.release();
    canvas.classList.remove("dragging");
    if (pinch) { if (pts.size < 2) pinch = null; drag = null; return; } // the finger left over from a pinch neither pans nor taps
    if (drag && !drag.moved && e.type === "pointerup" && view) {
      const dh = dongChips.hit(mx, my);
      if (dh) { hint?.dismiss(); pickDong(dh.k); drag = null; return; } // a 동 chip: that 동
      const b = bannerAt(mx, my);
      const wonder = !b && iconAt(mx, my)?.wonder;
      if (wonder) { hint?.dismiss(); hideTip(); need("wonder3d").then((m) => m.openWonder(wonder)); drag = null; return; } // 세계유산: its 3D reveal (wonder3d.js)
      const lmh = !b && iconAt(mx, my)?.lm;
      if (lmh && LMK?.hasModel(lmh)) { hint?.dismiss(); hideTip(); need("wonder3d").then((m) => m.openWonder(LMK.reveal(lmh))); drag = null; return; } // a modelled landmark: the same 3D reveal
      if (!b && iconAt(mx, my)?.dokdo) { hint?.dismiss(); hideTip(); openDokdo(); drag = null; return; } // 독도: its feature page (dokdo.js)
      const i = pickHex(W, mx / cam.s + cam.x, my / cam.s + cam.y);
      const touch = e.pointerType === "touch";
      const who = touch && !b && cityView.on && life.personAt(mx / cam.s + cam.x, my / cam.s + cam.y, cam.s);
      if (who) { personChip(who, mx, my); drag = null; return; } // 도시 뷰: a tap on a person says who they are
      if (touch) sheetFull = false; // a tap on the map opens the sheet at its lower height
      if (b?.prov) { openProvince(b.prov, false); if (touch) tapChip(b.prov.centre, mx, my); drag = null; return; }
      // 시도 단위: the first click opens the 시도, a second click on it (or shift-click) reaches the city under the pointer
      if (!b && view.kind === "p" && !e.shiftKey && i >= 0 && W.owner[i] >= 0) {
        const p = provByIdx[W.province[i]];
        if (p && state.province !== p) { openProvince(p, false); if (touch) tapChip(i, mx, my); drag = null; return; }
      }
      const mp = !b && !e.shiftKey && i >= 0 && W.owner[i] >= 0 ? metroProvAt(cityOfOwner(W.owner[i])) : null;
      if (mp && state.province !== mp) { hint?.dismiss(); openProvince(mp, false); if (touch) tapChip(i, mx, my); drag = null; return; }
      if (b && b.city.isMetro) { // the 광역시 first; once it is open, zoom to the metro so its 자치구 banners appear
        const m = b.city;
        if (m.prov && state.province !== m.prov && !e.shiftKey) { hint?.dismiss(); openProvince(m.prov, false); if (touch) tapChip(m.centre, mx, my); drag = null; return; }
        cam.s = 7.5 * K;
        cam.x = G.cx[m.centre] - vw / cam.s / 2; cam.y = G.cy[m.centre] - vh / cam.s / 2;
        drag = null; draw(); return;
      }
      const c = b ? b.city : i >= 0 ? cityOfOwner(W.owner[i]) : null;
      if (c) { hint?.dismiss(); openCity(c); egg?.clicked(c); if (touch) tapChip(b ? c.centre : i, mx, my); } else closeCity();
    }
    if (drag?.moved && e.type === "pointerup") fling(drag.trail, e.timeStamp);
    drag = null;
  };
  // 관성: a drag let go while still moving slides on and slows to a stop, as a sheet of paper pushed across a table.
  // Its speed is the last ~100 ms of the drag; it decays by half every ~190 ms. Another hand on the map (a press, the
  // wheel, a key) or anything else that moves the camera (a fly-to) stops it; at the edge of the map it bumps and stops.
  let flingId = 0;
  function stopFling() { flingId++; }
  function fling(trail, tEnd) {
    stopFling();
    if (reducedMotion() || trail.length < 2) return;
    const recent = trail.filter((p) => tEnd - p[2] < 100), a = recent[0], b = trail[trail.length - 1];
    if (!a || b[2] - a[2] < 8 || tEnd - b[2] > 60) return; // (held still before letting go: no slide)
    let vx = (b[0] - a[0]) / (b[2] - a[2]), vy = (b[1] - a[1]) / (b[2] - a[2]); // screen px per ms
    const sp = Math.hypot(vx, vy);
    if (sp < 0.3) return;
    if (sp > 3) { vx *= 3 / sp; vy *= 3 / sp; } // (at most ~800 px of slide)
    const id = flingId;
    let t0 = performance.now(), at = null;
    const step = (now) => {
      if (id !== flingId) return;
      if (at && (Math.abs(cam.x - at[0]) > 1e-9 || Math.abs(cam.y - at[1]) > 1e-9 || cam.s !== at[2])) return; // something else moved the camera
      const dt = Math.min(40, now - t0); t0 = now;
      const k = Math.exp(-dt / 270);
      const x = cam.x - (vx * dt) / cam.s, y = cam.y - (vy * dt) / cam.s;
      cam.x = x; cam.y = y; clampCam();
      const hitX = Math.abs(cam.x - x) > 1e-9, hitY = Math.abs(cam.y - y) > 1e-9;
      if (hitX || hitY) { feel.rubber(hitX ? vx * 18 : 0, hitY ? vy * 18 : 0); requestAnimationFrame(() => feel.release()); if (hitX) vx = 0; if (hitY) vy = 0; }
      vx *= k; vy *= k;
      at = [cam.x, cam.y, cam.s];
      draw();
      if (Math.hypot(vx, vy) > 0.02) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);
  canvas.addEventListener("gesturestart", (e) => e.preventDefault()); // Safari's own page pinch
  canvas.addEventListener("dblclick", (e) => { // 도시 뷰 of the city under the pointer
    if (!view) return;
    const [mx, my] = local(e), b = bannerAt(mx, my), i = pickHex(W, mx / cam.s + cam.x, my / cam.s + cam.y);
    const c = b && !b.prov ? (b.city.isMetro ? null : b.city) : i >= 0 ? cityOfOwner(W.owner[i]) : null;
    if (c) { hint?.dismiss(); openCity(c); cityView.enter(c); egg?.clicked(c); }
  });
  canvas.addEventListener("pointerleave", () => { if (chipTimer) return; state.hover = -1; hideTip(); draw(); legend.setHover(null); }); // (a lifted finger also "leaves": the tap's chip stays its two seconds)
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault(); stopFling();
    const r = canvas.getBoundingClientRect();
    const f = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015));
    // a mouse wheel's notches (whole lines, or 100-ish px a step) glide to the next scale; a trackpad's stream of small
    // deltas, and a pinch on it (ctrlKey), follow the fingers as they come
    // (a free-spinning wheel's big jumps, or a script's, go at once)
    const notch = (e.deltaMode === 1 && Math.abs(e.deltaY) <= 6) || (!e.ctrlKey && Math.abs(e.deltaY) >= 50 && Math.abs(e.deltaY) <= 240 && Number.isInteger(e.deltaY));
    (notch ? zoomSmooth : zoomAt)(e.clientX - r.left, e.clientY - r.top, f);
  }, { passive: false });
  const zoomMax = () => (cityView.on ? CITY_ZOOM : 60); // 도시 뷰 may come in closer than the map (cityview.js)
  const zoomMin = () => Math.max(0.5, minScale(G, vw, vh, SUR?.bounds));
  const feel = makeFeel({ stage: $("#stage"), reducedMotion: () => reducedMotion() }); // 손맛 (feel.js)
  // the first time the map's own closest zoom stops a reader, it says where closer is: 도시 뷰 (once per browser)
  const ZOOM_HINT_KEY = "kan.hint.cityview-zoom";
  $("#stage").addEventListener("zoomlimit", (e) => {
    if (e.detail.dir !== "in" || cityView.on) return;
    try { if (localStorage.getItem(ZOOM_HINT_KEY)) return; localStorage.setItem(ZOOM_HINT_KEY, "1"); } catch { return; }
    toast(e.detail.touch || isPhone() ? "더 가까이 보려면 도시를 누르고 ‘도시 뷰’ 버튼을 눌러 보세요" : "더 가까이 보려면 도시를 두 번 클릭해 도시 뷰로 들어가 보세요");
  });
  // 부드러운 단계 확대: a wheel notch or a + / − key eases to its scale in ~180 ms, the point under the pointer staying put;
  // notches that come before it gets there add to where it is going
  let zAnim = null;
  function zoomSmooth(mx, my, f) {
    if (reducedMotion()) { zoomAt(mx, my, f); return; }
    const from = zAnim ? zAnim.to : cam.s;
    if (f > 1 && from >= zoomMax() * 0.999) { feel.limit("in"); return; }
    if (f < 1 && from <= zoomMin() * 1.001) { feel.limit("out"); return; }
    const to = Math.min(zoomMax(), Math.max(zoomMin(), from * f));
    const a = { s0: cam.s, to, t0: performance.now(), mx, my, wx: mx / cam.s + cam.x, wy: my / cam.s + cam.y, at: null };
    zAnim = a;
    const step = (now) => {
      if (zAnim !== a) return;
      if (a.at && (cam.s !== a.at[0] || cam.x !== a.at[1] || cam.y !== a.at[2])) { zAnim = null; return; } // something else moved the camera
      const t = Math.min(1, (now - a.t0) / 180), e = 1 - (1 - t) ** 3;
      cam.s = a.s0 * (a.to / a.s0) ** e; cam.x = a.wx - a.mx / cam.s; cam.y = a.wy - a.my / cam.s;
      clampCam(); a.at = [cam.s, cam.x, cam.y]; draw();
      if (t < 1) requestAnimationFrame(step); else zAnim = null;
    };
    requestAnimationFrame(step);
  }
  function zoomAt(mx, my, f) {
    // already at the end of the zoom and asked for more: the map says so with a little bump
    if (f > 1 && cam.s >= zoomMax() * 0.999) feel.limit("in");
    else if (f < 1 && cam.s <= zoomMin() * 1.001) feel.limit("out");
    const wx = mx / cam.s + cam.x, wy = my / cam.s + cam.y;
    cam.s = Math.min(zoomMax(), Math.max(0.5, cam.s * f));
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
  const { place: placeTip, hide: hideTip } = makeTip(tip, () => [vw, vh]);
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
  function personChip(who, x, y) { // a tap has no hover: the person's tip as a chip for two seconds
    clearTimeout(chipTimer); tip.classList.add("chip");
    tip.innerHTML = personTipHtml(who); placeTip(x, y);
    chipTimer = setTimeout(hideChip, 2000);
  }
  const cityShort = (c) => shortName(c.name);
  const framed = (() => { try { return window.top !== window; } catch { return true; } })(); // inside someone's iframe (?embed)
  const valRow = (label, V, v) => { const b = bandOf(V, v); return `<div class="row"><span>${label}</span><b>${v == null || Number.isNaN(v) ? "자료 없음" : V.fmt(v)}${b ? ` <span class="t-band">· ${b}</span>` : ""}</b></div>`; };
  const rankLine = (V, r) => { const k = rankIn(V, r); return k ? `${V.unit.name} ${V._rkN}곳 중 ${k}위` : ""; };
  // Tile tip, kept to a name, the lens value of the unit on screen and one secondary line. Shift adds the tile's detail.
  function showCellTip(i, x, y, full, right, bottom) {
    const V = view, L = V.base;
    const c = cityOfOwner(W.owner[i]), p = provByIdx[W.province[i]];
    const tname = { grassland: "초원(저지대)", plains: "평원", hills: "구릉", mountain: "산악" }[W.terrains[W.terrain[i]]];
    const feat = W.feature[i] === 1 ? " · 숲" : W.feature[i] === 2 ? " · 고산" : "";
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
    { const mp = metroProvAt(c); if (mp && state.province !== mp) sub.push(`눌러서 ${mp.name} 보기`); }
    if (cityView.on && c === cityView.city && cityTiles.levelOf(cam.s) && W.terrain[i] !== 5) { const d = cityTiles.describe(i, c, cam.s); if (d) sub.push(d); } // 도시 뷰: what the tile's lots hold
    if (cam.s / K > ZOOM.hexOut && W.has("dong")) { const d = dongAt(i); if (d) sub.unshift(d.name); else if (!dongs.list) loadDongs(); } // close in: which 동 this tile is in
    // Shift: the tile's detail. Its arrays are fetched the first time it is asked for; the tip says so meanwhile and
    // fills in when they arrive (if the pointer is still on that tile).
    const missing = full ? TIP_KEYS.filter((k) => W.has(k) && !W.ready(k)) : [];
    if (missing.length) data.ensure(missing).then(() => { if (state.hover === i && !tip.hidden) showCellTip(i, x, y, full, right, bottom); }, () => {});
    const more = full ? cellDetailHtml(i, { W, LY, ICON, kind: `${tname}${feat}${builtUp(i) ? " · 시가지" : ""}`, loading: missing.length > 0 }) : "";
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
  const personTipHtml = (w) => `<div class="t-head">${w.name}</div>${w.line ? `<div class="t-sub">${w.line}</div>` : ""}`;
  function showIconTip(h, x, y) {
    tip.innerHTML = h.dokdo ? `<div class="t-head">독도 <small>獨島</small></div><div class="t-sub">대한민국 고유 영토 · 경북 울릉군 울릉읍 독도리</div><div class="t-sub">눌러서 독도 이야기 보기 ♪</div>` : h.lm ? LMK.tip(h.lm) : iconTipHtml(h, LG);
    placeTip(x, y);
  }
  // ---- city panel ----
  const panel = $("#city-panel");
  const compare = initCompare({ cities, YIELDS, provName: (c) => provById[c.province].name, dialog: $("#compare-dialog"), tray: $("#compare-tray"),
    flyTo: (c) => flyTo(c), onChange: () => { if (compare.size) hint?.dismiss(); hash?.push(); } });
  const quiz = initQuiz({ cities, provName: (c) => provById[c.province].short, flyTo: (c) => flyTo(c), site: SITE, button: $("#btn-quiz") });
  if (location.hash === "#quiz") quiz.open(); // the link a shared score carries
  { const m = /^#real3d=(\w+)$/.exec(location.hash); if (m && Object.values(REAL3D).includes(m[1])) need("real3d").then((r) => r.openReal3d(m[1])).catch((e) => console.error(e)); }
  // 스튜디오 (studio.js): the owner's card-news and short-video maker. Linked from nowhere and fetched only for
  // #studio=<key> (or #studio on a browser that was unlocked once), so visitors never load it.
  if (/^#studio(=|$)/.test(location.hash)) { const h = location.hash; import("./studio.js").then((m) => m.openStudio(h)).catch((e) => console.error(e)); }
  const isPhone = () => window.matchMedia("(max-width: 760px)").matches;
  const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const panelW = () => (vw > 1100 ? 392 : vw > 760 ? 360 : 0); // width the side panel takes from the map (css --panel-w)
  const dockRight = () => { const d = $("#lens-dock"), r = d && !d.hidden ? d.getBoundingClientRect() : null; return r?.width ? r.right - canvas.getBoundingClientRect().left : 0; };
  // the stretch of a bridge's line that is over its river or the sea (as a fraction of the line, a little past both banks), so in
  // 도시 뷰 its deck spans the water and does not run over the blocks on the banks
  const spans = new Map();
  function bridgeSpan(lm) {
    if (spans.has(lm.id)) return spans.get(lm.id);
    const [ax, ay, bx, by] = lm.line, segs = [];
    const m = 2, x0 = Math.min(ax, bx) - m, x1 = Math.max(ax, bx) + m, y0 = Math.min(ay, by) - m, y1 = Math.max(ay, by) + m;
    for (const rv of LY.rivers) for (const ln of rv.lines) for (let j = 1; j < ln.length; j++) {
      const p = ln[j - 1], q = ln[j];
      if (Math.max(p[0], q[0]) < x0 || Math.min(p[0], q[0]) > x1 || Math.max(p[1], q[1]) < y0 || Math.min(p[1], q[1]) > y1) continue;
      segs.push([p[0], p[1], q[0], q[1], rv.major ? 0.29 : 0.14]);
    }
    const sea = (x, y) => { const i = pickHex(W, x, y); return i < 0 || W.owner[i] < 0; };
    const wet = (x, y) => sea(x, y) || segs.some(([px, py, qx, qy, h]) => {
      const dx = qx - px, dy = qy - py, t = Math.max(0, Math.min(1, ((x - px) * dx + (y - py) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - px - t * dx, y - py - t * dy) < h;
    });
    let best = null, run = null;
    for (let t = -0.6; t <= 1.6001; t += 0.02) {
      if (wet(ax + (bx - ax) * t, ay + (by - ay) * t)) { if (!run) run = [t, t]; run[1] = t; }
      else if (run) { if (!best || Math.abs((run[0] + run[1]) / 2 - 0.5) < Math.abs((best[0] + best[1]) / 2 - 0.5)) best = run; run = null; }
    }
    if (run && (!best || Math.abs((run[0] + run[1]) / 2 - 0.5) < Math.abs((best[0] + best[1]) / 2 - 0.5))) best = run;
    const L = Math.hypot(bx - ax, by - ay) || 1, pad = 0.12 / L; // a short ramp onto each bank
    const out = best ? [best[0] - pad, best[1] + pad] : [-0.12, 1.12];
    if (LY.rivers.length) spans.set(lm.id, out);
    return out;
  }
  const lifeCanvas = document.createElement("canvas");
  lifeCanvas.id = "life-layer"; lifeCanvas.setAttribute("aria-hidden", "true"); canvas.after(lifeCanvas);
  const life = makeLife({ canvas: lifeCanvas, cam, G, W, layers: () => LY, builtUp, metrics: () => ({ vw, vh, dpr }), reducedMotion, getCity: () => cityView.city,
    getHarbor: () => (BSN && cityView.city ? BSN.harbor(cityView.city.id) : []),
    getBridges: () => (LMK && cityView.city ? LMK.ofCity(cityView.city.id).filter((lm) => lm.cat === "bridge" && lm.line).map((lm) => (lm.path ? { runs: deckRuns(lm) } : { line: lm.line, span: bridgeSpan(lm) })) : []), getBoxes: () => placer.boxes });
  const cityView = makeCityView({ cam, G, canvas, panel, metrics: () => ({ vw, vh, dpr, panelW: panelW(), left: vw > 760 ? dockRight() : 0 }), reducedMotion, draw, onChange: () => hash?.push() }); // 도시 뷰 (cityview.js)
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
    h.tabIndex = -1; if (!(framed && !navigator.userActivation?.hasBeenActive)) h.focus({ preventScroll: true }); // (an iframe may not take the focus before a click there)
  }
  function openCity(c) {
    const changed = state.selected !== c;
    if (changed) { state.dong = null; wantDong = null; }
    state.selected = c; state.province = null;
    document.body.classList.add("panel-open");
    const p = provById[c.province];
    const pc = PROV_COLORS[c.province];
    panel.style.setProperty("--prov", pc); panel.style.setProperty("--prov-ink", inkOn(pc));
    panel.innerHTML = cityPanelHtml(c, { p, cities, nation, lenses, VT, vt, ICON, YIELDS, POWER, TL, T, FL, LG });
    panel.querySelector(".cp-actions").append(compare.buttonFor(c));
    panel.querySelector("#sec-dong").insertAdjacentHTML("beforebegin", similarSection(c, cities, { provShort: (o) => provById[o.province].short, canCompare: true }));
    const sim = panel.querySelector("#sec-similar");
    if (sim) sim.onclick = (e) => {
      const go = e.target.closest("[data-go]"), cmp = e.target.closest("[data-cmp]");
      if (go) flyTo(cities.find((o) => o.id === go.dataset.go));
      else if (cmp) { compare.set(cmp.dataset.cmp.split(",")); compare.open(); }
    };
    addLandmarks(c);
    addBusan(c);
    addReal3d(c);
    const NAV = [["sec-busan", "해양수도"], ["sec-yield", "산출"], ["sec-people", "사람"], ["sec-work", "일과 집"], ["sec-similar", "닮은 도시"], ["sec-landmarks", "명소"], ["sec-dong", "동네"], ["sec-trade", "오가는 길"], ["sec-trend", "추이"], ["sec-citizens", "시민"], ["sec-lq", "특화 산업"], ["sec-jobs", "일자리"], ["sec-infra", "시설"], ["sec-age", "연령"]];
    panel.querySelector(".cp-nav").innerHTML = NAV.filter(([id]) => panel.querySelector("#" + id)).map(([id, t]) => `<button type="button" data-to="${id}">${t}</button>`).join("");
    panel.querySelector(".cp-nav").onclick = (e) => { const b = e.target.closest("[data-to]"); if (b) panel.querySelector("#" + b.dataset.to)?.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" }); };
    wireSheet();
    panel.hidden = false;
    panel.querySelector(".cp-close").onclick = closeCity;
    panel.querySelector(".prov-link").onclick = () => openProvince(p, true);
    panel.querySelectorAll("[data-card]").forEach((b) => (b.onclick = () => cityCard(c, b.dataset.card).catch((err) => console.error(err))));
    panel.querySelector("[data-copy]").onclick = copyLink;
    cityView.decorate(c); cityView.follow(c);
    panel.scrollTop = 0;
    if (changed) focusPanel();
    draw(); legend.refreshSelection(); hint?.render();
    if (changed) hash?.push();
    loadDongs().then(() => { if (state.selected === c) { dongSection(c); draw(); } }); // (draw: the 동 chips)
  }
  // ---- 동네: the 행정동 of a city (data/dongs.json, fetched on first use) ----
  const dongs = makeDongs({ W, landIdx, cityIds, fetchTable: () => loadOpt("dongs"), fetchTiles: () => data.ensure(["dong"]) });
  const loadDongs = dongs.load, dongAt = dongs.at;
  const dongChips = makeDongChips({ G, dongs });
  const EXT = () => lenses.find((l) => l.id === "extinction") || {};
  let dongSort = ["pop", -1];
  function dongSection(c) {
    const sec = panel.querySelector("#sec-dong"), ids = dongs.of?.[c.id];
    if (!sec || !ids?.length) return;
    sec.innerHTML = dongTableHtml(ids, dongs.list, { sort: dongSort, current: state.dong?.k, tiles: dongs.tiles, band: (v) => bandOf(EXT(), v) });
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
    const d = dongs.list?.[k], cells = dongs.cells?.[k], c = d && cityByIdx[d.city];
    if (!c) return;
    if (!cells.length) { // smaller than one tile: no tile is its own, so show the city it belongs to
      if (fly) flyTo(c);
      if (dongs.tiles) toast(`${josa(d.name, "은", "는")} 한 칸(약 ${W.hex_km2.toFixed(1)} km²)보다 작아서 따로 칠하지 않아요. ${cityShort(c)} 전체를 보여 드릴게요`);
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
    if (state.dong && dongs.list[state.dong.k].code === code) { wantDong = null; return; }
    loadDongs().then(() => {
      if (wantDong !== code) return;
      wantDong = null;
      const k = state.selected === c && dongs.list ? (dongs.of[c.id] || []).find((j) => dongs.list[j].code === code) : null;
      if (k != null) flyToDong(k, { fly, record: false });
    });
  }
  // 시도 패널 shares the side panel with the city panel; `frame` also moves the camera to show the whole province
  function openProvince(p, frame) {
    const changed = state.province !== p || !!state.selected;
    cityView.exit({ restore: !frame, quiet: true });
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
    panel.innerHTML = M ? M.provincePanelHtml(p, { cities, provinces, nation, YIELDS, ICON, ecosVintage: sources.find((x) => x.id === "ecos")?.vintage, band: (v) => bandOf(EXT(), v), VT })
      : `<button type="button" class="sheet-grip" aria-label="패널 펼치기 · 접기"></button><header class="cp-banner"><div class="cp-head"><div class="cp-id"><h2>${p.name}</h2></div>
        <button type="button" class="cp-close icon-btn" aria-label="닫기">${lucide("x", "currentColor", 18)}</button></div></header><p class="dlg-loading" role="status">불러오는 중…</p>`;
    if (M) LG.decorateProvince(panel, p);
    if (M && BSN && p.id === BSN.prov) { panel.querySelector(".cp-section")?.insertAdjacentHTML("afterend", BSN.provinceSection()); wireBusan(); }
    panel.hidden = false; panel.scrollTop = 0;
    wireSheet();
    panel.querySelector(".cp-close").onclick = closeCity;
    panel.querySelectorAll("[data-city]").forEach((b) => (b.onclick = () => flyTo(cityByIdx[b.dataset.city])));
    if (!M) need("province").then(() => { if (state.province === p) { const f = panel.contains(document.activeElement); fillProvince(p); if (f) focusPanel(); } });
  }
  function closeCity() {
    const had = state.selected || state.province;
    cityView.exit({ quiet: true });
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
  // the city's landmarks (landmarks.js) go above 동네; they may arrive after the panel opened
  function addLandmarks(c) {
    if (!LMK) return;
    panel.querySelector("#sec-landmarks")?.remove(); // re-drawn when the photos (media.js) arrive
    panel.querySelector("#sec-dong")?.insertAdjacentHTML("beforebegin", LMK.citySection(c.id));
    const lms = panel.querySelector("#sec-landmarks");
    if (!lms) return;
    lms.onclick = (e) => {
      const m3 = e.target.closest("[data-lm3d]"), x3 = m3 && LMK.byId(m3.dataset.lm3d);
      if (x3) { need("wonder3d").then((m) => m.openWonder(LMK.reveal(x3))); return; } // its 3D reveal (wonder3d.js)
      const b = e.target.closest("[data-lm]"), lm = b && LMK.byId(b.dataset.lm); if (lm) flyToPoint(lm.x, lm.y);
    };
    const nav = panel.querySelector(".cp-nav");
    if (nav && !nav.querySelector('[data-to="sec-landmarks"]')) nav.querySelector('[data-to="sec-similar"]')?.insertAdjacentHTML("afterend", `<button type="button" data-to="sec-landmarks">명소</button>`);
  }
  // 해양수도 부산: a strip at the top of each 부산 자치구 panel (busan.js); its landmark names fly to them, its last button
  // opens the 부산 시도 panel with the whole story
  function addBusan(c) {
    if (!BSN || !BSN.isBusan(c) || panel.querySelector("#sec-busan")) return;
    panel.querySelector("#sec-top")?.insertAdjacentHTML("afterend", BSN.citySection(c));
    wireBusan();
    const nav = panel.querySelector(".cp-nav");
    if (nav?.children.length && !nav.querySelector('[data-to="sec-busan"]')) nav.insertAdjacentHTML("afterbegin", `<button type="button" data-to="sec-busan">해양수도</button>`);
  }
  // 실사 3D (real3d.js): a 시군구 with a spot gets a button that opens its real buildings (브이월드 3D Tiles)
  function addReal3d(c) {
    const spot = REAL3D[c.id], acts = panel.querySelector(".cp-actions");
    if (!spot || !acts || acts.querySelector("[data-real3d]")) return;
    const b = document.createElement("button");
    b.type = "button"; b.className = "ghost r3-btn"; b.dataset.real3d = spot; b.title = "브이월드 실사 3D 건물로 보기";
    b.innerHTML = `${lucide("rotate-3d")}실사 3D`;
    b.onclick = () => need("real3d").then((m) => m.openReal3d(spot)).catch((e) => console.error(e));
    acts.prepend(b);
  }
  function wireBusan() {
    const sec = panel.querySelector("#sec-busan");
    if (!sec) return;
    sec.addEventListener("click", (e) => {
      const lm = e.target.closest("[data-lm]"), more = e.target.closest("[data-prov]");
      if (lm) { const x = LMK?.byId(lm.dataset.lm); if (x) flyToPoint(x.x, x.y); }
      else if (more && provById[more.dataset.prov]) openProvince(provById[more.dataset.prov], true);
    });
  }
  // a landmark from the city panel: centre it, close enough that its picture and name show, with the panel left open
  function flyToPoint(x, y) {
    if (!state.showLandmarks) { state.showLandmarks = true; const t = $("#tg-landmarks"); if (t) t.checked = true; }
    cam.s = Math.max(cam.s, 30 * K);
    const off = panelW() / 2;
    cam.x = x - (vw / 2 - off) / cam.s; cam.y = y - (vw > 760 ? vh / 2 : vh * 0.24) / cam.s;
    draw(); hash?.push();
  }

  // ---- 반짝임: the legend points at places on the map (a dot of its strip, a kept range) by flashing their outline ----
  let flash = null;
  function paintFlash(edges) {
    if (!edges?.length) { flash = null; return; }
    const path = new Path2D();
    for (let j = 0; j < edges.length; j += 4) { path.moveTo(edges[j], edges[j + 1]); path.lineTo(edges[j + 2], edges[j + 3]); }
    flash = { path, t0: performance.now(), dur: 1800 };
    draw();
  }
  const unitEdges = (r) => (r.isProv ? provOutline(r) : G.outline(r.cells));
  // every place whose value is in [lo, hi): each unit's own outline when the map shows 시도 or 시군구, else the edge of the
  // kept tiles
  function flashRange([lo, hi]) {
    const V = view, inR = (v) => v != null && !Number.isNaN(v) && v >= lo && v < hi;
    if (V.agg) { const out = []; for (const r of V.unit.recs) if (r && inR(V.uval(r))) for (const x of unitEdges(r)) out.push(x); paintFlash(out); return; }
    const keep = new Uint8Array(G.n), cells = [];
    for (const i of landIdx) if (inR(V.value(i))) { keep[i] = 1; cells.push(i); }
    paintFlash(G.outline(cells, (j) => keep[j] === 1));
  }
  // a dot on the legend's strip: move the map to the place (eased), open its panel and flash its outline
  function focusUnit(r) {
    hint?.dismiss();
    const from = { x: cam.x, y: cam.y, s: cam.s };
    if (r.isProv) openProvince(r, true); else flyTo(r);
    const to = { x: cam.x, y: cam.y, s: cam.s };
    paintFlash(unitEdges(r));
    if (reducedMotion() || (Math.abs(to.s - from.s) < 1e-6 && Math.hypot(to.x - from.x, to.y - from.y) * to.s < 2)) return;
    // glide: the centre moves and the scale changes on a log scale, so the place stays in view throughout
    const c0 = [from.x + vw / 2 / from.s, from.y + vh / 2 / from.s], c1 = [to.x + vw / 2 / to.s, to.y + vh / 2 / to.s];
    const id = ++panAnim, t0 = performance.now();
    Object.assign(cam, from);
    const step = (now) => {
      if (panAnim !== id) return;
      const t = Math.min(1, (now - t0) / 520), k = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      cam.s = Math.exp(Math.log(from.s) + (Math.log(to.s) - Math.log(from.s)) * k);
      cam.x = c0[0] + (c1[0] - c0[0]) * k - vw / 2 / cam.s; cam.y = c0[1] + (c1[1] - c0[1]) * k - vh / 2 / cam.s;
      if (t >= 1) Object.assign(cam, to);
      draw();
      if (t < 1) requestAnimationFrame(step); else hash?.push();
    };
    requestAnimationFrame(step);
  }

  // ---- lens dock + legend ----
  let flows = { MODES: {}, mode: null, setMode() {}, flowAt: () => null, describe: () => "" }; // (flows.js, with the routes, in upgrade())
  const dock = initDock($("#lens-dock"), { isPhone, lenses: () => lenses, flows: () => flows, state,
    onLens: (id) => { hint?.dismiss(); setLens(id); }, onFlow: (m) => setFlow(flows.mode === m ? null : m), onRoads: (on) => { state.showRoads = on; draw(); }, onLandmarks: (on) => { state.showLandmarks = on; draw(); },
    onOpen: () => updateScrim() });
  // ---- 학년별 지도 (grade.js) and the 지도 도우미 (chat.js) ----
  const gradeUI = initGrade({ button: $("#btn-grade"), dock, lenses: () => lenses,
    onLens: (id) => { hint?.dismiss(); setLens(id); }, onFlow: (m) => setFlow(m), onAsk: (q) => chat.ask(q),
    onChange: (p, S) => { if (booted && S && !S.allow.has(state.lens)) setLens("terrain"); } });
  function chatContext() {
    const L = curLens(), c = state.selected, out = [];
    if (L) out.push(`주제: ${L.name}${L.note ? ` (${String(L.note).replace(/<[^>]+>/g, "").slice(0, 220)})` : ""}`);
    if (c) {
      out.push(`고른 곳: ${provById[c.province]?.name || ""} ${c.name}, 인구 ${fmt(c.population)}명`);
      const v = L?.value && L.fmt ? L.value(c.centre) : null;
      if (v != null && Number.isFinite(v)) out.push(`이 곳의 ${L.name}: ${L.fmt(v)}`);
    }
    const G = gradeUI.profile.grade;
    for (const u of L ? gradeUI.unitsFor(L.id) : []) out.push(`${gradeName(G)} 단원 '${u.title}': ${u.summary}${(u.standards || []).map((k) => ` ${k} ${gradeUI.data?.standards?.[k]?.text || ""}`).join("")}`);
    return out.join("\n");
  }
  const chat = initChat({ button: $("#btn-chat"), site: SITE, getContext: chatContext, getGrade: () => gradeUI.profile.grade,
    suggestions: () => { const L = curLens(), u = L ? gradeUI.unitsFor(L.id) : []; const S = gradeUI.data?.grades?.[gradeUI.profile.grade]; return [...u, ...(S?.units || [])].flatMap((x) => x.ask || []).filter((q, i, a) => a.indexOf(q) === i); } });
  gradeUI.refresh();
  function setFlow(m) { // one trade-route mode at a time, or none
    m = m && flows.MODES[m] ? m : null;
    dock.pressFlow(m);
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
    if (!canUnit(L)) return L.cats ? { fixed: "칸 단위로만 보는 주제다 (묶을 값이 없다)." } : null;
    const hexy = nativeKind(L) === "h", auto = state.unitPref === "auto", name = { p: "시도", c: "시군구", h: "칸" }[V.kind];
    const hint = !auto ? "고정해 둠" : V.kind === "p" ? "확대하면 시군구" : V.kind === "c" ? (hexy ? "더 확대하면 칸, 축소하면 시도" : "축소하면 시도") : `축소하면 시군구${dongs.tiles ? " · 행정동 이름은 마우스를 올리면" : ""}`;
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
    focus: (r) => focusUnit(r),
    flash: (range) => flashRange(range),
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
  // from the legend's ranking and the 도시 목록 table.
  let saidMap = "", sayTimer = 0;
  function describeMap() {
    const V = view;
    if (!V) return;
    const L = V.base, unit = V.agg ? V.unit.name : L.value ? "칸" : "";
    const year = L.series && TL ? `${TL.years[TL.clampYi(L)]}년${TL.t.change ? ` (${TL.years[TL.t.baseYi]}년 대비 변화)` : ""}` : "";
    const now = [`주제 ${L.name}`, unit && `${unit} 단위`, year, flows.mode && `오가는 길 ${flows.MODES[flows.mode].name}`].filter(Boolean).join(", ");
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
  let yieldBar = null; // the top bar's nation totals (yieldbar.js), set up with the top bar below
  function setLens(id) {
    const L0 = lenses.find((l) => l.id === id), miss = L0 ? needsOf(L0).filter((k) => W.has(k) && !W.ready(k)) : [];
    if (miss.length) {
      pendingLens = id;
      dock.press(id, true);
      legend.render();
      data.ensure(miss).then(() => { if (pendingLens === id) setLens(id); }, () => {
        if (pendingLens !== id) return;
        pendingLens = null; dock.press(state.lens); legend.render(); toast("주제 자료를 불러오지 못했어요. 다시 눌러 주세요");
      });
      return;
    }
    pendingLens = null;
    const changed = id !== state.lens;
    state.lens = id;
    dock.press(id); dock.reveal(id); yieldBar?.sync(id);
    t3.show(id);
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
    if (state.selected && (state.dong || wantDong)) st.d = state.dong ? dongs.list[state.dong.k].code : wantDong; // (wantDong: named by the link, dongs.json still on its way)
    if (state.selected && cityView.on) st.view = "city";
    if (state.province) st.p = state.province.id;
    if (L.series) { const y = TL.years[TL.clampYi(L)]; if (y !== L.years.at(-1)) st.y = y; if (TL.t.change) st.m = true; }
    if (flows.mode) st.f = flows.mode;
    if (state.unitPref !== "auto") st.u = state.unitPref;
    if (compare.size) st.k = compare.ids().join(",");
    if (!t3.enabled) st.t3 = 0;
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
    t3.set(st.t3 !== 0);
    const u = ["p", "c", "h"].includes(st.u) ? st.u : "auto";
    if (u !== state.unitPref) { state.unitPref = u; redo = true; }
    if (f !== flows.mode) setFlow(f); // redraws the legend through setLens
    if (redo) setLens(id);
    const c = st.c ? cityByIdx[st.c] : null;
    const pv = !c && st.p ? provById[st.p] : null;
    if (c) { if (c !== state.selected) openCity(c); restoreDong(c, st.d || null, !st.v); }
    else if (pv) { if (pv !== state.province) openProvince(pv, false); }
    else if (state.selected || state.province) closeCity();
    if (compare.set(st.k ? st.k.split(",") : []) && compare.size >= 2) compare.open(); // a link with k= opens the comparison
    setScene(sc);
    if (fitted) {
      if (sc) { if (sc.frame) frameCities(sc.frame); else if (vw <= 760) Object.assign(cam, fitCam(phoneCover())); else fit(); state.sceneCam = { ...cam }; } // phones: the whole country above the caption and the legend
      if (st.v) { cam.s = Math.min(c && st.view === "city" ? CITY_ZOOM : 60, Math.max(0.5, st.v[2])); cam.x = st.v[0] - vw / cam.s / 2; cam.y = st.v[1] - vh / cam.s / 2; } else if (!sc) fit();
      cityView.sync(c && st.view === "city" ? c : null, { move: st.v ? "keep" : "jump" }); // view=city: 도시 뷰, framed unless the link has a camera
      autoLevel(true); // a restored view picks its unit afresh, so the same link shows the same unit
      draw();
    }
  }

  // ---- 장면: curated views (scenes.js) ----
  const scenes = [];
  const rebuildScenes = () => { if (mods.scenes) scenes.splice(0, scenes.length, ...mods.scenes.makeScenes({ cities, provinces, lenses, flowModes: flows.MODES, FL, T })); }; // (scenes.js arrives with stage 4)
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
    const m = whole ? 0 : 1, x0 = (whole ? xs[0] : quantile(xs, 0.01)) - m, x1 = (whole ? xs.at(-1) : quantile(xs, 0.99)) + m, y0 = (whole ? ys[0] : quantile(ys, 0.01)) - m, y1 = (whole ? ys.at(-1) : quantile(ys, 0.99)) + m;
    const phone = vw <= 760, open = !panel.hidden;
    const left = phone ? 0 : (vw > 1100 ? 216 : 188) + 24, right = open ? panelW() : 0, top = phone ? 8 : 0, bottom = phone ? (open ? vh * 0.52 : phoneCover()) : 96;
    const w = Math.max(80, vw - left - right), h = Math.max(80, vh - top - bottom);
    cam.s = Math.min(maxS, Math.max(0.5, Math.min(w / ((x1 - x0 || 1) * pad), h / ((y1 - y0 || 1) * pad))));
    cam.x = (x0 + x1) / 2 - (left + w / 2) / cam.s; cam.y = (y0 + y1) / 2 - (top + h / 2) / cam.s;
  }
  function openScene(id) {
    if (!scenes.some((x) => x.id === id)) return false;
    intro.dismiss(); tour?.stop();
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
      // (on a phone the cards stay folded behind one row until asked for: the first screen is the map, not cards)
      strip.innerHTML = `<div class="ss-head"><h3>장면</h3><p>한 번 눌러 보는 지도 ${scenes.length}장. 위쪽 ‘장면’에서 언제든 다시 연다.</p><button type="button" class="ss-more" data-ss="more" aria-expanded="false">${scenes.length}장 보기</button><button type="button" class="icon-btn" data-ss="close" aria-label="장면 소개 닫기">${x}</button></div>
        <div class="ss-cards">${scenes.map((s) => `<button type="button" class="ss-card" data-scene="${s.id}"><b>${s.title}</b><small>${s.caption}</small></button>`).join("")}</div>`;
    } else { strip.hidden = true; strip.innerHTML = ""; return; }
    strip.hidden = false;
  }
  strip.addEventListener("click", (e) => {
    const card = e.target.closest("[data-scene]"), b = e.target.closest("[data-ss]");
    if (card) openScene(card.dataset.scene);
    else if (b?.dataset.ss === "more") { const on = strip.classList.toggle("expanded"); b.setAttribute("aria-expanded", String(on)); b.textContent = on ? "접기" : `${scenes.length}장 보기`; }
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
      if (!hintOn || state.scene || tour?.on || !hintAfterStages) { hintEl.hidden = true; return; } // (the loading line holds its place until it has gone)
      const where = isPhone() ? "아래" : "왼쪽", r = state.selected || state.province;
      hintEl.innerHTML = `<p>${r ? `<b>${r.isProv ? r.short : cityShort(r)}</b>의 통계를 열었다. ${where} 주제를 누르면 지도가 인구·집값·출산율로 바뀐다.`
        : isPhone() ? "도시를 누르면 순위·통계, 아래 주제를 누르면 다른 지도" // (phones: one line, the map needs the room)
        : `공공데이터를 1 km 육각 칸 ${Math.round(landIdx.length / 1e4)}만 개에 담은 지도. 도시를 누르면 순위와 통계가, ${where} 주제를 누르면 다른 지도가 나온다.`}</p><button type="button" class="icon-btn" aria-label="안내 닫기">${lucide("x", "currentColor", 16)}</button>`;
      hintEl.hidden = false;
    },
    dismiss() { if (!hintOn) return; hintOn = false; try { localStorage.setItem(HINT_KEY, "1"); } catch { /* ignore */ } hintEl.hidden = true; draw(); },
  };
  hintEl.addEventListener("click", (e) => { if (e.target.closest("button")) hint.dismiss(); });
  hash = initHashState({ read: readState, apply: applyState });


  // ---- top bar ----
  yieldBar = initYieldBar({ el: $("#nation-yields"), nation, YIELDS, ICON, lenses, setLens });
  yieldBar.sync(state.lens);

  // ---- search ----
  const input = $("#search");
  initSearchBox({ input, list: $("#search-results"), cities, provinces, provById, cityByIdx, loadDongs, dongs: () => ({ DONGS: dongs.list, dongsOf: dongs.of }),
    extras: () => { const h = loadHome(); return [...(h ? [{ home: h, icon: lucide("map-pin-house", UI.nacre, 14) }] : []), { locate: true, icon: lucide("locate-fixed", UI.nacre, 14) }]; },
    go: (t) => { hint?.dismiss(); if (t.home) goHome(t.home); else if (t.locate) locateMe(); else if (t.province) openProvince(t.province, true); else if (t.dong != null) flyToDong(t.dong); else flyTo(t.city); } });

  // ---- 내 위치로 / 우리 동네 (locate.js): the tile under the browser's position, its 동 if the tiles know it ----
  const locBtn = $("#btn-locate");
  locBtn.innerHTML = lucide("locate-fixed", "currentColor", 17);
  async function goHome(h) {
    const c = cityByIdx[h.city];
    if (!c) { forgetHome(); toast("기억해 둔 동네를 이번 지도에서 찾지 못했어요. 다시 찾아 주세요"); return; }
    if (h.dong) { await loadDongs(); const k = dongs.list?.findIndex((d) => d.code === h.dong); if (k >= 0 && dongs.tiles) { flyToDong(k); return; } }
    flyTo(c);
  }
  async function locateMe() {
    if (locBtn.getAttribute("aria-busy") === "true") return;
    hint?.dismiss(); locBtn.setAttribute("aria-busy", "true");
    const r = await locate(W, G);
    locBtn.removeAttribute("aria-busy");
    if (r.error) { toast(r.error); return; }
    const c = cityOfOwner(W.owner[r.cell]);
    if (!c) { toast("지도 안(대한민국 땅)이 아니라서 찾지 못했어요."); return; }
    await loadDongs();
    const d = dongs.at(r.cell), home = { city: c.id, dong: d?.code || null, name: d ? `${d.name}, ${cityShort(c)}` : c.name };
    saveHome(home);
    if (d) flyToDong(dongs.list.indexOf(d)); else flyTo(c);
    toast(`${home.name}. 우리 동네로 기억해 둘게요 (이 기기에만)`);
  }
  locBtn.addEventListener("click", locateMe);

  // ---- shortcuts and help ----
  const stepLens = (d) => { const k = lenses.findIndex((l) => l.id === (pendingLens || state.lens)); setLens(lenses[(k + d + lenses.length) % lenses.length].id); dock.el.querySelector('.lens-btn[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" }); };
  const onTime = () => !!(timebar && curLens().series);
  let helpOn = false;
  function buildHelp() { // once, after the deferred data: the rows name the trade routes and the time lenses
  if (helpOn) return; helpOn = true;
  const flowKeys = Object.keys(flows.MODES);
  $("#btn-help").onclick = null;
  mods.help.initHelp({ button: $("#btn-help"), foot: [SITE.disclaimer, SITE.not_affiliated].filter(Boolean).join(" "), groups: [
    { title: "찾기와 보기", rows: [
      { keys: ["/"], show: ["/"], label: "우리 동네 찾기", run: () => input.focus() },
      { keys: ["Escape"], show: ["Esc"], label: "틀어 두기 그만 보기, 도시 뷰에서 나가기, 도시 패널이나 대화상자 닫기", run: () => tour?.stop() || cityView.exit() || closeCity() },
      { keys: ["0"], show: ["0"], label: "지도를 처음 크기로 (전체 보기)", run: () => { fit(); draw(); } },
      { keys: ["+", "=", "-", "_"], show: ["+", "−"], label: "확대 · 축소", run: (e) => zoomSmooth(vw / 2, vh / 2, e.key === "+" || e.key === "=" ? 1.3 : 1 / 1.3) },
      { show: ["←", "→", "↑", "↓"], label: "지도에 초점이 있을 때 지도 옮기기" },
      { keys: ["r", "R", "ㄱ"], show: ["R"], label: "고속도로·철도 켜고 끄기", run: () => { const t = $("#tg-roads"); t.checked = !t.checked; t.onchange({ target: t }); } },
      { keys: ["u", "U", "ㅕ"], show: ["U"], label: "비교 단위 바꾸기 (자동 → 시도 → 시군구 → 칸)", run: () => { const o = unitInfo()?.options; if (!o) return false; setUnit(o[(o.findIndex((x) => x[0] === state.unitPref) + 1) % o.length][0]); } },
      { show: ["Shift"], label: "누른 채 칸을 가리키면 지형·고도·인구까지, 시도 단위에서 누르면 바로 도시" },
      { show: ["?"], label: "이 도움말" },
    ] },
    { title: "주제", rows: [
      { keys: ["[", "]"], show: ["[", "]"], label: "이전 · 다음 주제", run: (e) => stepLens(e.key === "[" ? -1 : 1) },
      { keys: ["l", "L", "ㅣ"], show: ["L"], label: "다음 주제로 넘기기 (끝에서 처음으로)", run: () => stepLens(1) },
      ...(flowKeys.length ? [{ keys: flowKeys.map((_, k) => String(k + 1)).slice(0, 9), show: ["1", String(Math.min(9, flowKeys.length))], sep: "–",
        label: `오가는 길 켜고 끄기 (${flowKeys.map((k, i) => `${i + 1} ${flows.MODES[k].name}`).join(", ")})`, run: (e) => { const m = flowKeys[+e.key - 1]; setFlow(flows.mode === m ? null : m); } }] : []),
    ] },
    ...(TL ? [{ title: "시간 여행 주제에서", rows: [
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
  shareMenu.innerHTML = `<button type="button" role="menuitem" data-link>${lucide("link", "currentColor", 16)}링크 복사 · 보내기</button><button type="button" role="menuitem" data-x>${lucide("share-2", "currentColor", 16)}X에 올리기</button><hr><div class="menu-title">지도를 PNG로 저장</div><button type="button" role="menuitem" data-format="">${lucide("image", "currentColor", 16)}지금 화면 그대로</button>` +
    Object.entries(SHARE_FORMATS).map(([k, f]) => `<button type="button" role="menuitem" data-format="${k}">${lucide("image", "currentColor", 16)}${f.label}</button>`).join("");
  async function sharePng(format = null) {
    const L = view;
    const hov = state.hover; state.hover = -1; render(); // no hover outline in the picture
    const tick = (v) => (L.tick ? L.tick(v) : L.fmt(v).replace(/명\/km²| ha|명/, ""));
    const year = L.series ? `${TL.years[TL.clampYi(L)]}년${TL.t.change ? ` (${TL.years[TL.t.baseYi]}년 대비)` : ""}` : "";
    const open = !panel.hidden && vw > 760; // the side panel covers the right of the map: centre the crop on what is visible
    shareBtn.disabled = true;
    try {
      const { saveMapPng } = await need("share");
      return await saveMapPng({ map: canvas, overlay: flows.mode ? $("#flow-layer") : null, format, centreX: open ? (vw - panelW()) / 2 / vw : 0.5,
        legend: L.bivar ? { bivar: L.bivar } : L.cats ? { cats: L.cats } : L.stops ? { ramp: { stops: L.stops, ticks: [tick(L.min), tick(lensInv(L, 0.5)), tick(L.max)],
          bands: (L.bands || []).map((b) => [b.to === Infinity ? 1 : Math.min(1, Math.max(0, lensT(L, b.to))), b.label]) }, formula: L.formula } : { formula: L.formula },
        centreY: vw <= 760 ? 0.42 : 0.5,
        caption: { scene: state.scene ? { title: state.scene.title, caption: state.scene.caption } : null, lens: L.name + (L.agg && L.kind === "p" ? " · 시도 단위" : L.agg && nativeKind(L.base) === "h" ? " · 시군구 단위" : "") + (flows.mode ? ` + ${flows.MODES[flows.mode].name}` : ""), year, city: state.selected?.name || state.province?.name || "", credit: almanac?.credit(L) || "",
          file: `hanbando-${state.scene ? state.scene.id + "-" : ""}${L.id}${L.series ? "-" + TL.years[TL.clampYi(L)] : ""}${state.selected ? "-" + state.selected.id : ""}${format ? "-" + format.replace(":", "x") : ""}-${ymd()}.png` } });
    } finally { shareBtn.disabled = false; state.hover = hov; draw(); }
  }
  // ---- link copy / share sheet, with a toast ----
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
    if (r === "copied") toast("링크를 복사했어요"); else if (r === "failed") toast("복사하지 못했어요. 주소창의 주소를 복사해 주세요");
    return r;
  }
  // "X에 올리기": the view title (city · topic, or the scene title) and the hashtag. The link is shareUrl() — the same
  // address as 링크 복사, hash included when the view is not a bare city or scene page. No via, utm, or other params.
  // window.open stays in this turn so the popup is allowed; share.js is loaded only for the clipboard and the PNG.
  function xPostText() {
    const L = curLens();
    const title = state.scene ? state.scene.title : [state.selected?.name || state.province?.name, L?.name].filter(Boolean).join(" · ");
    return `${title} #칸칸대한민국`.trim();
  }
  function postToX() {
    const u = new URL("https://x.com/intent/post");
    u.searchParams.set("text", xPostText());
    u.searchParams.set("url", shareUrl());
    window.open(u.href, "_blank", "noopener,noreferrer");
  }
  // ---- 정보: attribution, disclaimer, report (also logo removal), corrections ----
  function reportText() {
    const V = view, r = selectedUnit(), v = r && V.agg && V.stops && !V.bivar ? V.uval(r) : null;
    return [`[오류 신고 · 로고 삭제 요청] ${SITE.name}`, `주소: ${shareUrl()}`, `주제: ${V.name}${V.agg ? ` (${V.unit.name} 단위)` : ""}`,
      `지역: ${state.selected?.name || state.province?.name || "선택 없음"}`, `값: ${v == null || Number.isNaN(v) ? "–" : V.fmt(v)}`, "", "무엇이 틀렸는지, 또는 어떤 로고를 내려야 하는지 적어 주세요:", ""].join("\n");
  }
  $("#btn-about").onclick = initAbout({ dialog: $("#about-dialog"), SITE, reportText, shareUrl, loadOpt, openSources: () => $("#btn-sources").click() });
  egg = makeEasterEgg({ SITE, openAbout: () => $("#btn-about").click() });
  $("#btn-link").innerHTML = lucide("link", "currentColor", 16) + `<span class="lbl">링크 복사</span>`;
  $("#btn-link").onclick = copyLink;

  // ---- city card: "우리 동네 전국 N위" ----
  async function cityCard(c, format) {
    const { saveCityCard, drawCityHexes } = await need("sharecard");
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
    const drawMap = (g, x, y, w, h) => drawCityHexes(g, { G, W, cells: c.cells, fills: cardFills }, x, y, w, h);
    return saveCityCard({ name: c.name, province: provById[c.province].name, title: c.title?.name || "", color: PROV_COLORS[c.province] || UI.nacre, hero, stats, of: cities.length, drawMap, lens: L.name,
      // the line at the foot credits the figures printed on the card: the headline first, then the four below it
      credit: almanac?.creditIds([...hero.src, ...stats.map((x) => x.src)]) || "행정안전부 · 통계청", file: `hanbando-card-${c.id}-${L.id}-${format.replace(":", "x")}-${ymd()}.png` }, format);
  }

  // ---- menus: a popover under a top-bar button, a bottom sheet over a scrim on phones; one open at a time ----
  const scrim = document.createElement("div");
  scrim.className = "scrim"; scrim.hidden = true; document.body.append(scrim);
  const openMenus = new Set();
  function updateScrim() { scrim.hidden = !(isPhone() && (openMenus.size || dock.isOpen())); }
  function closeMenus() { for (const m of [...openMenus]) m(false); }
  scrim.onclick = () => { closeMenus(); dock.setOpen(false); };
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
  shareBtn.onclick = () => (shareMore.offsetParent ? sharePng().catch((err) => { console.error(err); toast("이미지를 만들지 못했어요. 다시 눌러 주세요"); }) : toggleShareMenu(shareMenu.hidden));
  shareMore.onclick = () => toggleShareMenu(shareMenu.hidden);
  // 카카오톡 공유 (kakao.js): only with site.json kakao_js_key; the card carries the view's own preview image
  siteReady.then(() => {
    if (!SITE.kakao_js_key || shareMenu.querySelector("[data-kakao]")) return;
    shareMenu.querySelector("[data-link]").insertAdjacentHTML("afterend", `<button type="button" role="menuitem" data-kakao>${lucide("messages-square", "currentColor", 16)}카카오톡으로 보내기</button>`);
  });
  function kakaoCard() {
    const url = shareUrl(), base = (SITE.base_url || location.origin).replace(/\/+$/, "");
    const st = readState(), L = curLens(), r = state.selected || state.province;
    const img = st.s && !st.v ? `${base}/og/s/${st.s}.png` : state.selected && !st.s ? `${base}/og/c/${state.selected.id}.png` : `${base}/og-image.png`;
    const title = state.scene ? state.scene.title : r ? `${r.name} — ${SITE.name}` : SITE.name;
    const description = state.scene ? state.scene.caption : r ? `${L.name} · 전국 순위와 통계를 지도에서` : (SITE.tagline || "");
    return { title, description, imageUrl: img, url };
  }
  async function shareKakao() {
    try { const { sendKakao } = await import("./kakao.js"); await sendKakao(SITE.kakao_js_key, kakaoCard()); }
    catch (err) { console.warn(err); toast("카카오톡을 열지 못했어요. 링크 복사로 보내 주세요"); }
  }
  shareMenu.onclick = (e) => {
    if (e.target.closest("[data-kakao]")) { toggleShareMenu(false); shareKakao(); return; }
    if (e.target.closest("[data-x]")) { toggleShareMenu(false); postToX(); return; }
    if (e.target.closest("[data-link]")) { toggleShareMenu(false); copyLink(); return; }
    const b = e.target.closest("[data-format]");
    if (b) { toggleShareMenu(false); sharePng(b.dataset.format || null).catch((err) => { console.error(err); toast("이미지를 만들지 못했어요. 다시 눌러 주세요"); }); }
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
  // 틀어 두기 (tour.js): 드라이브 and 이야기 play the map by themselves, from rules over the data already loaded
  const tourMenu = $("#tour-menu"), toggleTour = initMenu($("#btn-tour"), tourMenu);
  $("#btn-tour").insertAdjacentHTML("afterbegin", lucide("tv", "currentColor", 16));
  async function getTour() {
    if (tour) return tour;
    const { makeTour } = await import("./tour.js");
    // the camera a step of the tour flies to, worked out by the same framing the scenes use
    const target = (f) => { const was = { ...cam }; f(); const t = { ...cam }; Object.assign(cam, was); return t; };
    tour ??= makeTour({ cities, G, cam, K, canvas, lenses: () => lenses, scenes: () => scenes, landmarks: () => LMK?.items || [], wonders: () => LY.wonders || [],
      metrics: () => ({ vw, vh, panelW: panelW(), phone: vw <= 760 }), draw, cityView, lucide, reducedMotion, provName: (id) => provById[id]?.short || provById[id]?.name || "",
      setLens: (id, unit) => hash.quietly(() => { if (state.scene) setScene(null); if (flows.mode) setFlow(null); if (state.unitPref !== (unit || "auto")) setUnit(unit || "auto"); if (state.lens !== id && lenses.some((l) => l.id === id)) setLens(id); }),
      showLandmarks: () => { if (!state.showLandmarks) { state.showLandmarks = true; const t = $("#tg-landmarks"); if (t) t.checked = true; } },
      highlight: (ids) => { const h = ids ? new Set(ids.map((id) => cityIds.indexOf(id)).filter((o) => o >= 0)) : null; if (!h && !state.highlight) return; state.highlight = h; computeFills(); draw(); },
      openCity, closeCity, frameTarget: (ids, pad) => target(() => frameCities(ids, pad)), fitTarget: () => target(() => (vw <= 760 ? Object.assign(cam, fitCam(phoneCover())) : fit())),
      openWonder: (w) => need("wonder3d").then((m) => m.openWonder(w)), quietly: (f) => hash.quietly(f), afterStep: () => { autoLevel(true); draw(); hash.replace(); },
      onState: (on) => { hint?.render(); renderStrip(); if (!on) { $("#btn-tour").focus({ preventScroll: true }); hash.replace(); } } });
    return tour;
  }
  $("#btn-tour").onclick = async () => {
    const t = await getTour(), L = (i) => lucide(i, "currentColor", 16);
    tourMenu.innerHTML = `<div class="menu-title">켜 두면 지도가 알아서 돌아다닌다 · 지도를 만지면 잠시 멈춘다</div>
      ${t.on ? `<button type="button" role="menuitem" data-tour="stop">${L("x")}<span><b>그만 보기</b></span></button>` : ""}
      <button type="button" role="menuitem" class="scene-item" data-tour="drive">${L("car-front")}<span><b>드라이브</b><small>세계유산·명소·눈에 띄는 동네를 차례로 들르며 “이런 곳 어떠세요?”</small></span></button>
      <button type="button" role="menuitem" class="scene-item" data-tour="story">${L("book-open")}<span><b>이야기 이어 보기</b><small>주제 하나를 1위부터 꼴찌까지 들려주고 다음 주제로 넘어간다</small></span></button>
      <div class="menu-title">이야기 골라 보기</div>
      ${t.stories().map((s) => `<button type="button" role="menuitem" data-tour="story:${s.id}">${L("play")}${s.title}</button>`).join("")}
      ${upgraded ? "" : `<div class="menu-title" role="status">이야기를 더 불러오는 중…</div>`}`;
    toggleTour(tourMenu.hidden);
  };
  tourMenu.onclick = async (e) => {
    const b = e.target.closest("[data-tour]");
    if (!b) return;
    toggleTour(false); intro.dismiss();
    const t = await getTour(), [m, id] = b.dataset.tour.split(":");
    if (m === "stop") t.stop(); else t.start(m, id);
  };
  // everything the narrow top bar has no room for
  const moreMenu = $("#more-menu"), toggleMore = initMenu($("#btn-more"), moreMenu);
  moreMenu.innerHTML = [["btn-grade", "graduation-cap", "학년별 지도 · 내 설정"], ["btn-chat", "messages-square", "지도 도우미"], ["btn-advisors", "messages-square", "참모 보고"], ["btn-explorer", "table-2", "도시 목록"], ["btn-quiz", "trophy", "도시 맞히기 게임"], ["btn-sources", "book-text", "연감 · 출처와 방법"], ["btn-news", "sparkles", "이달 바뀐 것"], ["btn-link", "link", "링크 복사 · 보내기"], ["btn-help", "circle-question-mark", "단축키"], ["btn-about", "info", "정보 · 문의 · 오류 신고"]]
    .map(([id, ico, label]) => `<button type="button" role="menuitem" data-btn="${id}"${id === "btn-news" ? " hidden" : ""}>${lucide(ico, "currentColor", 16)}${label}</button>`).join("");
  // 이달 바뀐 것 (changes.js): only when the monthly refresh wrote something; a dot until it is opened once
  loadOpt("changes").then(async (ch) => {
    if (!ch || ch.empty) return;
    const { initChanges } = await import("./changes.js");
    if (initChanges({ ch, button: $("#btn-news") })) { const mi = moreMenu.querySelector('[data-btn="btn-news"]'); mi.hidden = false; $("#btn-more").classList.toggle("has-news", $("#btn-news").classList.contains("has-news")); $("#btn-news").addEventListener("click", () => $("#btn-more").classList.remove("has-news")); }
  });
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
  // "/" (우리 동네 찾기) works before help.js and its shortcut table arrive with the deferred data
  window.addEventListener("keydown", (e) => {
    if (helpOn || e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || document.querySelector("dialog[open]")) return;
    const t = e.target; if (t?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName || "")) return;
    e.preventDefault(); input.focus();
  });
  dock.el.insertAdjacentHTML("beforeend", `<p class="dock-more muted" role="status">주제와 오가는 길을 더 불러오는 중…</p>`);
  function upgrade([ly, fl, tr, vtj, catalog, tj, src, aggm, lg]) {
    if (upgraded) return; upgraded = true;
    if (ly) { LY = { rivers: [], facilities: [], wonders: [], parks: [], ...ly }; iconsByCell = indexFacilities(LY.facilities); loadOpt("marine_parks").then((d) => { if (d?.parks) { MP = makeMarineParks(d, { W, G, parks: LY.parks }); staticKey = ""; draw(); } }); }
    need("wonder3d").then((m) => m.initWonders(LY.wonders)).catch(() => {}); // names in city panels open the 3D reveal
    document.addEventListener("click", (e) => { if (e.target.closest?.("[data-dokdo]")) { e.preventDefault(); openDokdo(); } }); // 울릉군's 독도 button
    FL = fl; TR = tr; VT = vtj || {}; T = tj; sources = Array.isArray(src) ? src : []; AGGM = aggm || {};
    if (lg) LG = lg;
    const cityById = Object.fromEntries(cities.map((c) => [c.id, c]));
    loadOpt("road_shields").then((d) => { if (d) { SHIELDS = d; draw(); } }); // 고속국도 노선번호 표지 (roadsigns.js)
    const lmReady = Promise.all([need("landmarks"), loadOpt("landmarks")]).then(([m, d]) => { if (d) { LMK = m.makeLandmarks(d, (id) => cityById[id]?.name || ""); if (state.selected) addLandmarks(state.selected); draw(); import("./media.js").then((md) => md.loadMedia().then(() => { if (state.selected) addLandmarks(state.selected); })); } }).catch(() => {});
    // 해양수도 부산 (busan.js): its 시도 panel, its 자치구 panels and the harbours in the city view
    Promise.all([need("busan"), loadOpt("busan"), lmReady.catch(() => {})]).then(([m, d]) => { // (after the landmarks, which its names point at)
      if (!d) return;
      BSN = m.makeBusan(d, { cityName: (id) => cityById[id]?.name || "", lmByName: (n) => LMK?.items.find((x) => x.name === n) });
      if (state.selected) addBusan(state.selected); else if (state.province?.id === BSN.prov) fillProvince(state.province);
      draw();
    }).catch(() => {});
    // lenses: the catalog adds city indicators, the time series its own group; the list object stays the same
    let list = Array.isArray(catalog) && catalog.length ? makeLenses(W, cityAt, cities, provinces, catalog, { hexRgb, nation }) : [...lenses];
    if (T) { TL = mods.timeline.makeTimeline(T, { W, cityAt, cities, provinces }); list.push(...TL.lenses); }
    lenses.splice(0, lenses.length, ...groupLenses(list));
    for (const l of lenses) if (l.stops) l._ramp = ramp(l.stops);
    views.clear(); view = null;
    if (FL || TR) flows = mods.flows.initFlows({ F: FL, T: TR, G, cities, getCam: () => cam, getSize: () => [vw, vh, dpr], getSelected: () => state.selected });
    dock.el.querySelector(".dock-more")?.remove();
    document.querySelectorAll(".dlg-loading").forEach((n) => n.remove());
    dock.build(); dock.filter(); gradeUI.refresh();
    if (TL) timebar = mods.timeline.initTimebar(TL, { getLens: () => lenses.find((l) => l.id === state.lens), onChange: () => setLens(state.lens) });
    rebuildScenes();
    buildHelp(); buildAlmanac();
    mods.panels.initPanels({ cities, provinces, nation, LY, flyTo, PROV_COLORS, openProvince: (id) => openProvince(provById[id], true),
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
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "css/logos.css" + new URL(import.meta.url).search; document.head.append(l);
  }
  // Per-lens tile arrays not yet asked for are fetched while the page is idle, two at a time, the likeliest lenses
  // first (the 사람 group sits at the top of the dock), so a later lens switch finds them in.
  const PREFETCH = ["median_age", "old_share", "extinction_risk", "young_share", "dong", "jobs", "yields.gold", "yields.production", "yields.science", "yields.culture", "yields.food",
    "heritage", "christian", "buddhist", "university", "temp", "precip", "relief", "elev_max", "river", "national_treasure"];
  let prefetching = false;
  function prefetchTiles() {
    if (prefetching) return; prefetching = true;
    // on a phone only the first few (its data plan and memory), with Data Saver or a slow link none: a lens still loads
    // its tiles the moment it is chosen
    const net = navigator.connection, slow = net && (net.saveData || /(^|-)2g|3g/.test(net.effectiveType || ""));
    const phone = matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 600;
    if (slow) return;
    const queue = [...new Set([...PREFETCH, ...data.arrays()])].filter((k) => W.has(k) && !W.ready(k)).slice(0, phone ? 6 : Infinity);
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
  const initial = parseHash(location.hash), bareStart = !location.hash.replace(/^#/, "");
  const needsAll = !!(initial.s || initial.f || initial.y != null || initial.m || (initial.l && !lenses.some((l) => l.id === initial.l)));
  later(); loadSurround().then(loadNeighbors); loadDmz(); loadRoutes(); loadSeabed();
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
      if (bareStart) { goHomeView(); autoLevel(true); }
      // a link to a city that carries no camera (the /c/<id>/ share pages): show where the city is, with its neighbours
      // around it, in the part of the map the panel leaves free
      if (state.selected && !initial.v && !state.scene && !cityView.on) { frameCities([state.selected.id], 2.1, 60, true); autoLevel(true); } // the city spans a little under half of the free map
      hash.start(); hash.replace(); draw();
      stagesGone.then(() => { hintAfterStages = true; hint.render(); draw(); });
      // offline and fast repeat visits (sw.js), on a built site only (tools/build_web.mjs sets data-build), not in iframes
      stagesGone.then(() => { if (document.documentElement.dataset.build && "serviceWorker" in navigator && !framed) navigator.serviceWorker.register("sw.js").catch(() => {}); });
    }
  }).observe(canvas);
  renderStrip();
  // ?embed: a link that opens the same view on the full site (new tab, the embedding page stays)
  if (document.documentElement.classList.contains("embed")) {
    const a = document.createElement("a");
    a.id = "embed-open"; a.target = "_blank"; a.rel = "noopener";
    a.innerHTML = `${SITE.name || "칸칸대한민국"}에서 크게 보기 ${lucide("arrow-right", "currentColor", 14)}`;
    const sync = () => { a.href = location.origin + "/" + location.hash; };
    sync(); addEventListener("hashchange", sync); setInterval(sync, 1000); // (the app replaces the hash without an event)
    $("#stage").append(a);
  }
  // ?play=drive · ?play=story · ?play=story:chicken — a link (a shop window, a lobby screen) that starts 틀어 두기
  const play = new URLSearchParams(location.search).get("play");
  if (play && /^(drive|story)(:[\w-]+)?$/.test(play)) later().catch(() => null).then(async () => {
    for (let i = 0; i < 40 && !(upgraded && LMK && fitted); i++) await new Promise((r) => setTimeout(r, 250)); // the stories need the catalog and the landmarks
    const [m, id] = play.split(":"); (await getTour()).start(m, id);
  });
  booted = true;
  window.__app = { cityTiles, get egg() { return egg; }, get tour() { return tour; }, getTour, W, G, cam, cities, provinces, state, lenses, scenes, get placer() { return placer; }, PRIO, cityView, dongChips, openScene, leaveScene, setLens, setFlow, flyTo, draw, fit, readState, applyState, sharePng, openProvince, copyLink, gradeUI, chat, cityCard, flyToDong, loadDongs,
    get unit() { return view.kind; }, get fullDraws() { return fullDraws; } /* times the map layer was drawn in full (tests) */, get drawnAt() { return scCam && { ...scCam }; } /* the camera the map layer was last drawn for (tests) */, get layerDensity() { return scDpr; } /* the pixel density it was drawn at (tests) */, get sharpCost() { return sharpCost; }, set sharpCost(v) { sharpCost = v; } /* (tests) */, get view() { return view; }, setUnit, viewOf, curLens, credit: (L) => almanac?.credit(L) || "",
    setPixelHeight: (h) => { pixelH = h || 0; staticKey = ""; resize(); },
    bench: () => { staticKey = ""; const t = performance.now(); render(); return Math.round(performance.now() - t); } };
  Object.defineProperties(window.__app, { dmz: { get: () => DMZ }, life: { get: () => life }, busan: { get: () => BSN } }); // (tests)
  if (upgraded) addLogoCss();
  (window.requestIdleCallback || setTimeout)(loadFonts);
}
