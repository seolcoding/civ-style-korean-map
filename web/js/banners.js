// City and 시도 banners: where each goes (claiming its place in the placer, largest first, so the big places win a
// contested spot) and the function that paints them all. app.js decides the order and what figure a banner shows.
import { bannerLabel, measureBanner, paintBanner, paintPin } from "./banner.js";
import { PROV_COLORS, inkOn } from "./palettes.js";

// order: the cities (or 시도, unitP) to try, first the open city (first) and its neighbours; figure(c): its chip
export function placeBanners(ctx, { order, first, unitP, figure, s, toScreen, G, vw, vh, placer, LG, selected, province }) {
  const roundRect = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
  const hit = (b) => !placer.free(b);
  const leads = [], todo = [], hits = [];
  // phones in 시도 mode: sixteen named banners do not fit a 390px map, so each 시도 gets a chip with its value alone on
  // its pin, largest first; one that would cover another is left out (a tap on the 시도 and the ranking still reach it)
  const compact = unitP && vw <= 760;
  for (const c of order) {
    const [x, y] = toScreen(G.cx[c.centre], G.cy[c.centre]);
    if (x < -80 || y < -30 || x > vw + 80 || y > vh + 30) continue;
    const big = unitP || c.population > 1e6;
    const label = unitP ? c.short : bannerLabel(c);
    const fig = figure(c);
    const mb = measureBanner(ctx, label, fig, big), sizeW = mb.sizeW, h = mb.h; // (banner.js: the plate boot.js drew)
    const w = compact ? sizeW : mb.w;
    const logoW = compact ? 0 : unitP ? (vw > 760 && LG.provEntry(c.id) ? h * 0.95 : 0) : LG.cityEntry(c) ? h * 0.95 : 0; // (entry only: the image is fetched when the banner is actually drawn) // the emblem sits left of the banner
    const gap = Math.max(4, s * 0.6);
    // 시도 banners are all shown: one that would cover another moves below, right or left of its pin
    const spots = [compact ? [x - w / 2, y - h / 2] : [x - w / 2, y - h - gap]];
    if (compact) { /* on the pin or not at all */ }
    else if (!unitP) { if (c === first || placer.boxes.some((q) => q.kind === "wonder" && Math.abs(q.box[0] + q.box[2] - 2 * x) < w + 24 && Math.abs(q.box[1] + q.box[3] - 2 * y) < 2 * (h + gap) + 24)) spots.push([x - w / 2, y + gap + 1], [x + gap + logoW, y - h / 2], [x - w - gap, y - h / 2]); } // beside or below its pin only when a wonder holds the place above (the open city may always)
    else for (const d of [1, 2.2, 3.4, 4.6, 6, 8]) { // rings of places around the pin, nearest first
      const dy = (h + 4) * d, dx = w / 2 + gap + logoW + (d - 1) * 14;
      spots.push([x - w / 2, y + gap + dy - h - 4], [x + gap + logoW + (d - 1) * 14, y - h / 2], [x - w - gap - (d - 1) * 14, y - h / 2], [x - w / 2, y - gap - dy - (d > 1 ? 0 : h)],
        [x - w / 2 + dx, y - h / 2 - dy], [x - w / 2 - dx, y - h / 2 - dy], [x - w / 2 + dx, y - h / 2 + dy], [x - w / 2 - dx, y - h / 2 + dy]);
    }
    let bx, by, box = null;
    for (const [sx, sy] of spots) {
      const b = [sx - 2 - logoW, sy - 2, sx + w + 2, sy + h + 2]; // left edge includes the logo emblem, if any
      if (unitP && (((b[0] < 2 || b[2] > vw - 2) && x > 40 && x < vw - 40) || ((b[1] < 2 || b[3] > vh - 2) && y > 30 && y < vh - 30))) continue; // a 시도 banner stays whole on screen
      if (!unitP && b[1] < 0 && b[3] > 0) continue; // never a name cut in half under the top bar
      if (!hit(b)) { bx = sx; by = sy; box = b; break; }
    }
    if (!box) { if (!unitP || compact) continue; [bx, by] = spots[0]; box = [bx - 2 - logoW, by - 2, bx + w + 2, by + h + 2]; }
    if (!unitP && s < 4 && c.population < 3e5) continue;
    placer.add(box, c === first ? "selected" : "banner", c.name);
    if (!compact) placer.tryPlace([x - 3, y - 3, x + 3, y + 3], "pin", c.name);
    const pc = PROV_COLORS[unitP ? c.id : c.province] || "#777";
    if (unitP && (bx !== spots[0][0] || by !== spots[0][1])) leads.push(() => { // a moved banner keeps a line to its pin
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(Math.min(bx + w, Math.max(bx, x)), Math.min(by + h, Math.max(by, y)));
      ctx.strokeStyle = "rgba(15,23,30,.9)"; ctx.lineWidth = 3; ctx.stroke(); ctx.strokeStyle = "rgba(232,239,233,.9)"; ctx.lineWidth = 1.2; ctx.stroke();
    });
    if (compact) todo.push(() => {
      ctx.fillStyle = pc; roundRect(bx, by, w, h, 4); ctx.fill();
      ctx.strokeStyle = province === c ? "#e8efe9" : "rgba(15,23,30,.9)"; ctx.lineWidth = province === c ? 2 : 1.2; ctx.stroke();
      ctx.fillStyle = inkOn(pc); ctx.font = `700 11.5px Pretendard Variable, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(fig, bx + w / 2, by + h / 2 + 0.5);
    });
    else todo.push(() => {
    paintBanner(ctx, { bx, by, w, h, sizeW, big, fig, label, pc, on: unitP ? province === c : selected === c });
    if (unitP) { if (logoW) LG.drawProvEmblem(ctx, c.id, bx - h * 0.5, by + h / 2, h * 0.44, pc); }
    else LG.drawCityEmblem(ctx, c, bx - h * 0.5, by + h / 2, h * 0.44, pc);
    paintPin(ctx, x, y, s, pc); // pin to the centre hex
    });
    hits.push(unitP ? { box, prov: c } : { box, city: c });
  }
  return { hits, paint: () => { for (const f of leads) f(); for (const f of todo) f(); } };
}
