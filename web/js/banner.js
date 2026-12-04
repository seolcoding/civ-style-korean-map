// City banners on the map (the Civ-style name plate with its size chip), shared by the first paint (boot.js) and the
// app's own layout (layoutBanners in app.js), so the plates do not change shape when the app takes over.
import { inkOn } from "./palettes.js";

export const citySize = (pop) => Math.max(1, Math.floor(Math.log2(pop / 1000)) + 1);
export const bannerLabel = (c) => (c.short || c.name).replace(/특별시|광역시|특별자치시/, "");
export const bannerFonts = (big) => ({ name: `${big ? 700 : 600} ${big ? 13 : 11.5}px "Gowun Batang", serif`, fig: `700 ${big ? 11.5 : 10.5}px Pretendard Variable, sans-serif` });

// zoomed out, the 자치구 of one metro share a single banner ("서울", "부산") on the member nearest the group's centroid
export function makeMetros(cities, G) {
  const metros = {};
  for (const c of cities) if (c.metro) {
    const m = (metros[c.metro] ||= { id: "metro:" + c.metro, name: c.metro, short: c.metro, province: c.province, population: 0, centre: c.centre, top: 0, isMetro: true, members: [] });
    m.population += c.population; m.members.push(c);
    if (c.population > m.top) { m.top = c.population; }
  }
  for (const m of Object.values(metros)) {
    const mx = m.members.reduce((a, c) => a + G.cx[c.centre], 0) / m.members.length, my = m.members.reduce((a, c) => a + G.cy[c.centre], 0) / m.members.length;
    m.centre = m.members.reduce((best, c) => ((G.cx[c.centre] - mx) ** 2 + (G.cy[c.centre] - my) ** 2 < (G.cx[best.centre] - mx) ** 2 + (G.cy[best.centre] - my) ** 2 ? c : best)).centre;
  }
  return metros;
}

// 해양수도 부산 (busan.js): its plate, as one metro or as the 시도, carries a gold "해양수도" tab with an anchor and a
// wave along its foot
export const bannerTag = (c, unitP) => ((unitP ? c?.id === "26" : c?.isMetro && c.name === "부산") ? "해양수도" : "");
const TAG_FONT = `700 9.5px Pretendard Variable, sans-serif`;

// size of a plate: the figure chip, then the name (then the tag, if any)
export function measureBanner(ctx, label, fig, big, tag = "") {
  const f = bannerFonts(big);
  ctx.font = f.name; const tw = ctx.measureText(label).width;
  ctx.font = f.fig; const sizeW = Math.max(18, Math.ceil(ctx.measureText(fig).width) + 9), h = big ? 20 : 17;
  let tagW = 0;
  if (tag) { ctx.font = TAG_FONT; tagW = Math.ceil(ctx.measureText(tag).width) + 17; }
  return { tw, sizeW, h, w: tw + sizeW + 12 + (tagW ? tagW + 3 : 0), tagW, tag };
}

