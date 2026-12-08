// The hex grid: loading it in stages, decoding it, and the geometry both the first paint (boot.js) and the app share.
//
// data/tiles/ splits the grid in two: core.bin (land cells, terrain, owner, province … ~28 KB gz) is enough to draw
// terrain and borders; every other per-cell array is its own small file (tiles/<key>.bin), fetched by ensure() when a
// lens, tip or panel first needs it. If tiles/ is missing, world3.json (or world.json) is loaded whole instead and
// ensure() resolves at once.
import { TERRAIN_COLORS } from "./palettes.js";

export const SQ3 = Math.sqrt(3);
export function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
export function mix(a, b, t) { return [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * t)); }
export function rgb(c) { return `rgb(${c[0]},${c[1]},${c[2]})`; }

const NEG = new Set(["owner", "province", "park", "dong"]); // index arrays: −1 off the land
const TYPED = { int8: Int8Array, uint8: Uint8Array, int16: Int16Array, uint16: Uint16Array, int32: Int32Array, uint32: Uint32Array, float32: Float32Array };
const getJson = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(`${url.split("/").pop()} ${r.status}`); return r.json(); });
const getBuf = (url, priority) => fetch(url, priority ? { priority } : undefined).then((r) => { if (!r.ok) throw new Error(`${url.split("/").pop()} ${r.status}`); return r.arrayBuffer(); });

// ---- per-cell array → full grid -------------------------------------------------------------------------------------
// Land-cell arrays are spread over the whole grid (cols × rows): index arrays get −1 off the land, nullable values
// null, terrain and feature small integers, the rest floats (value ÷ scale).
function spread(W, key, arr, { scale = 1, nullable = false, v3 = true } = {}) {
  const n = W.cols * W.rows, cells = W.cells;
  const out = NEG.has(key) ? new Int16Array(n).fill(-1) : nullable ? new Array(n).fill(null) : key === "terrain" || key === "feature" ? new Uint8Array(n) : key === "urban_class" ? new Int8Array(n) : new Float32Array(n);
  if (nullable && v3) for (let k = 0; k < cells.length; k++) out[cells[k]] = arr[k] < 0 ? null : arr[k] / scale;
  else if (scale !== 1) for (let k = 0; k < cells.length; k++) out[cells[k]] = arr[k] / scale;
  else for (let k = 0; k < cells.length; k++) out[cells[k]] = arr[k];
  return out;
}
const put = (W, key, a) => { if (key.startsWith("yields.")) W.yields[key.slice(7)] = a; else W[key] = a; };

// world.json v2 / world3.json: every array at once (the fallback when tiles/ is missing)
export function expandWorld(W) {
  if (W.cells_delta && !W.cells) { const d = W.cells_delta, c = new Array(d.length); let a = 0; for (let k = 0; k < d.length; k++) c[k] = (a += d[k]); W.cells = c; delete W.cells_delta; }
  if (!W.cells) return;
  const v3 = W.version >= 3, scale = W.scale || {};
  const NULLABLE = new Set(W.nullable || ["median_age", "old_share", "young_share", "extinction_risk", "temp", "precip"]);
  const keys = [];
  for (const [key, v] of Object.entries(W)) if (Array.isArray(v) && v.length === W.cells.length && key !== "cells") { W[key] = spread(W, key, v, { scale: scale[key] || 1, nullable: NULLABLE.has(key), v3 }); keys.push(key); }
  for (const k of Object.keys(W.yields)) { W.yields[k] = spread(W, k, W.yields[k], { scale: scale[k] || 1, nullable: NULLABLE.has(k), v3 }); keys.push("yields." + k); }
  for (const i of W.coast) W.terrain[i] = 1;
  return keys;
}

