// 도시 뷰 세분화: in city view each of the city's hex tiles is cut into a finer hex net of lots (9 a tile from about
// 27 px per hex radius, 25 from about 70 px), and every lot is given one thing a city of that size has: 아파트 단지,
// 빌라, 주택, 상가, 업무 빌딩, 학교, 병원, 교회, 절, 구청, 소방서, 경찰서, 공원, 놀이터, 주차장, 역, 대학, 공장, 물류창고,
// 항만, 발전소, 활주로, 논, 밭, 비닐하우스, 축사, 숲 …
// What goes on a tile comes from the tile's own figures where the data has them (people and jobs, the stations,
// universities, churches, temples, heritage, parks, rivers, ports, airports and power plants of that tile) and from the
// city's rates for the rest (아파트·빌라·주택 shares, hospitals per 10,000, the jobs mix for offices, factories and
// warehouses, the share of children for schools), spread over the tiles by their people. A seeded hash of the tile
// index decides the rounding and the places, so a tile always looks the same.
// The lots between them leave streets: the tile's own edges (where life.js's cars run) are the wider roads.
// Drawing: everything goes into app.js's cached map layer (drawGlyphs, on a full redraw only), never per frame. Lot
// grounds are batched into one Path2D per colour; every (kind, variant) is painted once per zoom bucket into a small
// sprite and stamped with drawImage, flat things first, then the raised ones back to front.
import { paint as paintBlocks, corners, STYLE } from "./buildings.js";
import { broadleaf, conifer } from "./terrainsprites.js";

const SQ3 = Math.sqrt(3);
const HEX = Array.from({ length: 6 }, (_, k) => { const a = (Math.PI / 180) * (60 * k + 30); return [Math.cos(a), Math.sin(a)]; });
export const LEVELS = [[66, 5], [18, 3]]; // [px per hex radius from which, lots per tile side]
export const levelOf = (s) => (LEVELS.find(([min]) => s >= min) || [0, 0])[1];
const PAD = 0.6, MAXPX = 72;
const VARIANTS = 3;

