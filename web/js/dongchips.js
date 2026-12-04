// 행정동 chips: with a city open and the map zoomed in, a small rounded chip on each 행정동 of that city (on the tile
// nearest the middle of its tiles) shows its population and one more figure: the active lens's value when the lens has
// a 동 counterpart (중위연령, 고령인구, 인구 재생산 지표, 일자리), else the 고령 share. Chips claim their boxes in the
// placer after the banners, so they never sit on a banner, a wonder or one another; a press on one opens that 동.
// A 동 smaller than one tile owns no tile of the grid (dongs.js), so it has no place for a chip.
import { LUCIDE } from "./icons.js";
import { PRIO } from "./overlays.js";
import { fmtKo } from "./numbers.js";
import { UI } from "./palettes.js";

if (!("dong" in PRIO)) PRIO.dong = 4; // (a label's rank: after banners, before sites, badges and logos)

// the second figure by lens: [field, icon, format, label for the tip]
const pct = (v) => Math.round(v * 100) + "%";
const OLD = ["old_share", "accessibility", pct, "고령 비율"];
const AGE = ["median_age", "hourglass", (v) => v.toFixed(0) + "세", "중위연령"], EXT = ["extinction_risk", "trending-down", (v) => v.toFixed(2), "인구 재생산 지표"],
  JOBS = ["jobs", "briefcase", fmtKo, "일자리"];
const STAT = { median_age: AGE, t_median_age: AGE, old_share: OLD, t_old: OLD, extinction: EXT, t_extinction: EXT, jobs_density: JOBS, day_night: JOBS };
export const statFor = (lens) => STAT[lens] || OLD;
// the tip over a chip: the 동's name and both figures, spelled out
export function chipTipHtml(d, lens) {
  const [field, , f, label] = statFor(lens), v = d[field];
  return `<b>${d.name}</b><div class="row"><span>인구</span><span>${fmtKo(d.pop)}명</span></div>` +
    `<div class="row"><span>${label}</span><span>${v == null || Number.isNaN(v) ? "–" : f(v)}</span></div><div class="muted">눌러서 이 동 보기</div>`;
}