// ---- loading ---------------------------------------------------------------------------------------------------------
// One loader per page, shared by boot.js and app.js. `world` resolves to W with the core arrays in place;
// W.has(key) says whether the data has that array at all, W.ready(key) whether it has arrived, ensure(keys) fetches
// what is missing (each file once) and resolves when all of them are spread on the grid.
let loader = null;
export function worldLoader() {
  if (loader) return loader;
  const files = new Map(); // key → promise
  let W = null, M = null, whole = false;
  const fromTiles = getJson("data/tiles/manifest.json").then(async (man) => {
    M = man;
    const buf = await getBuf(`data/tiles/${M.core.file}`, "high");
    W = { version: "tiles", cols: M.cols, rows: M.rows, R: M.R, hex_km2: M.hex_km2, terrains: M.terrains, features: M.features, climate_note: M.climate_note, yields: {} };
    const part = {};
    for (const p of M.core.parts) {
      let a = new TYPED[p.dtype](buf, p.offset, p.length);
      if (p.encoding === "delta") { const c = new Int32Array(a.length); let s = 0; for (let k = 0; k < a.length; k++) c[k] = (s += a[k]); a = c; }
      part[p.key.replace(/_delta$/, "")] = a;
    }
    W.cells = part.cells;
    for (const k of ["terrain", "feature", "owner", "province", "urban_class"]) if (part[k]) W[k] = spread(W, k, part[k]);
    W.coast = part.coast || [];
    for (const i of W.coast) W.terrain[i] = 1;
    W.keys = new Set([...Object.keys(part), ...Object.keys(M.arrays || {})]);
    for (const k of ["terrain", "feature", "owner", "province", "urban_class", "cells"]) files.set(k, Promise.resolve());
    return W;
  });
  const world = fromTiles.catch((err) => { // no tiles/: the whole grid in one file
    console.warn("tiles/ unavailable, loading the whole grid:", err.message);
    return getJson("data/world3.json").catch(() => getJson("data/world.json")).then((w) => {
      W = w; whole = true;
      W.keys = new Set(["cells", ...expandWorld(W)]);
      return W;
    });
  }).then((w) => {
    w.has = (k) => w.keys.has(k);
    w.ready = (k) => whole || (k.startsWith("yields.") ? !!w.yields[k.slice(7)] : !!w[k]);
    return w;
  });
  function ensure(keys, priority) {
    return world.then((w) => Promise.all([].concat(keys).filter((k) => w.has(k)).map((k) => {
      if (whole) return null;
      let p = files.get(k);
      if (!p) {
        const A = M.arrays[k];
        p = getBuf(`data/tiles/${A.file}`, priority).then((buf) => { put(w, k, spread(w, k, new TYPED[A.dtype](buf), { scale: A.scale ?? 1, nullable: !!A.nullable })); for (const f of listeners) f(k); })
          .catch((err) => { files.delete(k); throw err; }); // a failed file can be asked for again
        files.set(k, p);
      }
      return p;
    }))).then(() => world);
  }
  const listeners = new Set();
  // a JSON file fetched once per page, by whichever stage asks first
  const jsons = new Map();
  const json = (name, optional = false) => {
    let p = jsons.get(name);
    if (!p) { p = getJson(`data/${name}.json`); jsons.set(name, p); }
    return optional ? p.catch(() => null) : p;
  };
  loader = { world, ensure, json, onArray: (f) => listeners.add(f), arrays: () => (M ? Object.keys(M.arrays || {}) : []) };
  return loader;
}