// ---- the lot net ------------------------------------------------------------------------------------------------------
// A pointy hex net of radius 1/n (n odd) has a lot centred on every tile centre, and the lots around a tile are the same
// for every tile (the odd rows' half step is the same set either way). Each lot is cut to the tile (convex ∩ convex), so
// the tile edge is a street; lots mostly inside the tile get a thing, the slivers at the edge only a ground.
function clip(poly, edge) { // Sutherland–Hodgman against the tile hex (corners clockwise on screen)
  let out = poly;
  for (let k = 0; k < 6; k++) {
    const [ax, ay] = edge[k], [bx, by] = edge[(k + 1) % 6], inp = out; out = [];
    const side = (p) => (bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax); // ≥ 0 inside
    for (let j = 0; j < inp.length; j++) {
      const p = inp[j], q = inp[(j + 1) % inp.length], sp = side(p), sq = side(q);
      if (sp >= 0) out.push(p);
      if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
    if (!out.length) break;
  }
  return out;
}
const area = (p) => { let a = 0; for (let j = 0; j < p.length; j++) { const [x0, y0] = p[j], [x1, y1] = p[(j + 1) % p.length]; a += x0 * y1 - x1 * y0; } return Math.abs(a) / 2; };
const nets = new Map();
export function lotsOf(n) {
  let L = nets.get(n);
  if (L) return L;
  const r = 1 / n, full = area(HEX.map(([x, y]) => [x * r, y * r])), out = [];
  for (let j = -n - 1; j <= n + 1; j++) for (let i = -n - 1; i <= n + 1; i++) {
    const x = (i + (j & 1 ? 0.5 : 0)) * SQ3 * r, y = j * 1.5 * r;
    if (Math.hypot(x, y) > 1 + r) continue;
    const p = clip(HEX.map(([hx, hy]) => [x + hx * r, y + hy * r]), HEX);
    if (p.length < 3) continue;
    const a = area(p) / full;
    if (a < 0.04) continue;
    const cx = p.reduce((t, q) => t + q[0], 0) / p.length, cy = p.reduce((t, q) => t + q[1], 0) / p.length;
    out.push({ x, y, inner: a > 0.62, poly: p, cx, cy, d: Math.hypot(x, y) });
  }
  nets.set(n, (L = { n, r, lots: out, inner: out.filter((l) => l.inner).sort((a, b) => a.d - b.d) }));
  return L;
}

// ---- random numbers ---------------------------------------------------------------------------------------------------
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const round = (R, v) => Math.floor(v) + (R() < v - Math.floor(v) ? 1 : 0); // stochastic rounding

// ---- the things -------------------------------------------------------------------------------------------------------
// name: the Korean word the tooltip uses; ground: the lot's colour; flat: drawn before anything raised
export const KINDS = {
  apt: { name: "아파트", ground: "#d8d2c4" }, tower: { name: "주상복합", ground: "#d4cfc6" }, villa: { name: "빌라", ground: "#d6cdbd" },
  house: { name: "주택", ground: "#d3c8b0" }, hanok: { name: "한옥", ground: "#d9cdb2" }, shops: { name: "상가", ground: "#d2ccc2" },
  office: { name: "업무 빌딩", ground: "#cfcdc8" }, market: { name: "전통시장", ground: "#d5cbb8" },
  school: { name: "학교", ground: "#c9ab84" }, hospital: { name: "병원", ground: "#dcdad4" }, church: { name: "교회", ground: "#d6cfc0" },
  temple: { name: "절", ground: "#9fb487" }, hall: { name: "시청·구청", ground: "#ddd4bf" }, fire: { name: "소방서", ground: "#d0cbc2" },
  police: { name: "경찰서", ground: "#d0cbc2" }, park: { name: "공원", ground: "#8fc067", flat: true }, playground: { name: "놀이터", ground: "#98c46e", flat: true },
  riverpark: { name: "강변공원", ground: "#93c46c", flat: true }, parking: { name: "주차장", ground: "#9a9892", flat: true },
  station: { name: "역", ground: "#b4aea2" }, campus: { name: "대학", ground: "#a9c58a" }, factory: { name: "공장", ground: "#bdb8ae" },
  warehouse: { name: "물류창고", ground: "#b9b5ab" }, port: { name: "항만", ground: "#a9a59c" }, plant: { name: "발전소", ground: "#b6b2a8" },
  runway: { name: "활주로", ground: "#9fb48a", flat: true }, paddy: { name: "논", ground: "#8fbf5c", flat: true }, field: { name: "밭", ground: "#c0b977", flat: true },
  greenhouse: { name: "비닐하우스", ground: "#b8b98a" }, barn: { name: "축사", ground: "#bfb28c" }, farmhouse: { name: "농가", ground: "#c7bb93" },
  forest: { name: "숲", ground: "#5f9150" }, plaza: { name: "광장", ground: "#e0d6c2", flat: true },
};
const ASPHALT = "#77746e", RURAL_GAP = 0.93, URBAN_GAP = 0.8;
const TOPS = { tower: 3.6, office: 2.6, apt: 2.2, hospital: 1.6, church: 1.8, plant: 2.2, port: 1.9, fire: 1.5, campus: 1.4 };

Object.assign(STYLE, {
  school: { top: "rgb(232,224,204)", l: "rgb(226,214,186)", r: "rgb(176,164,138)", step: 0.13, win: "rgba(70,90,110,.45)" },
  hospital: { top: "rgb(246,246,244)", l: "rgb(236,238,240)", r: "rgb(184,190,198)", step: 0.12, win: "rgba(80,120,160,.45)" },
  office: { top: "rgb(170,200,214)", l: "rgb(130,170,196)", r: "rgb(78,110,140)", step: 0.09, win: "rgba(230,245,255,.4)" },
  brick: { top: "rgb(196,170,150)", l: "rgb(176,98,72)", r: "rgb(128,70,54)", step: 0.13, win: "rgba(240,230,210,.4)" },
  civic: { top: "rgb(236,230,214)", l: "rgb(222,214,196)", r: "rgb(170,162,146)", step: 0.12, win: "rgba(70,80,90,.4)" },
  fire: { top: "rgb(226,220,212)", l: "rgb(204,70,56)", r: "rgb(150,48,40)", step: 0, win: "" },
  police: { top: "rgb(226,230,236)", l: "rgb(220,226,234)", r: "rgb(160,170,186)", step: 0.12, win: "rgba(40,80,150,.55)" },
  factory: { top: "rgb(160,176,186)", l: "rgb(196,198,194)", r: "rgb(146,150,150)" },
  shed: { top: "rgb(112,140,170)", l: "rgb(212,206,192)", r: "rgb(160,154,140)" },
  vinyl: { top: "rgba(240,244,240,.9)", l: "rgba(226,232,226,.85)", r: "rgba(186,194,190,.85)" },
  station: { top: "rgb(84,120,168)", l: "rgb(214,210,200)", r: "rgb(160,156,148)", step: 0, win: "" },
});
const CONT = ["#c8553d", "#2f6fa3", "#e0a33a", "#4f8a5b", "#8a5a9c", "#d9d4c7"];
for (const [j, c] of CONT.entries()) STYLE["box" + j] = { top: c, l: c, r: "rgba(0,0,0,.25)" };

const ROOFS = [["rgb(196,92,72)", "rgb(150,64,52)", "rgb(220,120,96)"], ["rgb(84,128,140)", "rgb(58,94,106)", "rgb(112,156,166)"], ["rgb(170,120,80)", "rgb(128,88,58)", "rgb(196,148,104)"], ["rgb(92,132,92)", "rgb(66,100,66)", "rgb(120,160,110)"]];
const GIWA = ["rgb(88,94,102)", "rgb(60,64,70)", "rgb(112,118,126)"]; // 기와
const LEAF = ["#5e9a3e", "#4f8c37", "#6aa645", "#44803a", "#73a94a"], PINE = ["#2f5f3a", "#285334", "#356a3f"];
const B = (x, y, a, b, h, kind, roof) => ({ x, y, a, b, h, kind, roof });

// a shape laid flat on the ground plane (the iso footprint): draw(g) in footprint units
function onGround(g, x, y, fn) { g.save(); g.transform(1, 0.5, -1, 0.5, x, y); fn(g); g.restore(); }
function tree(g, R, x, y, sz) { if (R() < 0.25) conifer(g, x, y, sz * 1.05, PINE[(R() * 3) | 0]); else broadleaf(g, x, y, sz, LEAF[(R() * 5) | 0]); }
function trees(g, R, spots, sz) { for (const [x, y] of spots.sort((a, b) => a[1] - b[1])) tree(g, R, x, y, sz * (0.85 + R() * 0.3)); }
function ring(R, n, rad) { const out = []; for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + R(); out.push([Math.cos(a) * rad * SQ3 / 2, Math.sin(a) * rad * 0.8]); } return out; }
function redCross(g, x, y, sz) { g.fillStyle = "#e0302a"; g.fillRect(x - sz * 0.12, y - sz, sz * 0.24, sz * 1.4); g.fillRect(x - sz * 0.5, y - sz * 0.62, sz, sz * 0.24); }
function flag(g, x, y, h) {
  g.strokeStyle = "#ddd"; g.lineWidth = 0.025; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - h); g.stroke();
  g.fillStyle = "#fff"; g.fillRect(x, y - h, 0.22, 0.15);
  g.fillStyle = "#c8323c"; g.beginPath(); g.arc(x + 0.11, y - h + 0.075, 0.04, Math.PI, 0); g.fill();
  g.fillStyle = "#1d4f9c"; g.beginPath(); g.arc(x + 0.11, y - h + 0.075, 0.04, 0, Math.PI); g.fill();
}
function car(g, R, x, y) { const c = ["#d9d9d9", "#2a2a2a", "#b23a3a", "#3a5fb2", "#f2f2f2"][(R() * 5) | 0]; onGround(g, x, y, (h) => { h.fillStyle = "rgba(0,0,0,.25)"; h.fillRect(-0.02, -0.03, 0.12, 0.07); h.fillStyle = c; h.fillRect(-0.04, -0.05, 0.12, 0.07); }); }

