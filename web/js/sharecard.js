// "우리 동네 전국 N위" card: a designed PNG for one city (9:16 story or 4:5 feed) — name, 칭호, the rank on the active
// lens, the city's best-ranked figures, a small map of the city in the current lens colours and the source line.
import { downloadCanvas } from "./share.js";
import { UI as C, YIELD_COLORS, NA } from "./palettes.js";
import { SQ3 } from "./world.js";
import { SITE } from "./site.js";

import { CARD_FORMATS } from "./formats.js";
export { CARD_FORMATS };
const UI = '"Pretendard Variable", Pretendard, system-ui, sans-serif', TITLE = '"Gowun Batang", "Nanum Myeongjo", serif';

// card = { name, province, title, color, hero: { label, value, rank, total, note }, stats: [{ label, value, rank }], drawMap(g, x, y, w, h), lens, credit, file }
export async function saveCityCard(card, format = "9:16") {
  try { await Promise.all([document.fonts.load(`700 40px ${TITLE}`), document.fonts.load(`700 40px ${UI}`)]); } catch { /* system fonts */ }
  const F = CARD_FORMATS[format] || CARD_FORMATS["9:16"], tall = F.h / F.w > 1.5;
  const u = F.w / 360, U = (v) => Math.round(v * u), HH = F.h / u; // layout in 360-wide units
  const out = document.createElement("canvas");
  out.width = F.w; out.height = F.h;
  const g = out.getContext("2d");
  const font = (wt, px, fam = UI) => `${wt} ${U(px)}px ${fam}`;
  const text = (s, x, y, f, fill, align = "left", max) => { g.font = f; g.fillStyle = fill; g.textAlign = align; g.fillText(s, U(x), U(y), max ? U(max) : undefined); };
  // flat lacquer ground; the province colour appears once, as the hexagon beside the province name
  g.fillStyle = C.lacquer; g.fillRect(0, 0, F.w, F.h);
  g.textBaseline = "alphabetic";
  // brand
  const hex = (cx, cy, r, fill) => { g.beginPath(); for (let i = 0; i < 6; i++) { const a = (Math.PI / 3) * i + Math.PI / 6; g.lineTo(U(cx) + Math.cos(a) * U(r), U(cy) + Math.sin(a) * U(r)); } g.closePath(); g.fillStyle = fill; g.fill(); };
  hex(35, 33, 9, C.sealRing); hex(35, 33, 5.5, C.seal);
  text(SITE.name, 50, 38.5, font(700, 15, TITLE), C.pearl);
  const d = new Date();
  text(`${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`, 336, 38, font(400, 11), C.pearlDim, "right");
  // city
  let y = tall ? 104 : 92;
  let size = 44; g.font = font(700, size, TITLE);
  while (size > 24 && g.measureText(card.name).width > U(308)) { size -= 2; g.font = font(700, size, TITLE); }
  text(card.name, 26, y, font(700, size, TITLE), C.pearl);
  y += 22; hex(33, y - 4.5, 6, card.color);
  text(card.province + (card.title ? `  ·  ${card.title}` : ""), 45, y, font(500, 14), C.pearlDim, "left", 289);
  // hero: rank on the active lens
  y += tall ? 44 : 34;
  const H = card.hero, heroW = tall ? 308 : 168;
  text(H.label, 27, y, font(600, 14), C.nacre, "left", heroW);
  y += tall ? 62 : 54;
  if (H.rank) {
    text("전국", 27, y - (tall ? 4 : 3), font(600, tall ? 22 : 18), C.pearl);
    g.font = font(800, tall ? 68 : 56); const nx = 27 + (tall ? 46 : 38), nw = g.measureText(String(H.rank)).width / u;
    text(String(H.rank), nx, y, font(800, tall ? 68 : 56), YIELD_COLORS.gold);
    text("위", nx + nw + 4, y - (tall ? 4 : 3), font(600, tall ? 22 : 18), C.pearl);
  } else text(H.value, 27, y - 6, font(800, tall ? 48 : 40), YIELD_COLORS.gold, "left", heroW);
  y += tall ? 26 : 22;
  text(H.rank ? `${H.value}  ·  ${H.total}곳 중` : H.note || "", 27, y, font(500, 13.5), C.pearlDim, "left", heroW);
  // map of the city
  const mp = tall ? { x: 26, y: y + 22, w: 308, h: HH - (y + 22) - 196 } : { x: 204, y: 128, w: 130, h: 130 };
  g.save(); g.beginPath(); g.roundRect(U(mp.x), U(mp.y), U(mp.w), U(mp.h), U(10)); g.clip();
  g.fillStyle = C.seaDeep; g.fillRect(U(mp.x), U(mp.y), U(mp.w), U(mp.h));
  card.drawMap(g, U(mp.x), U(mp.y), U(mp.w), U(mp.h));
  g.restore();
  g.strokeStyle = C.lacquer3; g.lineWidth = Math.max(1, u); g.beginPath(); g.roundRect(U(mp.x), U(mp.y), U(mp.w), U(mp.h), U(10)); g.stroke();
  if (tall) text(`지도 색: ${card.lens}`, mp.x + 10, mp.y + mp.h - 10, font(500, 11), C.pearl);
  // headline figures, two per row
  const sy = tall ? mp.y + mp.h + 34 : 290;
  card.stats.slice(0, 4).forEach((s, k) => {
    const cx = 27 + (k % 2) * 158, cy = sy + Math.floor(k / 2) * (tall ? 62 : 64);
    text(s.label, cx, cy, font(500, 12), C.pearlDim, "left", 146);
    text(s.value, cx, cy + 23, font(700, 19), C.pearl, "left", 146);
    if (s.rank) text(`전국 ${s.rank}위${card.of ? ` / ${card.of}` : ""}`, cx, cy + 40, font(600, 12), C.nacre);
  });
  // footer
  g.fillStyle = C.lacquer3; g.fillRect(U(26), U(HH - 44), U(308), Math.max(1, Math.round(u * 0.8)));
  text(card.credit ? `자료: ${card.credit}` : "자료: 공공데이터", 27, HH - 24, font(400, 11), C.pearlDim, "left", 306);
  return downloadCanvas(out, card.file);
}