// the plate itself: dark body, the province colour under the figure, the name (nacre when it is the open place)
export function paintBanner(ctx, { bx, by, w, h, sizeW, big, fig, label, pc, on, tag, tagW }) {
  const f = bannerFonts(big);
  ctx.fillStyle = tag ? "rgba(14,28,44,.94)" : "rgba(20,17,12,.88)";
  ctx.beginPath(); ctx.roundRect(bx, by, w, h, 4); ctx.fill();
  if (tag) paintTag(ctx, { bx, by, w, h, tag, tagW });
  ctx.fillStyle = pc; ctx.beginPath(); ctx.roundRect(bx, by, sizeW, h, 4); ctx.fill(); ctx.fillRect(bx + sizeW - 4, by, 4, h);
  ctx.fillStyle = inkOn(pc); ctx.font = f.fig; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(fig, bx + sizeW / 2, by + h / 2 + 0.5);
  ctx.font = f.name; ctx.textAlign = "left";
  ctx.fillStyle = on ? "#9fd3c7" : "#f2ead8";
  ctx.fillText(label, bx + sizeW + 6, by + h / 2 + 1);
}
function paintTag(ctx, { bx, by, w, h, tag, tagW }) {
  ctx.save();
  ctx.beginPath(); ctx.roundRect(bx, by, w, h, 4); ctx.clip();
  ctx.strokeStyle = "rgba(95,180,217,.75)"; ctx.lineWidth = 1.2; ctx.beginPath(); // a wave along the foot
  for (let x = bx; x < bx + w; x += 6) { ctx.moveTo(x, by + h - 1.6); ctx.quadraticCurveTo(x + 1.5, by + h - 3.6, x + 3, by + h - 1.6); ctx.quadraticCurveTo(x + 4.5, by + h + 0.4, x + 6, by + h - 1.6); }
  ctx.stroke(); ctx.restore();
  ctx.strokeStyle = "#e6b85c"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.roundRect(bx + 0.6, by + 0.6, w - 1.2, h - 1.2, 3.5); ctx.stroke();
  const tx = bx + w - tagW - 3, ty = by + 3, th = h - 6;
  ctx.fillStyle = "#e6b85c"; ctx.beginPath(); ctx.roundRect(tx, ty, tagW, th, th / 2); ctx.fill();
  // the anchor
  const ax = tx + 7, ay = ty + th / 2, r = Math.min(4, th * 0.36);
  ctx.strokeStyle = "#14243a"; ctx.lineWidth = 1.2; ctx.lineCap = "round"; ctx.beginPath();
  ctx.moveTo(ax, ay - r); ctx.lineTo(ax, ay + r); ctx.moveTo(ax - r * 0.6, ay - r * 0.35); ctx.lineTo(ax + r * 0.6, ay - r * 0.35);
  ctx.moveTo(ax - r, ay + r * 0.2); ctx.quadraticCurveTo(ax, ay + r * 1.5, ax + r, ay + r * 0.2); ctx.stroke();
  ctx.fillStyle = "#14243a"; ctx.font = TAG_FONT; ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.fillText(tag, tx + 13, ay + 0.5);
}
// pin on the centre hex
export function paintPin(ctx, x, y, zs, pc) {
  ctx.fillStyle = pc; ctx.beginPath(); ctx.arc(x, y, Math.min(5, Math.max(2.5, zs * 0.28)), 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(20,17,12,.9)"; ctx.lineWidth = 1.2; ctx.stroke();
}

// ---- the yields row under an expanded banner (the open city, the largest cities when zoomed in) ----
// Five Civ yields from city.yields, each a stroked Lucide glyph in its yield colour and a compact figure.
export const YIELD_KEYS = ["food", "production", "gold", "science", "culture"];
const ROW_FONT = `600 10.5px Pretendard Variable, sans-serif`, GROW_FONT = `700 9.5px Pretendard Variable, sans-serif`;
const ROW_H = 16, ICON = 11;
// 억원 → 95조 / 4,560억; people and ha → 31.9만 / 2.5천 / 38
export function compactYield(k, v) {
  if (v == null || Number.isNaN(v)) return "–";
  if (k === "gold") return v >= 1e4 ? (v / 1e4).toFixed(v >= 1e5 ? 0 : 1).replace(/\.0$/, "") + "조" : Math.round(v).toLocaleString("ko-KR") + "억";
  if (v >= 1e4) return (v / 1e4).toFixed(v >= 1e5 ? 0 : 1).replace(/\.0$/, "") + "만";
  if (v >= 1e3) return (v / 1e3).toFixed(1).replace(/\.0$/, "") + "천";
  return String(Math.round(v));
}
// lucide markup (path / circle only) → one Path2D per icon
const paths = new Map();
function iconPath(svg) {
  if (typeof Path2D !== "function" || !svg) return null;
  let p = paths.get(svg);
  if (p) return p;
  const d = [];
  for (const m of svg.matchAll(/<(path|circle)\b([^>]*)>/g)) {
    const at = (n) => (m[2].match(new RegExp(`\\b${n}="([^"]*)"`)) || [])[1];
    if (m[1] === "path") d.push(at("d"));
    else { const cx = +at("cx"), cy = +at("cy"), r = +at("r"); d.push(`M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`); }
  }
  paths.set(svg, (p = new Path2D(d.join(" "))));
  return p;
}
// width and height of the row for city c: items = [{k, text, w}]
export function measureYields(ctx, c) {
  ctx.font = ROW_FONT;
  const items = YIELD_KEYS.map((k) => { const text = compactYield(k, c.yields?.[k]); return { k, text, w: ICON + 2 + Math.ceil(ctx.measureText(text).width) }; });
  return { items, w: items.reduce((a, it) => a + it.w, 0) + 7 * (items.length - 1) + 10, h: ROW_H };
}
export function paintYields(ctx, row, { bx, by, w, yields, icons }) {
  ctx.fillStyle = "rgba(20,17,12,.8)"; ctx.beginPath(); ctx.roundRect(bx, by, w, row.h, [0, 0, 4, 4]); ctx.fill();
  ctx.fillStyle = "rgba(242,234,216,.12)"; ctx.fillRect(bx + 4, by, w - 8, 1); // seam under the name
  let x = bx + 5 + (w - row.w) / 2;
  const cy = by + row.h / 2 + 0.5;
  ctx.font = ROW_FONT; ctx.textAlign = "left"; ctx.textBaseline = "middle";
  for (const it of row.items) {
    const p = iconPath(icons[it.k]), col = yields[it.k].color;
    if (p) { ctx.save(); ctx.translate(x, cy - ICON / 2); ctx.scale(ICON / 24, ICON / 24); ctx.strokeStyle = col; ctx.lineWidth = 2.4; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke(p); ctx.restore(); }
    else { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x + ICON / 2, cy, 3.5, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = "#f2ead8"; ctx.fillText(it.text, x + ICON + 2, cy + 0.5);
    x += it.w + 7;
  }
}
// population change over ten years on the name row: a small triangle and the percentage
export function measureGrowth(ctx, ch) {
  if (ch == null || Number.isNaN(ch)) return null;
  const text = Math.abs(ch * 100).toFixed(Math.abs(ch) < 0.1 ? 1 : 0) + "%";
  ctx.font = GROW_FONT;
  return { up: ch >= 0, text, w: 9 + Math.ceil(ctx.measureText(text).width) + 6 };
}
export function paintGrowth(ctx, g, { x, cy, up, down }) {
  const col = g.up ? up : down;
  ctx.fillStyle = col; ctx.beginPath();
  if (g.up) { ctx.moveTo(x, cy + 3); ctx.lineTo(x + 7, cy + 3); ctx.lineTo(x + 3.5, cy - 3.5); }
  else { ctx.moveTo(x, cy - 3); ctx.lineTo(x + 7, cy - 3); ctx.lineTo(x + 3.5, cy + 3.5); }
  ctx.closePath(); ctx.fill();
  ctx.font = GROW_FONT; ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillText(g.text, x + 9, cy + 0.5);
}