// painters, in lot units (radius 1, centre 0,0, up = −y); px = sprite px per unit (for the hairlines)
const PAINT = {
  apt(g, R, px, v) {
    const h = 1.2 + v * 0.25 + R() * 0.2;
    paintBlocks(g, [B(-0.18, -0.26, 0.42, 0.1, h, "apt"), B(0.2, 0.0, 0.42, 0.1, h * (0.85 + R() * 0.25), "apt"), ...(v === 2 ? [B(-0.3, 0.3, 0.1, 0.32, h * 0.8, "apt")] : [])], px);
    trees(g, R, [[0.45, 0.4], [-0.5, 0.05]], 0.13);
  },
  tower(g, R, px, v) { paintBlocks(g, [B(0, 0.12, 0.42, 0.32, 0.26, "low"), B(-0.05, 0.02, 0.2, 0.18, 2.5 + v * 0.35 + R() * 0.3, "tower"), ...(v ? [B(0.3, 0.24, 0.13, 0.13, 1.4 + R() * 0.4, "tower")] : [])], px); },
  villa(g, R, px) {
    const bs = [[-0.3, -0.25], [0.18, -0.32], [-0.18, 0.12], [0.3, 0.05], [0.02, 0.42]].filter(() => R() > 0.12).map(([x, y]) => B(x, y, 0.15 + R() * 0.04, 0.13, 0.38 + R() * 0.18, "low"));
    paintBlocks(g, bs.sort((a, b) => a.y - b.y), px);
  },
  house(g, R, px) {
    const bs = [[-0.36, -0.2], [0.1, -0.36], [0.42, 0.0], [-0.12, 0.2], [0.2, 0.36], [-0.45, 0.3]].filter(() => R() > 0.2).map(([x, y]) => B(x, y, 0.13 + R() * 0.05, 0.11 + R() * 0.03, 0.14 + R() * 0.06, "house", ROOFS[(R() * ROOFS.length) | 0]));
    paintBlocks(g, bs.sort((a, b) => a.y - b.y), px); trees(g, R, [[0.5, -0.4]], 0.11);
  },
  hanok(g, R, px) {
    onGround(g, 0, 0, (h) => { h.strokeStyle = "rgba(90,80,64,.7)"; h.lineWidth = 0.05; h.strokeRect(-0.4, -0.4, 0.8, 0.8); }); // 담장
    paintBlocks(g, [B(0, -0.28, 0.34, 0.11, 0.14, "house", GIWA), B(-0.3, 0.02, 0.11, 0.22, 0.13, "house", GIWA), B(0.3, 0.06, 0.11, 0.2, 0.13, "house", GIWA)], px);
    trees(g, R, [[0, 0.1]], 0.12);
  },
  shops(g, R, px) {
    const bs = [B(-0.2, -0.22, 0.4, 0.14, 0.3 + R() * 0.12, "low"), B(0.22, 0.18, 0.36, 0.14, 0.26 + R() * 0.16, "low")];
    paintBlocks(g, bs, px);
    for (const k of bs) { // signboards along the lit side
      const c = corners(k.x, k.y, k.a, k.b), n = 4;
      for (let j = 0; j < n; j++) {
        const t0 = j / n + 0.03, t1 = (j + 1) / n - 0.03, at = (t) => [c.W[0] + (c.S[0] - c.W[0]) * t, c.W[1] + (c.S[1] - c.W[1]) * t];
        const [p, q] = [at(t0), at(t1)], y0 = k.h * 0.55, y1 = k.h * 0.8;
        g.fillStyle = ["#e0483a", "#f0b429", "#2f8fd8", "#3aa76d", "#e86fb0"][(R() * 5) | 0];
        g.beginPath(); g.moveTo(p[0], p[1] - y0); g.lineTo(q[0], q[1] - y0); g.lineTo(q[0], q[1] - y1); g.lineTo(p[0], p[1] - y1); g.closePath(); g.fill();
      }
    }
  },
  office(g, R, px, v) { paintBlocks(g, [B(-0.1, -0.08, 0.28, 0.22, 1.5 + v * 0.3 + R() * 0.3, "office"), B(0.32, 0.26, 0.14, 0.14, 0.7 + R() * 0.3, "office")], px); },
  market(g, R, px) {
    paintBlocks(g, [B(0, -0.05, 0.55, 0.16, 0.22, "house", [ "rgba(120,170,200,.85)", "rgba(90,140,170,.85)", "rgba(160,200,220,.85)" ])], px);
    for (let j = 0; j < 5; j++) car(g, R, -0.3 + j * 0.15, 0.32 + (R() - 0.5) * 0.1);
  },
  school(g, R, px) {
    onGround(g, 0.05, 0.22, (h) => { // 운동장: a red track round a green pitch
      h.fillStyle = "#b8563e"; h.beginPath(); h.ellipse(0, 0, 0.36, 0.22, 0, 0, Math.PI * 2); h.fill();
      h.fillStyle = "#6fae55"; h.beginPath(); h.ellipse(0, 0, 0.27, 0.14, 0, 0, Math.PI * 2); h.fill();
      h.strokeStyle = "rgba(255,255,255,.7)"; h.lineWidth = 0.012; h.beginPath(); h.ellipse(0, 0, 0.315, 0.18, 0, 0, Math.PI * 2); h.stroke();
    });
    paintBlocks(g, [B(-0.05, -0.42, 0.42, 0.1, 0.42, "school"), B(-0.48, -0.12, 0.1, 0.22, 0.42, "school")], px);
    flag(g, 0.52, -0.18, 0.5);
  },
  hospital(g, R, px) {
    const main = B(0.02, -0.05, 0.34, 0.26, 0.95 + R() * 0.2, "hospital");
    paintBlocks(g, [main, B(-0.34, 0.3, 0.2, 0.14, 0.35, "hospital")], px);
    onGround(g, main.x, main.y - main.h, (h) => { h.fillStyle = "#e0302a"; h.fillRect(-0.05, -0.15, 0.1, 0.3); h.fillRect(-0.15, -0.05, 0.3, 0.1); });
    g.fillStyle = "#e0302a"; g.font = "700 0.2px sans-serif"; // (a red H facing the street)
    const c = corners(main.x, main.y, main.a, main.b), [mx, my] = [(c.W[0] + c.S[0]) / 2, (c.W[1] + c.S[1]) / 2];
    g.textAlign = "center"; g.fillText("H", mx, my - main.h * 0.75);
  },
  church(g, R, px) {
    const st = B(-0.16, -0.1, 0.07, 0.07, 1.05, "hospital");
    paintBlocks(g, [st, B(0.06, 0.1, 0.24, 0.18, 0.42, "civic")].sort((a, b) => a.y - b.y), px);
    redCross(g, st.x, st.y - st.h - 0.04, 0.22); // the red neon cross of a Korean church
  },
  temple(g, R, px) {
    trees(g, R, ring(R, 5, 0.75).filter(([, y]) => y < 0), 0.15);
    paintBlocks(g, [B(0, -0.02, 0.3, 0.16, 0.2, "house", ["rgb(70,104,92)", "rgb(48,76,66)", "rgb(96,130,116)"])], px);
    for (let j = 0; j < 3; j++) paintBlocks(g, [B(0.42, 0.28 - j * 0.0, 0.06 - j * 0.012, 0.06 - j * 0.012, 0.12 + j * 0.12, "low")], px); // 석탑
    trees(g, R, ring(R, 4, 0.75).filter(([, y]) => y >= 0.3), 0.14);
  },
  hall(g, R, px) {
    paintBlocks(g, [B(0, -0.12, 0.44, 0.22, 0.7, "civic"), B(0, 0.24, 0.2, 0.08, 0.2, "civic")], px);
    flag(g, -0.5, 0.25, 0.75); flag(g, 0.45, 0.32, 0.65);
  },
  fire(g, R, px) {
    const k = B(0, 0, 0.34, 0.22, 0.42, "fire");
    paintBlocks(g, [B(0.3, -0.24, 0.08, 0.08, 0.95, "fire"), k], px);
    const c = corners(k.x, k.y, k.a, k.b); // three garage doors
    for (let j = 0; j < 3; j++) { const t0 = 0.1 + j * 0.29, t1 = t0 + 0.22, at = (t) => [c.W[0] + (c.S[0] - c.W[0]) * t, c.W[1] + (c.S[1] - c.W[1]) * t], [p, q] = [at(t0), at(t1)];
      g.fillStyle = "rgba(245,240,230,.9)"; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.lineTo(q[0], q[1] - 0.26); g.lineTo(p[0], p[1] - 0.26); g.closePath(); g.fill(); }
  },
  police(g, R, px) {
    paintBlocks(g, [B(0, -0.05, 0.34, 0.22, 0.55, "police")], px);
    for (let j = 0; j < 2; j++) onGround(g, -0.3 + j * 0.25, 0.42, (h) => { h.fillStyle = "#f4f4f4"; h.fillRect(-0.06, -0.03, 0.13, 0.07); h.fillStyle = "#1d4f9c"; h.fillRect(-0.06, 0.0, 0.13, 0.02); });
  },
  park(g, R, px, v) {
    onGround(g, 0, 0, (h) => { h.strokeStyle = "#e6dcc0"; h.lineWidth = 0.07; h.beginPath(); h.moveTo(-0.5, 0.3); h.quadraticCurveTo(0, -0.3, 0.5, 0.2); h.stroke(); });
    if (v === 2) onGround(g, 0.18, 0.18, (h) => { h.fillStyle = "#6aa9d4"; h.beginPath(); h.ellipse(0, 0, 0.22, 0.14, 0.4, 0, Math.PI * 2); h.fill(); });
    trees(g, R, ring(R, 6 + v, 0.6), 0.15);
  },
  playground(g, R, px) {
    onGround(g, 0, 0.05, (h) => { h.fillStyle = "#e8d39a"; h.beginPath(); h.ellipse(0, 0, 0.3, 0.22, 0, 0, Math.PI * 2); h.fill(); });
    paintBlocks(g, [B(-0.05, -0.02, 0.06, 0.06, 0.28, "fire"), B(0.14, 0.08, 0.06, 0.06, 0.2, "box2")], px);
    g.strokeStyle = "#f0b429"; g.lineWidth = 0.05; g.beginPath(); g.moveTo(-0.05, -0.3); g.lineTo(0.18, 0.05); g.stroke(); // 미끄럼틀
    trees(g, R, ring(R, 4, 0.7), 0.13);
  },
  riverpark(g, R, px) {
    onGround(g, 0, 0, (h) => { h.strokeStyle = "#d98d63"; h.lineWidth = 0.05; h.beginPath(); h.moveTo(-0.6, -0.1); h.lineTo(0.6, 0.1); h.stroke(); }); // 자전거길
    trees(g, R, [[-0.4, -0.3], [0.05, -0.35], [0.4, 0.3], [-0.15, 0.35]], 0.13);
  },
  parking(g, R, px) {
    onGround(g, 0, 0, (h) => { h.strokeStyle = "rgba(255,255,255,.75)"; h.lineWidth = 0.015; for (let j = -3; j <= 3; j++) { h.beginPath(); h.moveTo(j * 0.1, -0.3); h.lineTo(j * 0.1, -0.12); h.moveTo(j * 0.1, 0.12); h.lineTo(j * 0.1, 0.3); h.stroke(); } });
    for (let j = 0; j < 7; j++) if (R() < 0.7) car(g, R, (j - 3) * 0.1 * 1 + 0.05 - (j < 4 ? 0.21 : -0.21) * 0.5, (j < 4 ? -0.11 : 0.11) + (j - 3) * 0.05);
  },
  station(g, R, px) {
    onGround(g, 0, 0, (h) => {
      h.fillStyle = "#cfc8b8"; h.fillRect(-0.62, -0.1, 1.24, 0.2); // platform
      h.strokeStyle = "#4a4440"; h.lineWidth = 0.025; for (const y of [-0.18, -0.26, 0.18, 0.26]) { h.beginPath(); h.moveTo(-0.75, y); h.lineTo(0.75, y); h.stroke(); }
    });
    paintBlocks(g, [B(-0.05, -0.04, 0.4, 0.06, 0.2, "station"), B(0.22, 0.36, 0.2, 0.12, 0.34, "station")], px);
  },
  campus(g, R, px) {
    onGround(g, 0.05, 0.12, (h) => { h.fillStyle = "#8fc067"; h.fillRect(-0.22, -0.18, 0.44, 0.36); });
    paintBlocks(g, [B(-0.3, -0.3, 0.22, 0.12, 0.6 + R() * 0.25, "brick"), B(0.3, -0.18, 0.12, 0.22, 0.5 + R() * 0.2, "brick"), B(-0.05, 0.42, 0.24, 0.1, 0.4, "brick")], px);
    trees(g, R, [[-0.45, 0.2], [0.48, 0.3]], 0.13);
  },
  factory(g, R, px) {
    const k = B(-0.05, 0, 0.42, 0.28, 0.34, "factory");
    paintBlocks(g, [k], px);
    const c = corners(k.x, k.y, k.a, k.b); // sawtooth roof lights
    for (let j = 0; j < 4; j++) { const t = (j + 0.5) / 4, x0 = c.W[0] + (c.N[0] - c.W[0]) * t, y0 = c.W[1] + (c.N[1] - c.W[1]) * t - k.h, dx = (c.S[0] - c.W[0]), dy = (c.S[1] - c.W[1]);
      g.fillStyle = "rgba(220,230,236,.9)"; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + dx, y0 + dy); g.lineTo(x0 + dx, y0 + dy - 0.1); g.lineTo(x0, y0 - 0.1); g.closePath(); g.fill(); }
    g.fillStyle = "#9a958c"; g.fillRect(0.38, -0.95, 0.09, 0.9); g.fillStyle = "#c8453a"; g.fillRect(0.38, -0.95, 0.09, 0.1); // chimney
    g.fillStyle = "rgba(235,235,235,.55)"; g.beginPath(); g.arc(0.48, -1.1, 0.1, 0, 7); g.arc(0.62, -1.2, 0.08, 0, 7); g.fill();
  },
  warehouse(g, R, px) {
    paintBlocks(g, [B(-0.05, -0.1, 0.45, 0.28, 0.3, "shed")], px);
    for (let j = 0; j < 3; j++) paintBlocks(g, [B(-0.3 + j * 0.22, 0.42, 0.1, 0.04, 0.08, "box" + ((j * 2) % 6))], px);
  },
  port(g, R, px, v) {
    const boxes = [];
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (R() < 0.8) boxes.push(B(-0.3 + a * 0.22 - b * 0.1, -0.1 + b * 0.16 + a * 0.05, 0.08, 0.04, 0.07 * (1 + ((R() * 3) | 0)), "box" + ((R() * 6) | 0)));
    paintBlocks(g, boxes.sort((p, q) => p.y - q.y), px);
    // a gantry crane
    const x = 0.35 + v * 0.05, y = 0.25;
    g.strokeStyle = v === 1 ? "#2f6fa3" : "#d2452f"; g.lineWidth = 0.04;
    g.beginPath(); g.moveTo(x - 0.12, y); g.lineTo(x - 0.12, y - 1.2); g.moveTo(x + 0.12, y + 0.06); g.lineTo(x + 0.12, y - 1.14); g.moveTo(x - 0.45, y - 1.1); g.lineTo(x + 0.35, y - 1.18); g.stroke();
  },
  plant(g, R, px) {
    // a cooling tower and a striped stack
    const x = -0.15, y = 0.1, w = 0.26, h = 1.0;
    g.fillStyle = "#cfcbc2"; g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x - w * 0.5, y - h * 0.6, x - w * 0.7, y - h); g.lineTo(x + w * 0.7, y - h); g.quadraticCurveTo(x + w * 0.5, y - h * 0.6, x + w, y); g.closePath(); g.fill();
    g.fillStyle = "rgba(0,0,0,.14)"; g.fillRect(x, y - h, w * 0.7, h);
    g.fillStyle = "rgba(240,240,240,.6)"; g.beginPath(); g.arc(x, y - h - 0.1, 0.16, 0, 7); g.arc(x + 0.18, y - h - 0.22, 0.12, 0, 7); g.fill();
    for (let j = 0; j < 6; j++) { g.fillStyle = j % 2 ? "#e9e6e0" : "#c8453a"; g.fillRect(0.35, -1.5 + j * 0.25, 0.08, 0.25); }
  },
  runway(g, R, px) {
    onGround(g, 0, 0, (h) => { h.fillStyle = "#55565a"; h.fillRect(-0.9, -0.14, 1.8, 0.28); h.fillStyle = "#f2f2f2"; for (let j = -4; j <= 4; j++) h.fillRect(j * 0.2 - 0.05, -0.01, 0.1, 0.02); });
  },
  paddy(g, R, px) {
    onGround(g, 0, 0, (h) => {
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { h.fillStyle = ["#7fb64e", "#94c45a", "#8abd55", "#a9c766"][(R() * 4) | 0]; h.fillRect(-0.45 + a * 0.3, -0.45 + b * 0.3, 0.28, 0.28); }
      h.fillStyle = "rgba(200,230,255,.25)"; h.fillRect(-0.45, -0.45, 0.28, 0.28);
    });
  },
  field(g, R, px) {
    onGround(g, 0, 0, (h) => { h.strokeStyle = "rgba(96,124,52,.75)"; h.lineWidth = 0.04; for (let j = -5; j <= 5; j++) { h.beginPath(); h.moveTo(-0.5, j * 0.09); h.lineTo(0.5, j * 0.09); h.stroke(); } });
  },
  greenhouse(g, R, px) { paintBlocks(g, [0, 1, 2].map((j) => B(-0.25 + j * 0.24, -0.2 + j * 0.12, 0.42, 0.07, 0.14, "vinyl")).sort((a, b) => a.y - b.y), px); },
  barn(g, R, px) { paintBlocks(g, [B(-0.05, -0.1, 0.45, 0.14, 0.15, "house", ROOFS[1]), B(0.2, 0.3, 0.3, 0.12, 0.13, "house", ROOFS[1])], px); },
  farmhouse(g, R, px) {
    paintBlocks(g, [B(-0.2, -0.1, 0.16, 0.12, 0.16, "house", ROOFS[(R() * 4) | 0]), B(0.25, 0.15, 0.12, 0.1, 0.13, "house", ROOFS[(R() * 4) | 0])], px);
    onGround(g, -0.15, 0.4, (h) => { h.strokeStyle = "rgba(96,124,52,.7)"; h.lineWidth = 0.035; for (let j = 0; j < 4; j++) { h.beginPath(); h.moveTo(-0.15, j * 0.07 - 0.1); h.lineTo(0.25, j * 0.07 - 0.1); h.stroke(); } });
    trees(g, R, [[0.45, -0.35]], 0.14);
  },
  forest(g, R, px, v) {
    const pts = []; for (let t = 0; t < 60 && pts.length < 8; t++) { const x = (R() * 2 - 1) * 0.66, y = (R() * 2 - 1) * 0.66; if (pts.every(([a, b]) => (a - x) ** 2 + (b - y) ** 2 > 0.09)) pts.push([x, y]); }
    for (const [x, y] of pts.sort((a, b) => a[1] - b[1])) (R() < 0.3 + v * 0.2 ? conifer(g, x, y, 0.2, PINE[(R() * 3) | 0]) : broadleaf(g, x, y, 0.19, LEAF[(R() * 5) | 0]));
  },
  plaza(g, R, px) { onGround(g, 0, 0, (h) => { h.strokeStyle = "rgba(160,140,110,.35)"; h.lineWidth = 0.02; for (let j = -3; j <= 3; j++) { h.beginPath(); h.moveTo(j * 0.14, -0.5); h.lineTo(j * 0.14, 0.5); h.moveTo(-0.5, j * 0.14); h.lineTo(0.5, j * 0.14); h.stroke(); } }); },
};