// the city's hexes in the lens colours (fills: per-cell colour), with a dimmed ring of neighbours, in the box x,y,w,h
export function drawCityHexes(g, { G, W, cells, fills }, x, y, w, h) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const i of cells) { x0 = Math.min(x0, G.cx[i]); x1 = Math.max(x1, G.cx[i]); y0 = Math.min(y0, G.cy[i]); y1 = Math.max(y1, G.cy[i]); }
  const s = Math.min(w / (x1 - x0 + 8), h / (y1 - y0 + 8)), ox = x + w / 2 - ((x0 + x1) / 2) * s, oy = y + h / 2 - ((y0 + y1) / 2) * s;
  const mine = new Set(cells), k = G.corners, grow = 1 + 0.6 / s;
  const r0 = Math.max(0, Math.floor((y - oy) / s / 1.5) - 1), r1 = Math.min(W.rows - 1, Math.ceil((y + h - oy) / s / 1.5) + 1);
  const c0 = Math.max(0, Math.floor((x - ox) / s / SQ3) - 1), c1 = Math.min(W.cols - 1, Math.ceil((x + w - ox) / s / SQ3) + 1);
  for (let r = r0; r <= r1; r++) for (let q = c0; q <= c1; q++) {
    const i = r * W.cols + q;
    if (W.owner[i] < 0 && W.terrain[i] === 0) continue;
    g.beginPath();
    for (let j = 0; j < 6; j++) g.lineTo(ox + (G.cx[i] + k[j][0] * grow) * s, oy + (G.cy[i] + k[j][1] * grow) * s);
    g.closePath(); g.fillStyle = fills[i] === NA.key ? NA.fill : fills[i]; g.globalAlpha = mine.has(i) || W.owner[i] < 0 ? 1 : 0.42; g.fill();
  }
  g.globalAlpha = 1; g.beginPath();
  const e = G.outline(cells, (j) => mine.has(j));
  for (let j = 0; j < e.length; j += 4) { g.moveTo(ox + e[j] * s, oy + e[j + 1] * s); g.lineTo(ox + e[j + 2] * s, oy + e[j + 3] * s); }
  g.lineCap = "round"; g.strokeStyle = "rgba(20,17,12,.85)"; g.lineWidth = Math.max(3, w / 90); g.stroke();
  g.strokeStyle = C.pearl; g.lineWidth = Math.max(1.5, w / 180); g.stroke();
}
