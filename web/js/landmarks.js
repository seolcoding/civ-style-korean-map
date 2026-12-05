// Landmarks on the map (data/landmarks.json, built by scripts/landmarks.py): Han River and sea bridges, towers,
// palaces, hanok villages and 고택, 서원 and schools, company towers, industrial complexes and each city's signature
// product, each drawn as an illustrated sprite (sprites.js) standing on its tile. The best known (tier 1) appear once the
// country fills a few screens; the rest as you zoom into a region; names once you are close. Each claims its box in the
// overlay placer (overlays.js), so it never sits on a banner, a wonder or another landmark.
import { drawSprite, isBridge, spriteCanvas } from "./sprites.js";
import { mediaOf, mediaTip, mediaCredit } from "./media.js";
import { drawBridge } from "./bridges.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
// zoom (zs: px per 2.5 km) from which a tier shows, and from which names show
// tier 3 = places a 시군구 features on its own tourism pages (scripts/local_attractions.json): only once you are close
const SHOW = { 1: 4.5, 2: 9, 3: 12 }, NAMES = 13;
// landmarks with a 3D model and the stacking reveal (wondermodels.js LANDMARK_SLUG; the spec keeps the two in step).
// Listed here so the map knows without loading the model code; the list grows one landmark at a time.
export const MODELED = new Set(["숭례문", "경복궁"]);
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };

export function makeLandmarks(doc, cityName = () => "") {
  const items = (doc?.items || []).slice().sort((a, b) => a.tier - b.tier); // tier 1 claims its place first
  const cats = doc?.cats || {};

  // sprite height in px for zoom zs: grows with the map, within limits
  const height = (lm, zs) => Math.round(Math.min(lm.tier === 1 ? 46 : 40, Math.max(lm.tier === 1 ? 22 : 24, 10 + zs * 1.15)));

  function draw(ctx, { toScreen, vw, vh, zs, placer, clear, G, focus }) {
    if (focus) return drawFocus(ctx, { toScreen, vw, vh, placer, G, focus });
    const hits = [];
    for (const lm of items) {
      if (zs < SHOW[lm.tier]) continue;
      if (clear?.has(lm.cell)) continue;
      // a bridge is drawn as itself along its real line, from shore to shore (bridges.js), with its name beside it
      if (lm.path) { const h = mapBridge(ctx, lm, { toScreen, vw, vh, zs, placer }); if (h) hits.push(...h); continue; }
      const [x, y] = toScreen(lm.x, lm.y);
      if (x < -60 || y < -60 || x > vw + 60 || y > vh + 80) continue;
      const bridge = isBridge(lm.sprite), h = height(lm, zs), w = h * (bridge ? 1.45 : 1.15);
      // the sprite stands on the point; when that is taken, a little below, beside or above it (within one sprite)
      let spot = null;
      for (const [dx, dy] of [[0, h * 0.35], [0, 0], [w * 0.6, h * 0.35], [-w * 0.6, h * 0.35], [0, h * 0.95], [w * 0.6, -h * 0.25], [-w * 0.6, -h * 0.25], [0, -h * 0.4]]) {
        const bx = x + dx, by = y + dy, box = [bx - w / 2, by - h, bx + w / 2, by + 2];
        if (placer.tryPlace(box, "landmark", lm.name)) { spot = [bx, by]; break; }
      }
      if (!spot) continue;
      const [sx, sy] = spot;
      drawSprite(ctx, lm.sprite, sx, sy, h, { color: lm.color, accent: lm.accent });
      if (zs >= NAMES) {
        ctx.font = `700 11px "Gowun Batang", serif`; ctx.textAlign = "center"; ctx.textBaseline = "top";
        const tw = ctx.measureText(lm.name).width;
        if (placer.tryPlace([sx - tw / 2 - 2, sy + 3, sx + tw / 2 + 2, sy + 17], "label", lm.name)) {
          ctx.lineWidth = 3; ctx.strokeStyle = "rgba(20,17,12,.85)"; ctx.strokeText(lm.name, sx, sy + 4);
          ctx.fillStyle = "#f4ead2"; ctx.fillText(lm.name, sx, sy + 4);
        }
      }
      hits.push({ x: sx, y: sy - h / 2, r: Math.max(10, h * 0.45), lm });
    }
    return hits;
  }

  // a bridge on the map: on screen at all? draw it, claim its towers' boxes, and put its name under the middle of its
  // main span (or above it, or to a side) where nothing else is
  function mapBridge(ctx, lm, { toScreen, vw, vh, zs, placer }) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const [x, y] of lm.path) { const [sx, sy] = toScreen(x, y); x0 = Math.min(x0, sx); y0 = Math.min(y0, sy); x1 = Math.max(x1, sx); y1 = Math.max(y1, sy); }
    if (x1 < -80 || y1 < -80 || x0 > vw + 80 || y0 > vh + 80) return null;
    const pxkm = zs * 0.4; // zs is px per 2.5 km
    const { mid, top, hits, w } = drawBridge(ctx, lm, toScreen, pxkm);
    const [mx, my] = mid;
    // the towers claim their box where it is free (the bridge itself is drawn anyway: it is part of the ground, and the
    // banners painted after it stay on top)
    placer.tryPlace([mx - 6, my - top, mx + 6, my + 2], "landmark", lm.name);
    if (zs >= NAMES || (lm.tier === 1 && zs >= 9)) {
      ctx.font = `700 11px "Gowun Batang", serif`; ctx.textAlign = "center"; ctx.textBaseline = "top";
      const tw = ctx.measureText(lm.name).width;
      for (const [dx, dy] of [[0, w + 4], [0, -top - 16], [tw / 2 + 12, -6], [-tw / 2 - 12, -6], [0, w + 18]]) {
        const lx = mx + dx, ly = my + dy;
        if (!placer.tryPlace([lx - tw / 2 - 2, ly - 1, lx + tw / 2 + 2, ly + 14], "label", lm.name)) continue;
        ctx.lineWidth = 3; ctx.strokeStyle = "rgba(20,17,12,.85)"; ctx.strokeText(lm.name, lx, ly);
        ctx.fillStyle = "#f4ead2"; ctx.fillText(lm.name, lx, ly);
        break;
      }
    }
    return hits.filter(([x, y]) => x > -20 && y > -20 && x < vw + 20 && y < vh + 20).map(([x, y]) => ({ x, y, r: Math.max(8, w * 1.5), lm }));
  }

  // 도시 뷰 (cityview.js): only the framed city's own landmarks, at the scale of its tiles. A bridge is drawn as itself,
  // a deck along its real line with piers and its kind of span (the cars on it are life.js's); anything else stands
  // on its own tile in place of that tile's blocks of buildings (app.js leaves the tile empty), so it never sits on a
  // skyline. focus = { id, s } with s the camera's px per world unit
  function drawFocus(ctx, { toScreen, vw, vh, placer, G, focus }) {
    const hits = [], s = focus.s, mine = items.filter((lm) => lm.city === focus.id);
    // landmarks that share a tile stand side by side on it, a little smaller
    const share = new Map();
    // (at most three a tile, the best known first: items are sorted by tier, so local spots give way to the famous)
    const shown = mine.filter((lm) => {
      if (isBridge(lm.sprite)) return true;
      const a = share.get(lm.cell) || [];
      if (a.length >= 3) return false;
      a.push(lm); share.set(lm.cell, a); return true;
    });
    for (const lm of shown) {
      if (lm.path) { // its whole real line, at the scale of the tiles (cars from life.js on its deck)
        const { mid, top, hits: hs } = drawBridge(ctx, lm, toScreen, s, { focus: true, deckZ: DECK_Z });
        const [sx, sy] = [mid[0], mid[1] + s * 0.12];
        ctx.font = `700 ${s > 70 ? 13 : 12}px "Gowun Batang", serif`; ctx.textAlign = "center"; ctx.textBaseline = "top";
        const tw = ctx.measureText(lm.name).width;
        for (const dy of [4, 18, -top - 18]) {
          if (!placer.tryPlace([sx - tw / 2 - 3, sy + dy - 1, sx + tw / 2 + 3, sy + dy + 15], "label", lm.name)) continue;
          ctx.lineWidth = 3.4; ctx.strokeStyle = "rgba(15,23,30,.88)"; ctx.strokeText(lm.name, sx, sy + dy);
          ctx.fillStyle = "#f4ead2"; ctx.fillText(lm.name, sx, sy + dy);
          break;
        }
        for (const [x, y] of hs) if (x > -20 && y > -20 && x < vw + 20 && y < vh + 20) hits.push({ x, y, r: Math.max(14, s * 0.12), lm });
        continue;
      }
      const bridge = isBridge(lm.sprite) && lm.line, sp = bridge ? focus.span?.(lm) || [-0.12, 1.12] : null, mid = sp ? (sp[0] + sp[1]) / 2 : 0;
      const mates = bridge ? [lm] : share.get(lm.cell), n = mates.length, j = mates.indexOf(lm);
      const [cx, cy] = bridge ? toScreen(lm.line[0] + (lm.line[2] - lm.line[0]) * mid, lm.line[1] + (lm.line[3] - lm.line[1]) * mid)
        : toScreen(G.cx[lm.cell] + (j - (n - 1) / 2) * (n > 2 ? 0.58 : 0.62), G.cy[lm.cell] + 0.42 - (j % 2) * (n > 2 ? 0.34 : 0));
      if (cx < -s * 2 || cy < -s * 2 || cx > vw + s * 2 || cy > vh + s * 2) continue;
      let sx = cx, sy = cy, h;
      if (bridge) { h = bridgeDeck(ctx, lm, toScreen, s, sp); sy = cy + s * 0.12; }
      else {
        h = Math.round(Math.min(150, Math.max(36, s * (n > 2 ? 0.66 : n > 1 ? 0.78 : 1.05))));
        const w = h * 1.15;
        // its own tile is its place; the box is claimed so later markers keep off it (a chip already there stays)
        placer.add([sx - w / 2, sy - h, sx + w / 2, sy + 2], "landmark", lm.name);
        drawSprite(ctx, lm.sprite, sx, sy, h, { color: lm.color, accent: lm.accent });
      }
      ctx.font = `700 ${s > 70 ? 13 : 12}px "Gowun Batang", serif`; ctx.textAlign = "center"; ctx.textBaseline = "top";
      const tw = ctx.measureText(lm.name).width;
      for (const dy of [4, 18, -h - 18]) {
        if (!placer.tryPlace([sx - tw / 2 - 3, sy + dy - 1, sx + tw / 2 + 3, sy + dy + 15], "label", lm.name)) continue;
        ctx.lineWidth = 3.4; ctx.strokeStyle = "rgba(15,23,30,.88)"; ctx.strokeText(lm.name, sx, sy + dy);
        ctx.fillStyle = "#f4ead2"; ctx.fillText(lm.name, sx, sy + dy);
        break;
      }
      hits.push({ x: sx, y: bridge ? cy : sy - h / 2, r: Math.max(14, bridge ? s * 0.3 : h * 0.45), lm });
    }
    return hits;
  }

  function tip(lm) {
    const parts = [cats[lm.cat] || lm.cat, cityName(lm.city)];
    if (lm.wonder) parts.push(`세계유산 「${lm.wonder}」의 하나`);
    const src = lm.src ? `<div class="t-sub" style="margin-top:4px">출처: ${esc(host(lm.src))} (지자체 누리집)</div>` : "";
    // a real photo and the official description (media.js) where scripts/media found them
    return `<div class="t-head">${esc(lm.name)}</div><div class="t-sub">${parts.filter(Boolean).map(esc).join(" · ")}</div><div style="margin-top:4px">${esc(lm.blurb)}</div>${mediaTip(mediaOf(lm.name), { facts: false })}${src}${MODELED.has(lm.name) ? `<div class="t-sub" style="margin-top:4px">눌러서 3D 모형 보기</div>` : ""}`;
  }
  // what the 3D reveal (wonder3d.js) shows for a landmark
  const reveal = (lm) => ({ name: lm.name, blurb: lm.blurb, eyebrow: [cats[lm.cat], cityName(lm.city)].filter(Boolean).join(" · "), anchor: "" });

  const ofCity = (id) => items.filter((lm) => lm.city === id);
  // the city panel's "명소" section: each landmark of the city as a small picture with its name and a line about it
  const thumbs = new Map();
  const thumb = (lm) => {
    const k = `${lm.sprite}|${lm.color || ""}|${lm.accent || ""}`;
    if (!thumbs.has(k)) { try { thumbs.set(k, spriteCanvas(lm.sprite, 40, { color: lm.color, accent: lm.accent }, 2).toDataURL()); } catch { thumbs.set(k, ""); } }
    return thumbs.get(k);
  };
  function citySection(id) {
    const list = ofCity(id);
    if (!list.length) return "";
    // where the city's own tourism pages were read: one link per page
    const srcs = [...new Set(list.map((lm) => lm.src).filter((u) => /^https?:\/\//.test(u || "")))];
    // one name per site, with its further pages numbered after it (danyang.go.kr · 2)
    const link = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;
    const n = new Map();
    const foot = srcs.length ? `<p class="lm-src">지자체가 소개하는 명소 출처: ${srcs.map((u) => { const h = host(u), k = (n.get(h) || 0) + 1; n.set(h, k); return link(u, k === 1 ? h : String(k)); }).join(" · ")}</p>` : "";
    // a real photo where there is one (media.js), else the map's own picture; its credit and the description's source
    // as links under the card
    const card = (lm) => {
      const m = mediaOf(lm.name);
      const pic = m?.p ? `<img class="lm-photo" src="${esc(m.p)}" alt="" width="64" height="48" loading="lazy" decoding="async">` : thumb(lm) ? `<img src="${thumb(lm)}" alt="" width="52" height="45">` : "";
      const credit = mediaCredit(m);
      return `<div class="lm-item"><button type="button" class="lm-card" data-lm="${esc(lm.id)}" title="지도에서 보기">${pic}<span><b>${esc(lm.name)}</b><small>${esc(cats[lm.cat] || "")}</small><span class="lm-blurb">${esc(m?.d || lm.blurb)}</span></span></button>${MODELED.has(lm.name) ? `<button type="button" class="lm-3d" data-lm3d="${esc(lm.id)}">3D 모형 보기</button>` : ""}${credit ? `<p class="lm-credit">${credit}</p>` : ""}</div>`;
    };
    return `<section class="cp-section" id="sec-landmarks"><h3>명소 <small>다리·한옥·산업·특산·지자체 추천 명소</small></h3><div class="lm-grid">${list.map(card).join("")}</div>${foot}</section>`;
  }
  const byId = (id) => items.find((lm) => lm.id === id) || null;
  const hasModel = (lm) => MODELED.has(lm?.name);
  return { items, cats, draw, tip, ofCity, citySection, byId, hasModel, reveal, source: doc?.source || null };
}

// A bridge in 도시 뷰: its deck along the real line, a little past both banks, standing on piers above the water, with
// the span its sprite stands for: girder (deck only), arch (ribs over each span), truss (a box of diagonals),
// cable-stayed (one or two pylons with fans of cables) or suspension (two towers, a main cable and hangers). The
// heights rise toward the top of the screen, like the blocks of buildings.js. [t0, t1] is the stretch of its line to
// draw (app.js: the part over the water). Returns its height in px.
const DECK_Z = 0.08; // deck height (world units); life.js puts its cars on it
function bridgeDeck(ctx, lm, toScreen, s, [t0, t1]) {
  const [ax, ay, bx, by] = lm.line, dx0 = bx - ax, dy0 = by - ay;
  const A = toScreen(ax + dx0 * t0, ay + dy0 * t0), B = toScreen(ax + dx0 * t1, ay + dy0 * t1);
  const dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  const hw = Math.max(3, s * 0.065), z = DECK_Z * s, thick = Math.max(2, s * 0.035);
  const P = (t, off = 0, up = 0) => [A[0] + dx * t + nx * off, A[1] + dy * t + ny * off - up];
  const color = lm.color || "#d8d4c8", steel = lm.sprite === "arch" ? "#c94f3d" : lm.sprite === "truss" ? "#4f6f8f" : "#e9e6dc";
  const poly = (pts, fill) => { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); };
  ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
  // shadow on the water, cast right and a little down
  const sh = [z * 0.55 + 3, z * 0.15 + 3];
  poly([P(0, -hw), P(1, -hw), P(1, hw), P(0, hw)].map(([x, y]) => [x + sh[0], y + sh[1]]), "rgba(10,20,32,.32)");
  // piers
  const spans = Math.max(3, Math.min(9, Math.round(L / (s * 0.35))));
  for (let j = 1; j < spans; j++) {
    const [x, y] = P(j / spans);
    ctx.fillStyle = "#8d8a82"; ctx.fillRect(x - hw * 0.35, y - z, hw * 0.7, z + 2);
    ctx.fillStyle = "rgba(235,248,255,.5)"; ctx.beginPath(); ctx.ellipse(x, y + 2, hw * 0.6, hw * 0.22, 0, 0, 6.283); ctx.fill();
  }
  // the deck: its side, then its top with a centre line and kerbs
  poly([P(0, -hw, z), P(1, -hw, z), P(1, hw, z), P(1, hw, z - thick), P(0, hw, z - thick), P(0, -hw, z - thick)].map((p) => p), "#6f6b63");
  poly([P(0, -hw, z), P(1, -hw, z), P(1, hw, z), P(0, hw, z)], "#5b5f66");
  ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, s * 0.012);
  for (const o of [-hw, hw]) { const a = P(0, o, z), b = P(1, o, z); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
  ctx.setLineDash([Math.max(2, s * 0.03), Math.max(2, s * 0.03)]); ctx.strokeStyle = "rgba(246,220,120,.8)"; ctx.lineWidth = Math.max(0.8, s * 0.006);
  { const a = P(0, 0, z), b = P(1, 0, z); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
  ctx.setLineDash([]);
  const stroke = (pts, col, w) => { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke(); };
  const lw = Math.max(1.2, s * 0.016);
  let top = z;
  if (lm.sprite === "arch") {
    const H = s * 0.2; top = z + H;
    for (let j = 0; j < spans; j++) for (const o of [-hw, hw]) {
      const pts = []; for (let q = 0; q <= 12; q++) { const f = q / 12; pts.push(P((j + f) / spans, o, z + Math.sin(Math.PI * f) * H)); }
      stroke(pts, steel, lw * 1.3);
      for (let q = 3; q <= 9; q += 3) { const f = q / 12; stroke([P((j + f) / spans, o, z), P((j + f) / spans, o, z + Math.sin(Math.PI * f) * H)], "rgba(240,236,226,.7)", lw * 0.5); }
    }
  } else if (lm.sprite === "truss") {
    const H = s * 0.12; top = z + H;
    for (const o of [-hw, hw]) {
      stroke([P(0.02, o, z + H), P(0.98, o, z + H)], steel, lw);
      const n = spans * 3, pts = [];
      for (let q = 0; q <= n; q++) pts.push(P(0.02 + (0.96 * q) / n, o, q % 2 ? z + H : z));
      stroke(pts, steel, lw * 0.8);
    }
  } else if (lm.sprite === "cable" || lm.sprite === "suspension") {
    const susp = lm.sprite === "suspension", H = s * (susp ? 0.42 : 0.5); top = z + H;
    const towers = susp ? [0.22, 0.78] : L > s * 1.6 ? [0.33, 0.67] : [0.5];
    for (const t of towers) {
      for (const o of [-hw, hw]) stroke([P(t, o, z - thick), P(t, o * 0.6, z + H)], susp ? "#c94f3d" : "#eeeae0", lw * 2.2);
      stroke([P(t, -hw * 0.6, z + H * 0.82), P(t, hw * 0.6, z + H * 0.82)], susp ? "#c94f3d" : "#eeeae0", lw * 1.4);
    }
    for (const o of [-hw * 0.6, hw * 0.6]) {
      if (susp) {
        const pts = [];
        for (let q = 0; q <= 40; q++) {
          const t = q / 40;
          let zz;
          if (t < towers[0]) zz = z + H * (t / towers[0]) ** 1.6; // back stays to the banks
          else if (t > towers[1]) zz = z + H * ((1 - t) / (1 - towers[1])) ** 1.6;
          else { const f = (t - towers[0]) / (towers[1] - towers[0]); zz = z + H * (0.12 + 0.88 * (2 * f - 1) ** 2); }
          pts.push(P(t, o, zz));
        }
        stroke(pts, "#e8e2d4", lw);
        for (let q = 1; q < 40; q += 2) { const p = pts[q]; const d = P(q / 40, o, z); stroke([p, d], "rgba(232,226,212,.6)", lw * 0.4); }
      } else for (const t of towers) {
        const half = towers.length > 1 ? 0.16 : 0.4;
        for (let q = 1; q <= 5; q++) for (const sgn of [-1, 1]) stroke([P(t, o, z + H * (0.55 + q * 0.08)), P(t + sgn * half * (q / 5), o, z)], "rgba(244,240,230,.85)", lw * 0.5);
      }
    }
  }
  if (lm.accent === "fountain") { // 반포대교 달빛무지개분수: rainbow arcs falling from the deck's side
    const cols = ["#ff6b6b", "#ffd166", "#6bd08f", "#6bb7ff", "#b48ae6"];
    for (let j = 0; j < 12; j++) {
      const t = 0.15 + (0.7 * j) / 11, p = P(t, hw, z - thick), q = [p[0] + nx * s * 0.12, p[1] + ny * s * 0.12 + z];
      ctx.strokeStyle = cols[j % cols.length]; ctx.globalAlpha = 0.6; ctx.lineWidth = Math.max(1, s * 0.01);
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.quadraticCurveTo(p[0] + nx * s * 0.1, p[1] + ny * s * 0.1 - s * 0.02, q[0], q[1]); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  return top + thick;
}