// ---- geometry --------------------------------------------------------------------------------------------------------
// Hex centres (odd-r offset grid, radius 1), the six corners, neighbours. Borders come later (edges()), the park
// outlines when tiles/park.bin is in (parkEdges()).
export function geometry(W) {
  const { cols, rows } = W;
  const n = cols * rows;
  const cx = new Float32Array(n), cy = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols), c = i % cols;
    cx[i] = SQ3 * (c + 0.5 * (r & 1));
    cy[i] = 1.5 * r;
  }
  const corners = [];
  for (let k = 0; k < 6; k++) { const a = (Math.PI / 180) * (60 * k + 30); corners.push([Math.cos(a), Math.sin(a)]); }
  const nb = (i) => {
    const r = Math.floor(i / cols), c = i % cols;
    const d = r & 1 ? [[0, -1], [0, 1], [-1, 0], [-1, 1], [1, 0], [1, 1]] : [[0, -1], [0, 1], [-1, -1], [-1, 0], [1, -1], [1, 0]];
    const out = [];
    for (const [dr, dc] of d) { const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < rows && cc >= 0 && cc < cols) out.push(rr * cols + cc); }
    return out;
  };
  // shared edge with a neighbour = the two corners facing it
  const edge = (i, j) => {
    const dx = cx[j] - cx[i], dy = cy[j] - cy[i];
    const sc = corners.map((p, k) => [p[0] * dx + p[1] * dy, k]).sort((a, b) => b[0] - a[0]);
    const a = corners[sc[0][1]], b = corners[sc[1][1]];
    return [cx[i] + a[0], cy[i] + a[1], cx[i] + b[0], cy[i] + b[1]];
  };
  // outer boundary of a group of cells as a flat list of segments [x0, y0, x1, y1, …]: every side facing a cell outside it.
  // `inside(j)` says whether a neighbour belongs to the group (default: membership of `cells`).
  const outline = (cells, inside) => {
    if (!inside) { const own = new Set(cells); inside = (j) => own.has(j); }
    const out = [];
    for (const i of cells) for (const j of nb(i)) if (!inside(j)) out.push(...edge(i, j));
    return out;
  };
  // cells on either side of a group's boundary
  const rim = (cells) => {
    const own = new Set(cells), out = new Set();
    for (const i of cells) for (const j of nb(i)) if (!own.has(j)) { out.add(i); out.add(j); }
    return out;
  };
  const G = { n, cx, cy, corners, nb, edge, outline, rim, width: SQ3 * (cols + 0.5), height: 1.5 * rows + 0.5,
    provEdges: new Float32Array(0), cityEdges: new Float32Array(0), coastEdges: new Float32Array(0), parkEdges: new Float32Array(0) };
  const land = (i) => W.owner[i] >= 0;
  // The borders walk every land tile's six sides. Which two corners face a neighbour depends only on the row's parity
  // and the direction, so that is worked out once (edge() above) and the walk allocates nothing — it runs during the
  // first paint on slow phones.
  const DIR = [[[0, -1], [0, 1], [-1, -1], [-1, 0], [1, -1], [1, 0]], [[0, -1], [0, 1], [-1, 0], [-1, 1], [1, 0], [1, 1]]];
  const OFF = DIR.map((d, par) => d.map(([dr, dc]) => { const i = (2 + par) * cols + 2, e = edge(i, i + dr * cols + dc); return [e[0] - cx[i], e[1] - cy[i], e[2] - cx[i], e[3] - cy[i]]; }));
  const walk = (visit) => {
    for (let i = 0; i < n; i++) {
      if (!land(i)) continue;
      const r = (i / cols) | 0, c = i - r * cols, par = r & 1, d = DIR[par], o = OFF[par];
      for (let k = 0; k < 6; k++) {
        const rr = r + d[k][0], cc = c + d[k][1];
        if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) continue;
        visit(i, rr * cols + cc, o[k]);
      }
    }
  };
  const seg = (out, i, e) => out.push(cx[i] + e[0], cy[i] + e[1], cx[i] + e[2], cy[i] + e[3]);
  G.edges = () => { // coast, province and city borders (once)
    if (G.edgesDone) return G;
    const provEdges = [], cityEdges = [], coastEdges = [];
    walk((i, j, e) => {
      if (!land(j)) { if (!G.notSea?.has(j)) seg(coastEdges, i, e); } // (not against the land past 휴전선: dmz.js)
      else if (j > i) { if (W.province[i] !== W.province[j]) seg(provEdges, i, e); else if (W.owner[i] !== W.owner[j]) seg(cityEdges, i, e); }
    });
    Object.assign(G, { provEdges: new Float32Array(provEdges), cityEdges: new Float32Array(cityEdges), coastEdges: new Float32Array(coastEdges), edgesDone: true });
    return G;
  };
  G.parks = () => { // national-park outlines, once W.park has arrived
    if (G.parksDone || !W.park) return G;
    const out = [];
    walk((i, j, e) => { if (W.park[i] >= 0 && W.park[j] !== W.park[i]) seg(out, i, e); });
    G.parkEdges = new Float32Array(out); G.parksDone = true;
    return G;
  };
  return G;
}