// ---- what a tile holds ------------------------------------------------------------------------------------------------
const JOBS = (c, k) => (c.jobs && c.jobs_total ? (c.jobs[k] || 0) / c.jobs_total : 0);
export function makeCityTiles({ W, G, ensure, onData, builtUp, level, extras = () => ({}) }) {
  let asked = false, ver = 0;
  const plans = new Map();
  let planCity = null;
  const want = ["jobs", "university", "christian", "buddhist", "heritage", "river", "park"];
  function ask() {
    if (asked) return; asked = true;
    const miss = want.filter((k) => W.has?.(k) && !W.ready?.(k));
    if (miss.length) ensure(miss, "low").then(() => { ver++; plans.clear(); onData(); }, () => {});
  }
  const val = (k, i) => (W[k] ? W[k][i] || 0 : 0);
  const inPark = (i) => (W.park ? W.park[i] >= 0 : false); // (the national park's index, −1 outside one)

  // the things of tile i of city c, for a net of n: [{ lot, kind, v }] over the lot list (null kind = ground only)
  function plan(i, c, n) {
    const key = i * 8 + n;
    let p = plans.get(key);
    if (p) return p;
    const L = lotsOf(n), R = rng((i * 2654435761) ^ (n * 97) ^ 0x5bd1e995), ex = extras(i);
    const pop = val("pop", i), jobs = val("jobs", i), urban = builtUp(i), t = W.terrain[i], m = L.inner.length;
    const k = n * n / 9; // more lots on a finer net: the things that are a share of the tile scale with it
    const fixed = [], spread = [];
    const add = (arr, kind, cnt) => { for (let j = 0; j < cnt; j++) arr.push(kind); };
    // the tile's own things
    if (ex.hall) add(fixed, "hall", 1);
    add(fixed, "station", Math.min(ex.stations || 0, n === 5 ? 2 : 1));
    add(fixed, "runway", ex.airport ? (n === 5 ? 5 : 3) : 0);
    add(fixed, "port", ex.port ? Math.round(3 * k) : 0);
    add(fixed, "plant", ex.power ? 1 : 0);
    add(fixed, "campus", Math.min(val("university", i), 2) * Math.max(1, Math.round(k)));
    add(fixed, "hanok", Math.min(val("heritage", i) > 0 ? 1 : 0, 1));
    add(spread, "church", Math.min(val("christian", i), n === 5 ? 3 : 1));
    add(spread, "temple", Math.min(val("buddhist", i), 1));
    if (ex.keep) { /* a landmark stands here (landmarks.js): only paving and greenery round it */ }
    else if (urban) {
      const kids = (c.young_share || 0.11) / 0.11, hosp = (c.hospital_per10k || 12) / 12;
      add(spread, "school", Math.min(round(R, (pop / 9000) * kids), Math.ceil(m * 0.18)));
      add(spread, "hospital", Math.min(round(R, (pop / 45000) * hosp), Math.ceil(m * 0.08)));
      add(spread, "fire", R() < pop / 90000 ? 1 : 0);
      add(spread, "police", R() < pop / 70000 ? 1 : 0);
      add(spread, "market", R() < pop / 60000 * ((c.restaurant_per10k || 100) / 100) ? 1 : 0);
      add(spread, "park", round(R, pop / 20000 * k) + (inPark(i) ? Math.round(2 * k) : 0));
      add(spread, "riverpark", val("river", i) ? Math.round(2 * k) : 0);
      add(spread, "playground", round(R, pop / 30000 * k));
      add(spread, "parking", round(R, jobs / 50000 * k));
      add(spread, "office", round(R, jobs * (JOBS(c, "정보통신업") + JOBS(c, "금융 및 보험업") + JOBS(c, "전문과학기술서비스업") + JOBS(c, "사업시설관리 사업지원 및 임대 서비스업")) / 9000));
      add(spread, "shops", round(R, jobs * (JOBS(c, "도매 및 소매업") + JOBS(c, "숙박 및 음식점업")) / 9000) + (R() < 0.5 ? 1 : 0));
      add(spread, "factory", round(R, jobs * JOBS(c, "제조업") / 3500));
      add(spread, "warehouse", round(R, jobs * JOBS(c, "운수 및 창고업") / 7000));
    } else if (t === 4 || t === 5 || W.feature[i] === 1 || inPark(i)) { // hills, mountains, woods
      add(spread, "farmhouse", Math.min(round(R, pop / 400), 2));
    } else { // farmland
      add(spread, "farmhouse", Math.min(round(R, pop / 250), Math.ceil(m * 0.3)));
      add(spread, "barn", round(R, 0.4 * k));
      add(spread, "greenhouse", round(R, ((c.farm_hh_share || 0) > 0.05 ? 1.2 : 0.4) * k));
      add(spread, "factory", round(R, jobs * JOBS(c, "제조업") / 3000));
      add(spread, "warehouse", round(R, jobs * JOBS(c, "운수 및 창고업") / 5000));
    }
    // the rest of the lots: homes in the city's own mix (by the tile's density), fields or woods outside it
    const lvl = urban ? level(i) : 0;
    const fill = [];
    if (ex.keep) { spread.length = 0; fill.push(["plaza", 0.45], ["park", 0.55]); }
    else if (urban) {
      const apt = (c.apt_share ?? 0.5) * (lvl >= 2 ? 1 : 0.3), villa = (c.row_house_share ?? 0.15) * (lvl >= 1 ? 1.2 : 0.6), house = (c.detached_share ?? 0.3) * (lvl >= 5 ? 0.25 : 1);
      const tower = lvl >= 6 ? 0.22 : lvl >= 4 ? 0.06 : 0, shops = 0.1;
      fill.push(["apt", apt], ["villa", villa], ["house", house], ["tower", tower], ["shops", shops]);
    } else { // the city's own land use (임야 : 농지), leaning to woods on hills and forest tiles and to fields on the flat
      const wooded = t === 4 || t === 5 || W.feature[i] === 1 || inPark(i);
      const woods = (c.land_forest ?? 0.4) * (wooded ? 2.2 : 0.35), farm = (c.land_farm ?? 0.3) * (wooded ? 0.5 : 1.6);
      const paddy = c.farmland_ha ? Math.min(0.9, (c.paddy_ha || 0) / c.farmland_ha) : 0.5;
      fill.push(["forest", woods], ["paddy", farm * paddy], ["field", farm * (1 - paddy)]);
    }
    const tot = fill.reduce((a, [, w]) => a + w, 0) || 1;
    const pick = () => { let x = R() * tot; for (const [kd, w] of fill) if ((x -= w) <= 0) return kd; return fill[0][0]; };
    // lots: the fixed things nearest the middle, the rest shuffled
    const free = L.inner.slice(), out = [];
    for (const kd of fixed) { if (!free.length) break; out.push({ lot: free.shift(), kind: kd, v: (R() * VARIANTS) | 0 }); }
    for (let j = free.length - 1; j > 0; j--) { const q = (R() * (j + 1)) | 0; [free[j], free[q]] = [free[q], free[j]]; }
    const cap = Math.ceil(free.length * (urban ? 0.6 : 0.7));
    for (const kd of spread.slice(0, cap)) { if (!free.length) break; out.push({ lot: free.shift(), kind: kd, v: (R() * VARIANTS) | 0 }); }
    for (const lot of free) out.push({ lot, kind: pick(), v: (R() * VARIANTS) | 0 });
    // the slivers at the tile's edge: pavement in the city, the fields' or woods' ground outside it
    const main = fill.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
    for (const lot of L.lots) if (!lot.inner) out.push({ lot, kind: urban ? (R() < 0.3 ? "park" : "plaza") : main === "forest" ? "forest" : "field", v: 0, edge: true });
    plans.set(key, (p = { urban, items: out }));
    return p;
  }

  // sprites per zoom bucket
  let zb = -1, sprites = new Map();
  const cache = new Map();
  function sprite(kind, v, px) {
    const key = kind + v;
    let sp = sprites.get(key);
    if (sp) return sp;
    const top = TOPS[kind] || 1.3, cv = document.createElement("canvas");
    cv.width = Math.ceil((2 + 2 * PAD) * px); cv.height = Math.ceil((top + 1 + PAD) * px);
    const g = cv.getContext("2d");
    g.setTransform(px, 0, 0, px, (1 + PAD) * px, top * px);
    PAINT[kind](g, rng(kind.length * 131 + v * 17 + kind.charCodeAt(0)), px, v);
    sprites.set(key, (sp = { cv, w: cv.width / px, h: cv.height / px, top }));
    return sp;
  }

  // draw the city's tiles in cells (ctx in world units); returns the set of cells drawn, or null when too far out
  function draw(ctx, cells, { s, dpr, city }) {
    const n = levelOf(s);
    if (!n || !city) return null;
    ask();
    if (planCity !== city) { planCity = city; plans.clear(); }
    const L = lotsOf(n), r = L.r;
    const wantPx = Math.min(MAXPX, (s / n) * dpr), b = Math.round(Math.log2(wantPx) * 2);
    if (b !== zb) { zb = b; sprites = cache.get(b) || new Map(); cache.delete(b); cache.set(b, sprites); if (cache.size > 4) cache.delete(cache.keys().next().value); }
    const px = Math.min(MAXPX, 2 ** (b / 2));
    const streets = new Path2D(), grounds = new Map(), flats = [], raised = [];
    for (const i of cells) {
      const x = G.cx[i], y = G.cy[i], p = plan(i, city, n);
      if (p.urban) { streets.moveTo(x + HEX[0][0], y + HEX[0][1]); for (let j = 1; j < 6; j++) streets.lineTo(x + HEX[j][0], y + HEX[j][1]); streets.closePath(); }
      const shrink = p.urban ? URBAN_GAP : RURAL_GAP;
      for (const it of p.items) {
        const col = KINDS[it.kind].ground;
        let path = grounds.get(col); if (!path) grounds.set(col, (path = new Path2D()));
        const { poly, cx, cy } = it.lot;
        for (let j = 0; j < poly.length; j++) { const px_ = x + cx + (poly[j][0] - cx) * shrink, py = y + cy + (poly[j][1] - cy) * shrink; j ? path.lineTo(px_, py) : path.moveTo(px_, py); }
        path.closePath();
        if (it.edge) continue;
        (KINDS[it.kind].flat ? flats : raised).push([x + it.lot.x, y + it.lot.y, it.kind, it.v]);
      }
    }
    ctx.fillStyle = ASPHALT; ctx.fill(streets);
    for (const [col, path] of grounds) { ctx.fillStyle = col; ctx.fill(path); }
    // the centre lines of the wider streets (the tiles' own edges)
    ctx.strokeStyle = "rgba(240,220,150,.45)"; ctx.lineWidth = Math.max(0.6, s * 0.006) / s; ctx.setLineDash([3 / s, 3 / s]); ctx.stroke(streets); ctx.setLineDash([]);
    raised.sort((a, b) => a[1] - b[1]);
    for (const [x, y, kind, v] of flats.concat(raised)) {
      const sp = sprite(kind, v, px);
      ctx.drawImage(sp.cv, x - (1 + PAD) * r, y - sp.top * r, sp.w * r, sp.h * r);
    }
    return new Set(cells);
  }

  // what tile i holds, counted by kind, in the words of the tooltip ("아파트 4 · 학교 1 …"); null outside the mode
  function describe(i, city, s) {
    const n = levelOf(s) || 3;
    if (!city) return null;
    const cnt = new Map();
    for (const it of plan(i, city, n).items) if (!it.edge && it.kind !== "plaza") cnt.set(it.kind, (cnt.get(it.kind) || 0) + 1);
    return [...cnt].sort((a, b) => b[1] - a[1]).map(([kd, c]) => `${KINDS[kd].name} ${c}`).join(" · ");
  }
  return { draw, describe, plan, levelOf, get ver() { return ver; } };
}
