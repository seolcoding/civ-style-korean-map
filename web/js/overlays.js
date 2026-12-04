// What is drawn over the tiles in screen space, each claiming its place in one per-frame registry (the placer): wonder
// badges, names of seas and islands, facility badges. app.js lays out the city banners with the same placer.
import { drawSprite } from "./sprites.js";
import { POWER_COLORS, FAC_COLORS, inkOn } from "./palettes.js";

export const POWER = Object.fromEntries(Object.entries({ nuclear: ["원", "원자력"], coal: ["탄", "석탄"], gas: ["가", "가스"], hydro: ["수", "수력"], oil: ["유", "석유"], wind: ["풍", "풍력"], solar: ["양", "태양광"], other: ["전", "기타"] })
  .map(([k, [ch, label]]) => [k, [ch, POWER_COLORS[k], label]]));
export const FAC = Object.fromEntries(Object.entries({ university: ["대", "대학"], airport: ["공", "공항"], port: ["항", "항만"], station: ["역", "KTX역"] }).map(([k, [ch, label]]) => [k, [ch, FAC_COLORS[k], label]]));
// facilities by the cell they sit on
export function indexFacilities(facilities) { const m = new Map(); for (const f of facilities) { let a = m.get(f.cell); if (!a) m.set(f.cell, (a = [])); a.push(f); } return m; }

// ---- one screen-space registry per frame: a box is placed only where nothing placed before it sits ----
// `boxes` lists what was placed as { kind, name, box: [x0, y0, x1, y1], priority }; `raw` is every taken rectangle,
// the floating panels included (the form logos.js takes as `avoid`). tryPlace(box, kind, name) claims a free box.
export const PRIO = { ui: 0, wonder: 1, selected: 2, banner: 3, pin: 3, label: 4, landmark: 5, site: 5, facility: 6, shield: 6, logo: 7, neighbor: 8 };
export function makePlacer(ui = [], vw = 0, vh = 0) {
  const raw = ui.slice(), boxes = [];
  const free = (b) => !raw.some((p) => !(b[2] < p[0] || b[0] > p[2] || b[3] < p[1] || b[1] > p[3]));
  const add = (b, kind, name = "") => { raw.push(b); boxes.push({ kind, name, box: b, priority: PRIO[kind] }); return true; };
  // a name cut in half by the map's edge (under the top bar, off the side) is worse than no name
  const cut = (b, kind) => (kind === "banner" || kind === "selected" || kind === "label") && b[2] > 0 && b[0] < vw && b[3] > 0 && b[1] < vh && b[1] < 0;
  return { boxes, raw, free, add, tryPlace: (b, kind, name) => !cut(b, kind) && free(b) && add(b, kind, name) };
}

// wonders hold their tiles before any banner is laid out; returns the spots they took
export function claimWonders(wonders, { toScreen, G, vw, vh, placer, r, nudge = false }) {
  const wonderSpots = [];
  for (const w of wonders) {
    const [x, y] = toScreen(G.cx[w.cell], G.cy[w.cell]);
    if (x < -60 || y < -30 || x > vw + 60 || y > vh + 30) continue;
    // zoomed out (small icons) a site whose spot a big city's banner holds may sit just beside it: a few pixels there
    // are a few kilometres, and the icon still says "this is where it is"
    const nudges = nudge ? [[0, 0], [r * 2.7, 0], [-r * 2.7, 0], [0, r * 3.1], [0, -r * 3.1], [r * 2.7, r * 3.1], [-r * 2.7, r * 3.1]] : [[0, 0]];
    for (const [dx, dy] of nudges) {
      const X = x + dx, Y = y + dy;
      if (dx || dy) { if (X < 0 || Y < 0 || X > vw || Y > vh) continue; }
      if (placer.tryPlace([X - r * 1.3, Y - r * 1.6, X + r * 1.3, Y + r * 1.4], "wonder", w.name)) { wonderSpots.push({ w, x: X, y: Y, r }); break; }
    }
  }
  return wonderSpots;
}