export function pickHex(W, x, y) {
  // odd-r offset grid with centre (0,0) at row 0 col 0, size 1
  const q = (SQ3 / 3) * x - y / 3, r = (2 / 3) * y;
  let rx = Math.round(q), rz = Math.round(r), ry = Math.round(-q - r);
  const dx = Math.abs(rx - q), dz = Math.abs(rz - r), dy = Math.abs(ry - (-q - r));
  if (dx > dy && dx > dz) rx = -ry - rz; else if (dz > dy) rz = -rx - ry;
  const row = rz, col = rx + (rz - (rz & 1)) / 2;
  if (row < 0 || row >= W.rows || col < 0 || col >= W.cols) return -1;
  return row * W.cols + col;
}

// the camera that frames the mainland + Jeju (Ulleung/Dokdo sit to the east); on phones the lens rail and the legend
// cover the bottom of the stage, so the country is fitted into what is left
export function fitCamera(G, vw, vh, cover = vw <= 760 ? Math.min(140, vh * 0.25) : 0) {
  const h = vh - cover;
  const s = Math.max(0.5, Math.min(vw / (G.width * 1.1), h / (G.height * 1.1))); // a margin, so the neighbouring coasts show
  return { s, x: (G.width - vw / s) / 2, y: (G.height - h / s) / 2 };
}

// The first view of a bare address (no link state): 해양수도 부산 in the middle of the free map, with its neighbours
// (울산, 김해, 창원, 거제) around it. HOME_SPAN world units (≈ km: a hex has a radius of 1 km) fit the free map's
// shorter side; the free map leaves out the lens rail on the left and the scene strip below on desktop, the bottom cards on phones.
// HOME_PROV is 부산's index in W.province, the sorted 시도 codes ("11" < "26" < …), which boot.js can use before
// provinces.json is in; app.js passes the index it looks up.
export const HOME_PROV = 1, HOME_SPAN = 160;
export function homeCamera(G, W, vw, vh, prov = HOME_PROV, cover = vw <= 760 ? Math.min(140, vh * 0.25) : 0) {
  let sx = 0, sy = 0, n = 0;
  for (let i = 0; i < G.n; i++) if (W.province[i] === prov) { sx += G.cx[i]; sy += G.cy[i]; n++; }
  if (!n) return fitCamera(G, vw, vh, cover);
  const phone = vw <= 760, left = phone ? 0 : (vw > 1100 ? 216 : 188) + 24, bottom = phone ? Math.max(cover, vh * 0.3) : 96;
  const w = Math.max(80, vw - left), h = Math.max(80, vh - bottom);
  const s = Math.max(0.5, Math.min(w, h) / HOME_SPAN);
  return { s, x: sx / n - (left + w / 2) / s, y: sy / n - h / 2 / s };
}

// The view never leaves the drawn world: the surrounding land's extent once loaded (bounds), a margin around the grid
// before. So zooming out stops when the map fills the screen, and panning stops at its edge — no empty band.
// the farthest the camera may zoom out: the drawn world just fills the screen
export const minScale = (G, vw, vh, bounds) => {
  const b = bounds || [-G.width * 0.25, -G.height * 0.25, G.width * 1.25, G.height * 1.25];
  return Math.max(vw / (b[2] - b[0]), vh / (b[3] - b[1]));
};
export function clampCamera(cam, G, vw, vh, bounds) {
  const b = bounds || [-G.width * 0.25, -G.height * 0.25, G.width * 1.25, G.height * 1.25];
  const smin = minScale(G, vw, vh, bounds);
  if (cam.s < smin) { const cx = cam.x + vw / cam.s / 2, cy = cam.y + vh / cam.s / 2; cam.s = smin; cam.x = cx - vw / smin / 2; cam.y = cy - vh / smin / 2; }
  cam.x = Math.min(Math.max(cam.x, b[0]), b[2] - vw / cam.s);
  cam.y = Math.min(Math.max(cam.y, b[1]), b[3] - vh / cam.s);
  return cam;
}

