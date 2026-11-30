// Logos for cities (시군구 CI), universities and institutions (상장 대기업·공공기관), from data/logos.json and
// data/institutions.json (both built by scripts/logos.py). Every lookup has a drawn fallback so a missing logo
// never leaves a hole: on the map a city without a logo shows only its banner text and an institution its name
// as plain text; 자치구 borrow their metro's logo; in the panel institutions fall back to small icons.
import { lucide } from "./icons.js";
import { drawGlyph, glyphSvg, GLYPH_OF } from "./glyphs.js";

const CAP = "M22 10 12 5 2 10l10 5 10-5Z M6 12v5c3 2 9 2 12 0v-5"; // mortarboard (simplified)
const COLORS = { university: "#3f78c4", company: "#b8432f", public: "#4f7a5a" };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);

// same normalisation as scripts/logos.py norm_univ: campus names → the institution
export function normUniv(name) {
  let n = String(name).replace(/\(.*?\)/g, "").trim().replace("폴리택", "폴리텍").replace("캨퍼스", "캠퍼스").replace("방송통대학교", "방송통신대학교").replace(/^C1\s+/, "");
  if (/^(한국)?방송통신대학교/.test(n)) return "한국방송통신대학교";
  if (n.includes("폴리텍")) return "한국폴리텍대학";
  const m = (n.replace(" 대학교", "대학교") + " ").match(/^(\S+?(?:대학원대학교|과학기술원|대학교|공업전문대학|대학))(?:\s|$|[A-Z0-9])/);
  return m && m[1].length > 3 ? m[1] : null;
}