// 독도 on the map: its two islands (서도 tall, 동도 lower with the flag) on a gold ring, the way into dokdo.js
export function drawDokdoMark(ctx, x, y, zs) {
  const k = Math.min(1.9, Math.max(1, zs / 3));
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  ctx.beginPath(); ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(14,38,58,.82)"; ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = "#e4c66b"; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-6, 3.2); ctx.lineTo(-3.6, -2.4); ctx.lineTo(-2.4, -4.6); ctx.lineTo(-1.2, -2.2); ctx.lineTo(0, 3.2); ctx.closePath();
  ctx.fillStyle = "#8a7356"; ctx.fill();
  ctx.beginPath(); ctx.moveTo(0.8, 3.2); ctx.lineTo(2.2, -0.6); ctx.lineTo(4.4, -1.6); ctx.lineTo(6.2, 3.2); ctx.closePath();
  ctx.fillStyle = "#a88c66"; ctx.fill();
  ctx.fillStyle = "#cfe6f2"; ctx.fillRect(-6, 3.2, 12.2, 0.9);
  ctx.strokeStyle = "#eee"; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(3.4, -1.2); ctx.lineTo(3.4, -5.6); ctx.stroke(); // the flag on 동도
  ctx.fillStyle = "#fff"; ctx.fillRect(3.4, -5.6, 3, 2);
  ctx.fillStyle = "#cd2e3a"; ctx.beginPath(); ctx.arc(4.9, -4.6, 0.6, Math.PI, 0); ctx.fill();
  ctx.fillStyle = "#0047a0"; ctx.beginPath(); ctx.arc(4.9, -4.6, 0.6, 0, Math.PI); ctx.fill();
  ctx.restore();
  return 7.5 * k;
}

