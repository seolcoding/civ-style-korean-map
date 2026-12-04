// Markers drawn the way Korean road signs draw them (국토교통부 「도로표지규칙」): the 고속국도 route-number shield
// (방패 모양, 빨간 머리띠와 파란 몸통, 흰 숫자) on the expressways, and the brown 관광지·문화유산 안내 plate (갈색 바탕,
// 흰 테, 흰 그림) for heritage sites and national parks. Shapes and colours follow the rule's conventions; the
// pictograms are this project's own drawings (glyphs.js), not copies of the official artwork.
import { drawGlyph } from "./glyphs.js";

export const SIGN = { brown: "#6e4228", brownEdge: "#2a170c", red: "#c8102e", blue: "#0b4ea2", white: "#ffffff" };

// rounded-rect path
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// a brown 관광지 안내 plate, `size` px across, with a white glyph
export function brownPlate(ctx, glyph, x, y, size) {
  const h = size / 2, r = size * 0.18;
  ctx.save();
  rr(ctx, x - h, y - h, size, size, r); ctx.fillStyle = SIGN.brown; ctx.fill();
  ctx.lineWidth = 1; ctx.strokeStyle = SIGN.brownEdge; ctx.stroke();
  const i = Math.max(1.2, size * 0.09);
  rr(ctx, x - h + i, y - h + i, size - 2 * i, size - 2 * i, r * 0.7); ctx.lineWidth = Math.max(0.8, size * 0.06); ctx.strokeStyle = SIGN.white; ctx.stroke();
  ctx.restore();
  drawGlyph(ctx, glyph, x, y, size * 0.62, SIGN.white, 2.4);
}

// the same plate as inline SVG for tooltips and panels
export const brownPlateSvg = (path, size = 22) =>
  `<svg class="ico" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><rect x=".5" y=".5" width="23" height="23" rx="4.5" fill="${SIGN.brown}" stroke="${SIGN.brownEdge}"/><rect x="2.4" y="2.4" width="19.2" height="19.2" rx="3.2" fill="none" stroke="#fff" stroke-width="1.3"/><g transform="translate(4.6 4.6) scale(.617)" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></g></svg>`;

// 고속국도 노선번호 표지: a shield, red band on top, blue body, the number in white
function shieldPath(ctx, x, y, w, h) {
  const l = x - w / 2, t = y - h / 2;
  ctx.beginPath();
  ctx.moveTo(l, t + h * 0.1);
  ctx.quadraticCurveTo(l + w * 0.25, t + h * 0.02, l + w / 2, t - h * 0.02);
  ctx.quadraticCurveTo(l + w * 0.75, t + h * 0.02, l + w, t + h * 0.1);
  ctx.lineTo(l + w, t + h * 0.55);
  ctx.quadraticCurveTo(l + w, t + h * 0.88, l + w / 2, t + h);
  ctx.quadraticCurveTo(l, t + h * 0.88, l, t + h * 0.55);
  ctx.closePath();
}
export function routeShield(ctx, n, x, y, h) {
  const txt = String(n), w = h * (txt.length > 2 ? 1.2 : 0.95);
  ctx.save();
  shieldPath(ctx, x, y, w + 2, h + 2); ctx.fillStyle = "rgba(10,10,12,.55)"; ctx.fill(); // casing so it reads on any tile
  shieldPath(ctx, x, y, w, h); ctx.fillStyle = SIGN.white; ctx.fill();
  ctx.save(); shieldPath(ctx, x, y, w - 2, h - 2); ctx.clip();
  ctx.fillStyle = SIGN.blue; ctx.fillRect(x - w, y - h / 2 + h * 0.27, w * 2, h);
  ctx.fillStyle = SIGN.red; ctx.fillRect(x - w, y - h, w * 2, h / 2 + h * 0.22);
  ctx.restore();
  ctx.fillStyle = SIGN.white; ctx.font = `800 ${Math.round(h * 0.5)}px "Pretendard Variable", system-ui, sans-serif`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(txt, x, y + h * 0.16);
  ctx.restore();
}

// expressway shields (data/road_shields.json), each claiming its box in the overlay placer; returns hit records
export function drawShields(ctx, doc, { toScreen, vw, vh, zs, placer }) {
  const hits = [];
  if (!doc?.shields || zs < 5) return hits;
  const h = zs >= 12 ? 22 : 18;
  const w = h * 0.95;
  for (const sh of doc.shields) {
    // the first free spot along its road (road_shields.py lists them nearest first)
    for (const [wx, wy] of sh.at) {
      const [x, y] = toScreen(wx, wy);
      if (x < 0 || y < 0 || x > vw || y > vh) continue;
      if (!placer.tryPlace([x - w / 2, y - h / 2, x + w / 2, y + h / 2], "shield", sh.name)) continue;
      routeShield(ctx, sh.n, x, y, h);
      hits.push({ x, y, r: h / 2, shield: sh });
      break;
    }
  }
  return hits;
}

export const shieldTip = (sh) => `<div class="t-head">${sh.name}</div><div class="t-sub">고속국도 제${sh.n}호선</div>`;
