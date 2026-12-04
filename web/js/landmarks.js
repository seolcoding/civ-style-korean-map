// Landmarks on the map (data/landmarks.json, built by scripts/landmarks.py): Han River and sea bridges, towers,
// palaces, hanok villages and 고택, 서원 and schools, company towers, industrial complexes and each city's signature
// product, each drawn as an illustrated sprite (sprites.js) standing on its tile. The best known (tier 1) appear once the
// country fills a few screens; the rest as you zoom into a region; names once you are close. Each claims its box in the
// overlay placer (overlays.js), so it never sits on a banner, a wonder or another landmark.
import { drawSprite, isBridge, spriteCanvas } from "./sprites.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
// zoom (zs: px per 2.5 km) from which a tier shows, and from which names show
// tier 3 = places a 시군구 features on its own tourism pages (scripts/local_attractions.json): only once you are close
const SHOW = { 1: 4.5, 2: 9, 3: 12 }, NAMES = 13;
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };

export function makeLandmarks(doc, cityName = () => "") {
  const items = (doc?.items || []).slice().sort((a, b) => a.tier - b.tier); // tier 1 claims its place first
  const cats = doc?.cats || {};

  // sprite height in px for zoom zs: grows with the map, within limits
  const height = (lm, zs) => Math.round(Math.min(lm.tier === 1 ? 46 : 40, Math.max(lm.tier === 1 ? 22 : 24, 10 + zs * 1.15)));

  function draw(ctx, { toScreen, vw, vh, zs, placer, clear }) {
    const hits = [];
    for (const lm of items) {
      if (zs < SHOW[lm.tier]) continue;
      const [x, y] = toScreen(lm.x, lm.y);
      if (x < -60 || y < -60 || x > vw + 60 || y > vh + 80) continue;
      if (clear?.has(lm.cell)) continue;
      const bridge = isBridge(lm.sprite), h = height(lm, zs), w = h * (bridge ? 1.45 : 1.15);
      // a bridge also gets its real line across the water once it is longer than its picture
      if (bridge && lm.line && zs >= 12) {
        const [x0, y0] = toScreen(lm.line[0], lm.line[1]), [x1, y1] = toScreen(lm.line[2], lm.line[3]);
        if (Math.hypot(x1 - x0, y1 - y0) > w * 0.8) {
          ctx.save(); ctx.lineCap = "round";
          ctx.strokeStyle = "rgba(20,22,26,.7)"; ctx.lineWidth = 3.6; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
          ctx.strokeStyle = "#e9e6dc"; ctx.lineWidth = 1.6; ctx.stroke();
          ctx.restore();
        }
      }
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

  function tip(lm) {
    const parts = [cats[lm.cat] || lm.cat, cityName(lm.city)];
    if (lm.wonder) parts.push(`세계유산 「${lm.wonder}」의 하나`);
    const src = lm.src ? `<div class="t-sub" style="margin-top:4px">출처: ${esc(host(lm.src))} (지자체 누리집)</div>` : "";
    return `<div class="t-head">${esc(lm.name)}</div><div class="t-sub">${parts.filter(Boolean).map(esc).join(" · ")}</div><div style="margin-top:4px">${esc(lm.blurb)}</div>${src}`;
  }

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
    return `<section class="cp-section" id="sec-landmarks"><h3>명소 <small>다리·한옥·산업·특산·지자체 추천 명소</small></h3><div class="lm-grid">${list.map((lm) =>
      `<button type="button" class="lm-card" data-lm="${esc(lm.id)}" title="지도에서 보기">${thumb(lm) ? `<img src="${thumb(lm)}" alt="" width="52" height="45">` : ""}<span><b>${esc(lm.name)}</b><small>${esc(cats[lm.cat] || "")}</small><span class="lm-blurb">${esc(lm.blurb)}</span></span></button>`).join("")}</div>${foot}</section>`;
  }
  const byId = (id) => items.find((lm) => lm.id === id) || null;
  return { items, cats, draw, tip, ofCity, citySection, byId, source: doc?.source || null };
}