export async function loadLogos(onImage = () => {}) {
  const get = (n) => fetch(`data/${n}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [M, PL] = await Promise.all([get("logos"), get("institutions")]);
  const man = M || { cities: {}, universities: {}, institutions: {} };
  const places = PL ? PL.items : [];
  const imgs = new Map();
  let pending = 0;
  // lazily create images; redraw once a batch has arrived
  function img(entry) {
    if (!entry) return null;
    let im = imgs.get(entry.file);
    if (!im) {
      im = new Image();
      im.decoding = "async";
      pending++;
      im.onload = im.onerror = () => { if (--pending === 0) onImage(); };
      im.src = entry.file;
      imgs.set(entry.file, im);
    }
    return im.complete && im.naturalWidth ? im : null;
  }
  const cityEntry = (c) => man.cities[c.id] || (c.metro ? man.cities["metro:" + c.metro] : null) || (c.isMetro ? man.cities[c.id] : null);
  const univEntry = (name) => man.universities[normUniv(name)] || null;
  const instEntry = (name) => man.institutions[name] || null;

  const byCity = {};
  for (const p of places) (byCity[p.city] ||= []).push(p);
  const byCell = new Map();
  for (const p of places) { let a = byCell.get(p.cell); if (!a) byCell.set(p.cell, (a = [])); a.push(p); }

  // contain an image in a box centred at (x, y)
  function drawContained(ctx, im, x, y, w, h) {
    const k = Math.min(w / im.naturalWidth, h / im.naturalHeight);
    const dw = im.naturalWidth * k, dh = im.naturalHeight * k;
    ctx.drawImage(im, x - dw / 2, y - dh / 2, dw, dh);
  }


  // small round emblem left of a city banner, slightly translucent so the map shows through.
  // No logo → nothing is drawn: the banner's own text is the fallback (user feedback: icons covered too much map).
  const hasCityLogo = (c) => !!img(cityEntry(c));
  function drawCityEmblem(ctx, c, x, y, r, provColor) {
    const im = img(c._entry !== undefined ? c._entry : cityEntry(c));
    if (!im) return 0;
    ctx.save(); ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = "rgba(251,250,246,.8)"; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = provColor; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, r - 1, 0, Math.PI * 2); ctx.clip();
    drawContained(ctx, im, x, y, r * 1.6, r * 1.6);
    ctx.restore();
    return r * 2;
  }

  // institution marker: translucent logo chip, or just its name as plain haloed text when there is no logo
  function drawTile(ctx, kind, entry, x, y, size, label) {
    const im = img(entry);
    if (im) {
      ctx.save(); ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.roundRect(x - size / 2, y - size / 2, size, size, size * 0.22);
      ctx.fillStyle = "rgba(251,250,246,.75)"; ctx.fill();
      drawContained(ctx, im, x, y, size * 0.86, size * 0.86);
      ctx.restore();
      return size;
    }
    ctx.font = "600 10px Pretendard Variable, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const t = label || "";
    ctx.lineWidth = 3; ctx.strokeStyle = "rgba(15,23,30,.7)"; ctx.strokeText(t, x, y);
    ctx.fillStyle = COLORS[kind] === "#b8432f" ? "#f1c8bd" : "#cfe6dc"; ctx.fillText(t, x, y);
    return ctx.measureText(t).width;
  }

  // institutions on their cells; returns hit records {x, y, r, inst}
  // ---- decluttering ----
  // shared per-frame placement registry in app.js (window.__app.placer): a registry object with tryPlace(box, priority),
  // or a function returning one. null when the app has none.
  function getPlacer() {
    const P0 = typeof window !== "undefined" && window.__app ? window.__app.placer : null;
    const P1 = typeof P0 === "function" && typeof P0.tryPlace !== "function" ? P0() : P0;
    return P1 && typeof P1.tryPlace === "function" ? P1 : null;
  }
  // cells along the selected city's outline (both sides), kept free so the outline stays readable
  let clearFor = null, clearSet = new Set();
  function clearCells(G, sel) {
    if (sel === clearFor) return clearSet;
    clearFor = sel; clearSet = new Set();
    if (sel && sel.cells && G.nb) {
      const own = new Set(sel.cells);
      for (const i of sel.cells) for (const j of G.nb(i)) if (!own.has(j)) { clearSet.add(i); clearSet.add(j); }
    }
    return clearSet;
  }
  const overlaps = (b, boxes) => boxes.some((q) => !(b[2] < q[0] || b[0] > q[2] || b[3] < q[1] || b[1] > q[3]));
  // order of institutions.json is the curated importance (big listed companies, then public bodies)
  const rank = new Map(places.map((p, k) => [p, (p.hq ? 0 : 1000) + k]));
  const BUDGET = (s) => (s >= 20 ? 60 : s >= 14 ? 32 : s >= 9 ? 16 : 8);

  // institutions on their cells, drawn after the city banners so banners keep their spots. Each marker tries a few
  // spots around its cell and is dropped when all of them hit a banner, a UI panel, another marker or the selected
  // city's outline; at most BUDGET(s) are drawn, most important first. Returns hit records {x, y, r, inst}.
  function drawPlaces(ctx, { toScreen, G, s, vw, vh, avoid = [], selected = null }) {
    const hits = [];
    if (s < 7) return hits;
    const size = s >= 14 ? 18 : s >= 9 ? 15 : 12;
    const clear = clearCells(G, selected);
    const inside = new Set(selected && selected.cells ? selected.cells : []);
    const taken = avoid.slice();
    // shared per-frame placement registry in app.js, when it exists (banners, heritage and facility badges ask it first)
    const placer = getPlacer();
    const PRIORITY = 40; // after banners, wonders/heritage and facility badges
    const gap = s >= 20 ? 3 : s >= 14 ? 6 : 9; // minimum spacing between markers: thins clusters like 종로·중구
    const cand = [];
    for (const [cell, ps] of byCell) {
      if (clear.has(cell)) continue;
      const [cx, cy] = toScreen(G.cx[cell], G.cy[cell]);
      if (cx < 0 || cy < 0 || cx > vw || cy > vh) continue;
      for (const p of ps) if (s >= 9 || p.hq) cand.push({ p, cx, cy, inside: inside.has(cell) });
    }
    let nInside = 0;
    const INSIDE_MAX = s >= 20 ? 6 : 3; // fewer markers over the selected city itself
    // logos before text-only markers of the same rank band, then curated order
    cand.sort((a, b) => (img(instEntry(b.p.name)) ? 1 : 0) - (img(instEntry(a.p.name)) ? 1 : 0) || rank.get(a.p) - rank.get(b.p));
    ctx.font = "600 10px Pretendard Variable, sans-serif";
    const off = (w) => [[0, size * 0.95], [w / 2 + size * 0.7, 0], [-(w / 2 + size * 0.7), 0], [0, -size * 0.95], [w / 2 + 4, size * 0.95], [-(w / 2 + 4), size * 0.95]];
    let n = 0;
    for (const { p, cx, cy, inside } of cand) {
      if (n >= BUDGET(s)) break;
      const logo = !!img(instEntry(p.name));
      if (!logo && s < 9) continue; // text-only names only when zoomed in
      if (inside && (nInside >= INSIDE_MAX || !logo)) continue;
      const w = logo ? size : ctx.measureText(p.name).width + 4, h = logo ? size : 12;
      for (const [dx, dy] of off(w)) {
        const x = cx + dx, y = cy + dy, box = [x - w / 2 - 1, y - h / 2 - 1, x + w / 2 + 1, y + h / 2 + 1];
        const pad = [box[0] - gap, box[1] - gap, box[2] + gap, box[3] + gap];
        if (box[0] < 0 || box[1] < 0 || box[2] > vw || box[3] > vh || overlaps(pad, taken)) continue;
        if (placer && !placer.tryPlace(box, PRIORITY)) continue;
        drawTile(ctx, p.type, instEntry(p.name), x, y, size, p.name);
        taken.push(box); hits.push({ x, y, r: Math.max(w, h) / 2, inst: p }); n++;
        if (inside) nInside++;
        break;
      }
    }
    return hits;
  }

  // ---- HTML ----
  function credit(e) {
    return e ? `${e.source === "commons" ? "위키미디어 공용" : "공식 누리집"} · ${e.license || "라이선스 미상"}${e.author && e.source === "commons" ? " · " + e.author : ""}` : "";
  }
  function tag(entry, kind, cls = "lg-logo") {
    if (!entry && (kind === "city" || kind === "province")) return ""; // no logo: the name in the banner is enough
    if (entry) return `<img class="${cls}" src="${esc(entry.file)}" alt="${esc(entry.name)} 로고" title="${esc(entry.name)} — ${esc(credit(entry))}" loading="lazy">`;
    const icon = kind === "company" ? lucide("factory") : kind === "public" ? lucide("landmark") : kind === "university"
      ? `<svg class="ico" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="${CAP}"/></svg>` : "";
    return `<span class="${cls} lg-fallback" data-kind="${kind}">${icon}</span>`;
  }
  const cityLogo = (c, cls) => tag(cityEntry(c), "city", cls);
  const univLogo = (name, cls) => tag(univEntry(name), "university", cls);
  const instLogo = (name, type, cls) => tag(instEntry(name), type, cls);

  // city panel: companies and public bodies located in this city, then universities
  function citySection(c) {
    const ps = byCity[c.id] || [];
    const unis = [...new Set((c.universities || []).map((u) => normUniv(u.name) || u.name))];
    if (!ps.length && !unis.length) return "";
    const group = (type, title) => {
      const xs = ps.filter((p) => p.type === type);
      return xs.length ? `<div class="lg-group"><h4>${title} <small>${xs.length}</small></h4><div class="lg-list">${xs.map((p) =>
        `<div class="lg-item">${instLogo(p.name, p.type)}<span><b>${esc(p.name)}</b><small>${esc(p.role)} · ${esc(p.industry)}</small></span></div>`).join("")}</div></div>` : "";
    };
    const uni = unis.length ? `<div class="lg-group"><h4>대학 <small>${unis.length}</small></h4><div class="lg-list">${unis.map((u) =>
      `<div class="lg-item">${univLogo(u)}<span><b>${esc(u)}</b></span></div>`).join("")}</div></div>` : "";
    return `<section class="cp-section lg-sec"><h3>${lucide("factory")} 기업·기관·대학</h3>${group("company", "기업")}${group("public", "공공기관")}${uni}</section>`;
  }
  function placeTip(p) {
    const e = instEntry(p.name);
    return `<div class="lg-tip">${instLogo(p.name, p.type, "lg-tip-logo")}<div><div class="t-head">${esc(p.name)}</div>
      <div class="t-sub">${p.type === "public" ? "공공기관" : "기업"} · ${esc(p.industry)}</div><div>${esc(p.role)}</div>
      ${e ? `<div class="t-sub lg-credit">로고: ${esc(credit(e))}</div>` : ""}</div></div>`;
  }
  const univTipLogo = (name) => (univEntry(name) ? univLogo(name, "lg-tip-logo") : "");

  // ---- nation and provinces ----
  const provEntry = (id) => (man.provinces || {})[id] || null;
  const nationEntry = () => (man.nation || {}).KR || null;
  const provLogo = (id, cls = "lg-logo") => tag(provEntry(id), "province", cls);
  // province emblem for map banners (same look as city emblems); returns the width used, 0 when there is no logo
  function drawProvEmblem(ctx, id, x, y, r, color) { return drawCityEmblem(ctx, { id: "prov:" + id, _entry: provEntry(id) }, x, y, r, color); }
  // put the province's logo at the head of the province panel (rendered by province.js)
  function decorateProvince(panel, p) {
    const head = panel.querySelector(".cp-head");
    const e = provEntry(p.id);
    if (head && e && !head.querySelector(".cp-logo")) head.insertAdjacentHTML("afterbegin", provLogo(p.id, "cp-logo"));
  }

  // ---- facility badges: a semantic Lucide glyph instead of a letter; universities show their logo up close ----
  const glyphOf = (f) => GLYPH_OF[f.kind === "power" ? f.source : f.kind] || GLYPH_OF.other;
  function badge(ctx, f, x, y, r, color, ink, s) {
    if (f.kind === "university" && s >= 12) {
      const im = img(univEntry(f.name));
      if (im) { drawTile(ctx, "university", univEntry(f.name), x, y, r * 2.3); return true; }
    }
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
    ctx.lineWidth = 1.2; ctx.strokeStyle = "rgba(10,16,22,.85)"; ctx.stroke();
    return drawGlyph(ctx, glyphOf(f), x, y, r * 1.25, ink || "#fff", 2.4);
  }
  const facilityIcon = (f, color, size = 15) => glyphSvg(glyphOf(f), color, size);

  // ---- national parks and heritage sites ----
  const SITE_GLYPH = { 국보: ["crown", "#e4c66b"], 보물: ["landmark", "#e4c66b"], 사적: ["castle", "#e8d9b0"], 명승: ["mountain-snow", "#cfe6dc"], 천연기념물: ["trees", "#9fd3a0"], 국가민속문화유산: ["landmark", "#e8d9b0"] };
  let parkAnchors = null;
  function drawLayers(ctx, { toScreen, G, s, vw, vh, LY, selected = null, avoid = [] }) {
    const hits = [];
    if (!LY) return hits;
    const clear = clearCells(G, selected), taken = avoid.slice(), placer = getPlacer();
    const free = (x, y, r) => { const b = [x - r, y - r, x + r, y + r]; if (overlaps(b, taken)) return false; taken.push(b); return true; };
    const halo = (name, x, y, size, color) => { drawGlyph(ctx, name, x, y, size, "rgba(15,23,30,.75)", 5); drawGlyph(ctx, name, x, y, size, color, 2.2); };
    if (!parkAnchors) parkAnchors = (LY.parks || []).map((pk) => {
      const mx = pk.cells.reduce((a, c) => a + G.cx[c], 0) / pk.cells.length, my = pk.cells.reduce((a, c) => a + G.cy[c], 0) / pk.cells.length;
      return pk.cells.reduce((b, c) => ((G.cx[c] - mx) ** 2 + (G.cy[c] - my) ** 2 < (G.cx[b] - mx) ** 2 + (G.cy[b] - my) ** 2 ? c : b), pk.cells[0]);
    });
    if (s >= 5) (LY.parks || []).forEach((pk, k) => {
      const [x, y] = toScreen(G.cx[parkAnchors[k]], G.cy[parkAnchors[k]]);
      if (x < -60 || y < -30 || x > vw + 60 || y > vh + 30) return;
      const size = s >= 10 ? 16 : 13;
      if (clear.has(parkAnchors[k]) || !free(x, y, size / 2 + 1)) return;
      halo("trees", x, y, size, "#9fd3a0");
      if (s >= 8) {
        ctx.font = "600 10.5px Pretendard Variable, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "top";
        const t = pk.name.replace(/ ?국립공원$/, "");
        const tw = ctx.measureText(t).width, ly = y + size / 2 + 1;
        const labelBox = [x - tw / 2 - 2, ly - 1, x + tw / 2 + 2, ly + 13];
        if (placer && !placer.tryPlace(labelBox, 5)) { hits.push({ x, y, r: size / 2, park: pk }); return; }
        ctx.lineWidth = 3; ctx.strokeStyle = "rgba(15,23,30,.75)"; ctx.strokeText(t, x, y + size / 2 + 1);
        ctx.fillStyle = "#cfe6dc"; ctx.fillText(t, x, y + size / 2 + 1);
      }
      hits.push({ x, y, r: size / 2, park: pk });
    });
    if (s >= 14) for (const st of LY.sites || []) {
      if (s < 20 && st.kind !== "국보" && st.kind !== "사적") continue;
      const [x, y] = toScreen(G.cx[st.cell], G.cy[st.cell]);
      if (x < -20 || y < -20 || x > vw + 20 || y > vh + 20) continue;
      const [g, color] = SITE_GLYPH[st.kind] || SITE_GLYPH.보물;
      // a little off the cell centre so it does not sit on facility badges
      const ox = x + 0.3 * s * (((st.cell * 7) % 5) / 5 - 0.4), oy = y - 0.3 * s;
      if (clear.has(st.cell) || !free(ox, oy, 6.5)) continue;
      halo(g, ox, oy, 11, color);
      hits.push({ x: ox, y: oy, r: 6, site: st });
    }
    return hits;
  }

  // tooltip HTML for anything logos.js put on the map (null when the hit is not ours)
  function tip(h) {
    if (h.inst) return placeTip(h.inst);
    if (h.park) {
      const pk = h.park;
      return `<div class="lg-tip"><span class="lg-tip-logo lg-fallback">${glyphSvg("trees", "#9fd3a0", 22)}</span><div><div class="t-head">${esc(pk.name)}</div>
        <div class="t-sub">국립공원 · ${pk.area_km2} km²</div>${pk.visitors ? `<div>연 탐방객 ${Number(pk.visitors).toLocaleString("ko-KR")}명</div>` : ""}</div></div>`;
    }
    if (h.site) {
      const [g, color] = SITE_GLYPH[h.site.kind] || SITE_GLYPH.보물;
      return `<div class="lg-tip"><span class="lg-tip-logo lg-fallback">${glyphSvg(g, color, 22)}</span><div><div class="t-head">${esc(h.site.name)}</div><div class="t-sub">${esc(h.site.kind)}</div></div></div>`;
    }
    return null;
  }

  return { man, places, provEntry, nationEntry, provLogo, drawProvEmblem, decorateProvince, badge, facilityIcon, drawLayers, tip, hasCityLogo, cityEntry, univEntry, instEntry, drawCityEmblem, drawTile, drawPlaces, cityLogo, univLogo, instLogo, citySection, placeTip, univTipLogo };
}