// ---- the terrain lens: one colour per land tile ----------------------------------------------------------------------
// Forest and snow tint the base terrain, elevation lightens it a little, built-up tiles turn grey (darker the denser).
// Before tiles/elev.bin and pop.bin arrive the same rule runs without the shading.
export const TBASE_OF = (W) => W.terrains.map((t) => hexRgb(TERRAIN_COLORS[t]));
export const builtUpOf = (W) => (W.urban_class ? (i) => W.urban_class[i] === 2 : (i) => (W.pop ? W.pop[i] / W.hex_km2 > 1500 : false));
export function terrainColor(W, TBASE, builtUp, i) {
  let c = TBASE[W.terrain[i]];
  if (W.feature[i] === 1) c = mix(c, [52, 92, 52], 0.55);
  if (W.feature[i] === 2) c = mix(c, [232, 236, 239], 0.55);
  if (W.elev) c = mix(c, [255, 255, 255], Math.min(0.18, W.elev[i] / 6000)); // gentle relief shading from elevation
  if (builtUp(i)) c = mix(c, [120, 116, 110], W.pop ? Math.min(0.8, 0.35 + Math.max(0, Math.log10(W.pop[i] / W.hex_km2 / 1500)) * 0.35) : 0.5);
  return rgb(c);
}

// The canvases are drawn at the screen's pixel density, but no finer than 2: phones report 2.6–3.5, and at 3 the map has
// 2.25 times the pixels of 2 to fill, blit and blur on every frame for a difference the eye does not see on hexes.
export const pixelRatio = () => Math.min(window.devicePixelRatio || 1, 2);

// A border array (x0, y0, x1, y1 per side, as edges() and parks() make them) as one Path2D in world units, the sides
// joined end to end into runs. Stroking a few hundred runs instead of tens of thousands of loose segments is most of the
// cost of the borders on a phone, and the path is built once instead of on every drawing. Cached per array.
const edgePaths = new WeakMap();
export function edgePath(arr) {
  let p = edgePaths.get(arr);
  if (p) return p;
  const n = arr.length / 4, key = (x, y) => Math.round(x * 512) * 4194304 + Math.round(y * 512); // (a number: x, y < 8192 world units)
  const at = new Map(), used = new Uint8Array(n);
  const add = (k, j) => { const l = at.get(k); if (l) l.push(j); else at.set(k, [j]); };
  for (let j = 0; j < n; j++) { add(key(arr[4 * j], arr[4 * j + 1]), j); add(key(arr[4 * j + 2], arr[4 * j + 3]), j); }
  // from point (x, y), an unused side that touches it, and its far end
  const next = (x, y) => {
    const l = at.get(key(x, y)); if (!l) return null;
    for (const j of l) if (!used[j]) {
      used[j] = 1;
      const a = key(arr[4 * j], arr[4 * j + 1]) === key(x, y);
      return a ? [arr[4 * j + 2], arr[4 * j + 3]] : [arr[4 * j], arr[4 * j + 1]];
    }
    return null;
  };
  p = new Path2D();
  for (let j = 0; j < n; j++) {
    if (used[j]) continue;
    used[j] = 1;
    const run = [[arr[4 * j], arr[4 * j + 1]], [arr[4 * j + 2], arr[4 * j + 3]]];
    for (let q; (q = next(...run[run.length - 1])); ) run.push(q);
    const back = [];
    for (let q; (q = next(...(back.length ? back[back.length - 1] : run[0]))); ) back.push(q);
    const pts = back.reverse().concat(run);
    p.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]);
  }
  edgePaths.set(arr, p);
  return p;
}