// Names of seas, far islands and neighbours (Korean usage: 동해, 독도). Islands that are easy to miss get a mark.
// Returns hit records for what can be clicked (독도 → its feature page).
export function drawSurroundLabels(ctx, SUR, { toScreen, vw, vh, zs, placer }) {
  const hits = [];
  if (!SUR) return hits;
  ctx.save();
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (const l of SUR.labels) {
    const [x, y] = toScreen(l.x, l.y);
    const bay = l.kind === "bay", sea = l.kind === "sea" || l.kind === "strait" || bay, country = l.kind === "country";
    const named = l.kind === "land-island" || l.kind === "small-island"; // islands that are land tiles: the name, no mark
    if (sea || country ? (x < -40 || y < -20 || x > vw + 40 || y > vh + 20) : (x < 2 || y < 2 || x > vw - 2 || y > vh - 2)) continue;
    if ((l.kind === "strait" || l.kind === "reef" || l.kind === "foreign-island") && zs < 4) continue;
    if (l.kind === "island" && !/독도|울릉도|백령도/.test(l.text) && zs < 5) continue;
    if ((l.kind === "land-island" && zs < 3.5) || ((l.kind === "small-island" || bay) && zs < 6)) continue;
    if (named) { // 거제도, 진도 …: a quiet serif name on the island itself, if the spot is free
      const size = l.kind === "land-island" ? 12.5 : 11;
      ctx.font = `600 ${size}px "Gowun Batang", serif`;
      const tw = ctx.measureText(l.text).width;
      if (!placer.tryPlace([x - tw / 2 - 2, y - size / 2 - 1, x + tw / 2 + 2, y + size / 2 + 1], "label", l.text)) continue;
      ctx.lineWidth = 3; ctx.strokeStyle = "rgba(20,17,12,.55)"; ctx.strokeText(l.text, x, y);
      ctx.fillStyle = "rgba(242,234,216,.88)"; ctx.fillText(l.text, x, y);
      continue;
    }
    const size = sea ? (l.kind === "sea" ? 15 : bay ? 11 : 12) : country ? 13 : 11.5;
    ctx.font = `${sea ? "400" : "700"} ${size}px "Gowun Batang", serif`;
    const tw = ctx.measureText(l.text).width + (sea ? l.text.length * (bay ? 3 : 6) : 0);
    const dotted = !sea && !country;
    let tx = x, ty = y;
    const dokdo = l.text === "독도";
    if (dotted) {
      // an island's name goes above, left, right or below its mark, always whole and inside the map
      const must = /독도|울릉도|백령도/.test(l.text);
      const half = tw / 2 + 4, inX = (v) => Math.min(vw - half, Math.max(half, v)), inY = (v) => Math.min(vh - 10, Math.max(10, v));
      const off = dokdo ? 8 * Math.min(1.9, Math.max(1, zs / 3)) : 0; // 독도's mark is bigger than a dot
      const spots = [[x, y - 11 - off], [x - half - 6 - off, y], [x + half + 6 + off, y], [x, y + 12 + off]].map(([a, b]) => [inX(a), inY(b)]);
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
    if (dokdo) { const r = drawDokdoMark(ctx, x, y, zs); placer.add([x - r, y - r, x + r, y + r], "landmark", "독도"); hits.push({ x, y, r: r + 4, dokdo: true }); }
    else if (dotted) { // the island itself: a small ring so far islands can be found at any zoom
      ctx.beginPath(); ctx.arc(x, y, 2.4, 0, Math.PI * 2);
      ctx.fillStyle = "#f2ead8"; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = "rgba(10,16,22,.85)"; ctx.stroke();
    }
    if (sea) { ctx.fillStyle = "rgba(190,214,228,.62)"; if ("letterSpacing" in ctx) ctx.letterSpacing = bay ? "3px" : "6px"; }
    else if (country) ctx.fillStyle = "rgba(242,234,216,.42)";
    else { ctx.lineWidth = 3; ctx.strokeStyle = "rgba(20,17,12,.8)"; ctx.strokeText(l.text, tx, ty); ctx.fillStyle = dokdo ? "#f1dc96" : "#f2ead8"; }
    ctx.fillText(l.text, tx, ty);
    if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
  }
  ctx.restore();
  return hits;
}

// what each 세계유산 is drawn as (sprites.js); a site not listed gets a palace
const WONDER_SPRITE = {
  "석굴암과 불국사": "stupa", "해인사 장경판전": "panjeon", "종묘": "jongmyo", "창덕궁": "palace", "수원 화성": "hwaseong",
  "경주역사유적지구": "cheomseong", "고창·화순·강화 고인돌 유적": "dolmen", "제주 화산섬과 용암동굴": "crater", "조선왕릉": "wangneung",
  "한국의 역사마을: 하회와 양동": "village", "남한산성": "sanseong", "백제역사유적지구": "pagoda5", "산사, 한국의 산지승원": "sansa",
  "한국의 서원": "seowon", "한국의 갯벌": "mudflat", "가야고분군": "tumuli", "반구천의 암각화": "petroglyph",
};
// wonder badges (from claimWonders), parks and heritage sites (logos.js), facility badges; returns their hit records
export function drawIcons(ctx, { toScreen, vw, vh, s, G, LG, LY, placer, wonderSpots, iconsByCell, clear, selected }) {
  const iconHits = [];
  // wonders hold their tiles before any banner is laid out (claimWonders); the name takes the first free place below,
  // above or beside the badge, or is left out
  for (const { w, x, y, r } of wonderSpots) {
    // each site drawn as what it is (sprites.js), standing on a gold 세계유산 plinth
    const h = r * 2.7;
    ctx.beginPath(); ctx.ellipse(x, y + r * 0.95, r * 1.25, r * 0.38, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#e4c66b"; ctx.fill(); ctx.strokeStyle = "#3b2a0a"; ctx.lineWidth = 1.2; ctx.stroke();
    if (!drawSprite(ctx, WONDER_SPRITE[w.name] || "palace", x, y + r * 0.95, h)) drawSprite(ctx, "palace", x, y + r * 0.95, h);
    if (s >= 11) {
      ctx.font = `700 11px "Gowun Batang", serif`; ctx.textBaseline = "middle";
      const tw = ctx.measureText(w.name).width;
      for (const [lx, ly, al] of [[x, y + r * 1.4 + 8, "center"], [x, y - r * 1.6 - 8, "center"], [x + r * 1.3 + 4, y, "left"], [x - r * 1.3 - 4, y, "right"]]) {
        const x0 = al === "center" ? lx - tw / 2 : al === "left" ? lx : lx - tw;
        if (!placer.tryPlace([x0 - 2, ly - 7, x0 + tw + 2, ly + 7], "label", w.name)) continue;
        ctx.textAlign = al; ctx.lineWidth = 3; ctx.strokeStyle = "rgba(20,17,12,.85)"; ctx.strokeText(w.name, lx, ly);
        ctx.fillStyle = "#f1dc96"; ctx.fillText(w.name, lx, ly);
        break;
      }
    }
    iconHits.push({ x, y, r, wonder: w });
  }
  for (const h of LG.drawLayers(ctx, { toScreen, G, s, vw, vh, LY, selected, avoid: placer.raw, placer })) { iconHits.push(h); placer.tryPlace([h.x - h.r, h.y - h.r, h.x + h.r, h.y + h.r], "site", (h.park || h.site)?.name); } // national parks, heritage sites
  const badge = (x, y, ch, color, r) => {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
    ctx.lineWidth = 1.2; ctx.strokeStyle = "rgba(10,16,22,.85)"; ctx.stroke();
    ctx.fillStyle = inkOn(color); ctx.font = `700 ${Math.round(r * 1.15)}px Pretendard Variable, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(ch, x, y + 0.5);
  };
  if (s < 5) return iconHits;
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
        ctx.beginPath(); ctx.arc(px + rr * 0.8, py - rr * 0.8, 6.5, 0, Math.PI * 2); ctx.fillStyle = "#12100b"; ctx.fill(); ctx.strokeStyle = ucolor; ctx.lineWidth = 1; ctx.stroke(); ctx.fillStyle = "#f2ead8"; ctx.fillText(String(n), px + rr * 0.8, py - rr * 0.8 + 0.5);
        iconHits.push({ x: px, y: py, r: rr, unis: g.list });
      } else { LG.badge(ctx, g.list[0], px, py, r, ucolor, inkOn(ucolor), s) || badge(px, py, uch, ucolor, r); iconHits.push({ x: px, y: py, r, f: g.list[0] }); }
      break;
    }
  }
  return iconHits;
}