// a Lucide icon (24×24, stroked) as one Path2D: its paths, circles, rects and lines
const icons = {};
function iconPath(name) {
  if (icons[name]) return icons[name];
  const p = new Path2D(), src = LUCIDE[name] || "";
  const num = (el, a) => +(el.match(new RegExp(`\\b${a}="([-\\d.]+)"`))?.[1] || 0);
  for (const el of src.match(/<(path|circle|rect|line|polyline)\b[^>]*>/g) || []) {
    if (el.startsWith("<path")) p.addPath(new Path2D(el.match(/\bd="([^"]+)"/)[1]));
    else if (el.startsWith("<circle")) { const cx = num(el, "cx"), cy = num(el, "cy"), r = num(el, "r"); p.moveTo(cx + r, cy); p.arc(cx, cy, r, 0, Math.PI * 2); }
    else if (el.startsWith("<rect")) p.rect(num(el, "x"), num(el, "y"), num(el, "width"), num(el, "height"));
    else if (el.startsWith("<line")) { p.moveTo(num(el, "x1"), num(el, "y1")); p.lineTo(num(el, "x2"), num(el, "y2")); }
    else { const pts = el.match(/points="([^"]+)"/)[1].trim().split(/[\s,]+/).map(Number); p.moveTo(pts[0], pts[1]); for (let j = 2; j < pts.length; j += 2) p.lineTo(pts[j], pts[j + 1]); }
  }
  return (icons[name] = p);
}

const FONT = `700 11px "Pretendard Variable", Pretendard, sans-serif`, H = 19, ICON = 11, PADX = 6, GAP = 3, SEP = 7;

export function makeDongChips({ G, dongs }) {
  // per city: its 동 that own tiles, each with up to three tiles to try (nearest the middle of its tiles first)
  const spots = new Map();
  function spotsOf(c) {
    let a = spots.get(c.id);
    if (a || !dongs.list || !dongs.tiles) return a || [];
    a = [];
    const own = new Set(c.cells); // (a 동's tile the grid gives to a neighbouring city is left to that city)
    for (const k of dongs.of[c.id] || []) {
      const cells = dongs.cells[k].filter((i) => own.has(i));
      if (!cells?.length) continue;
      let mx = 0, my = 0;
      for (const i of cells) { mx += G.cx[i]; my += G.cy[i]; }
      mx /= cells.length; my /= cells.length;
      const near = [...cells].sort((i, j) => (G.cx[i] - mx) ** 2 + (G.cy[i] - my) ** 2 - (G.cx[j] - mx) ** 2 - (G.cy[j] - my) ** 2).slice(0, 3);
      a.push({ k, n: cells.length, near });
    }
    a.sort((x, y) => dongs.list[y.k].pop - dongs.list[x.k].pop); // the biggest 동 first, should two want one spot
    spots.set(c.id, a);
    return a;
  }

  let hits = [];
  // lays the chips out (claiming boxes in the placer) and returns the function that paints them; s = px per hex radius
  function layout(ctx, { city, s, toScreen, vw, vh, placer, lens, current }) {
    hits = [];
    if (!city || s < 6) return () => {};
    const list = spotsOf(city);
    if (!list.length) return () => {};
    const [field, icon, fmtStat] = statFor(lens);
    const out = [];
    ctx.save(); ctx.font = FONT;
    for (const sp of list) {
      if (Math.sqrt(sp.n) * s < 24) continue; // a 동 this small on screen would be all chip (big rural 동 show sooner)
      const d = dongs.list[sp.k], v = d[field];
      const a = "≈" + fmtKo(Math.round(d.pop / 100) * 100), b = v == null || Number.isNaN(v) ? "–" : fmtStat(v);
      const wa = ctx.measureText(a).width, wb = ctx.measureText(b).width;
      const w = Math.ceil(PADX * 2 + ICON + GAP + wa + SEP + ICON + GAP + wb);
      for (const i of sp.near) {
        const [x, y0] = toScreen(G.cx[i], G.cy[i]), y = y0 + Math.min(0.3 * s, 14); // a little below the middle of the tile
        if (x < -w || x > vw + w || y < -H || y > vh + H) break;
        const box = [x - w / 2, y - H / 2, x + w / 2, y + H / 2];
        if (box[0] < 2 || box[2] > vw - 2 || box[1] < 2 || box[3] > vh - 2) continue;
        if (!placer.tryPlace(box, "dong", d.name)) continue;
        out.push({ k: sp.k, box, a, b, wa, icon, on: current === sp.k });
        hits.push({ k: sp.k, box, name: d.name });
        break;
      }
    }
    ctx.restore();
    return () => {
      ctx.save(); ctx.font = FONT; ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.lineJoin = "round"; ctx.lineCap = "round";
      for (const c of out) {
        const [x0, y0, x1, y1] = c.box, ym = (y0 + y1) / 2;
        ctx.beginPath(); ctx.roundRect(x0, y0, x1 - x0, y1 - y0, H / 2);
        ctx.fillStyle = c.on ? "rgba(31,46,58,.96)" : "rgba(15,23,30,.84)"; ctx.fill();
        ctx.strokeStyle = c.on ? UI.nacre : "rgba(232,239,233,.28)"; ctx.lineWidth = c.on ? 1.6 : 1; ctx.stroke();
        let x = x0 + PADX;
        const pict = (name) => {
          ctx.save(); ctx.translate(x, ym - ICON / 2); ctx.scale(ICON / 24, ICON / 24);
          ctx.strokeStyle = UI.pearlDim; ctx.lineWidth = 2.4; ctx.stroke(iconPath(name)); ctx.restore();
          x += ICON + GAP;
        };
        pict("users");
        ctx.fillStyle = UI.pearl; ctx.fillText(c.a, x, ym + 0.5); x += c.wa + SEP;
        pict(c.icon);
        ctx.fillText(c.b, x, ym + 0.5);
      }
      ctx.restore();
    };
  }
  const hit = (x, y) => hits.find((h) => x >= h.box[0] && x <= h.box[2] && y >= h.box[1] && y <= h.box[3]) || null;
  return { layout, hit, get hits() { return hits; } };
}
