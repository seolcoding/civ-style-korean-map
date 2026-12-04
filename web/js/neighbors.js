// 이웃 나라, lightly (data/neighbors.json from scripts/neighbors.py): the main cities and top-level divisions of 북한,
// 중국 and 일본 over the muted surrounding land. Background only: no statistics, nothing to click, quiet colours, and
// placed after every Korean name (placer kind "neighbor", the lowest priority) so they never take a Korean name's spot.
// Province names show when zoomed out; smaller cities join as the view comes closer.

// zoom (zs: px per 2.5 km) from which each city rank is named; province names only up to REGION_MAX
export const CITY_MIN = { 1: 0, 2: 1.6, 3: 3.2 };
export const REGION_MAX = 4.5;

// faint dashed division lines, drawn in world units into the cached map layer (built once as one Path2D)
export function drawNeighborLines(ctx, N, s) {
  if (!N?.lines?.length) return;
  N.path ||= N.lines.reduce((p, l) => { p.moveTo(l[0], l[1]); for (let j = 2; j < l.length; j += 2) p.lineTo(l[j], l[j + 1]); return p; }, new Path2D());
  ctx.save();
  ctx.setLineDash([3 / s, 3 / s]);
  ctx.strokeStyle = "rgba(242,234,216,.2)"; ctx.lineWidth = 1 / s;
  ctx.stroke(N.path);
  ctx.restore();
}

// names in screen space; returns nothing to click
export function drawNeighborLabels(ctx, N, { toScreen, vw, vh, zs, placer }) {
  if (!N) return;
  ctx.save();
  ctx.textBaseline = "middle";
  if (zs <= REGION_MAX) { // 평안북도, 랴오닝성, 후쿠오카현 …: spaced, pale, centred on the division
    ctx.textAlign = "center";
    ctx.font = `400 11px "Gowun Batang", serif`;
    if ("letterSpacing" in ctx) ctx.letterSpacing = "3px";
    ctx.fillStyle = "rgba(242,234,216,.32)";
    for (const r of N.regions) {
      const [x, y] = toScreen(r.x, r.y);
      if (x < 0 || y < 0 || x > vw || y > vh) continue;
      const tw = ctx.measureText(r.text).width;
      if (!placer.tryPlace([x - tw / 2 - 2, y - 7, x + tw / 2 + 2, y + 7], "neighbor", r.text)) continue;
      ctx.fillText(r.text, x, y);
    }
    if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
  }
  ctx.textAlign = "left";
  for (const c of N.cities) { // a small open square and the name beside it (right, else left)
    if (zs < CITY_MIN[c.rank]) continue;
    const [x, y] = toScreen(c.x, c.y);
    if (x < 4 || y < 4 || x > vw - 4 || y > vh - 4) continue;
    const big = c.rank === 1, size = big ? 12 : c.rank === 2 ? 11 : 10, m = big ? 3 : 2.2;
    ctx.font = `${big ? 700 : 400} ${size}px "Gowun Batang", serif`;
    const tw = ctx.measureText(c.text).width;
    const right = [x + m + 3, y - size / 2 - 1, x + m + 5 + tw, y + size / 2 + 1], left = [x - m - 5 - tw, right[1], x - m - 3, right[3]];
    const mark = [x - m - 1, y - m - 1, x + m + 1, y + m + 1];
    if (!placer.free(mark)) continue;
    const box = [right, left].find((b) => b[0] > 0 && b[2] < vw && placer.free(b));
    if (!box) continue;
    placer.add(box, "neighbor", c.text); placer.add(mark, "neighbor", c.text);
    ctx.lineWidth = 1; ctx.strokeStyle = big ? "rgba(242,234,216,.7)" : "rgba(242,234,216,.5)";
    ctx.fillStyle = "rgba(20,17,12,.45)";
    ctx.fillRect(x - m, y - m, m * 2, m * 2); ctx.strokeRect(x - m, y - m, m * 2, m * 2);
    ctx.lineWidth = 2.5; ctx.strokeStyle = "rgba(20,17,12,.45)"; ctx.strokeText(c.text, box[0] + 1, y);
    ctx.fillStyle = big ? "rgba(242,234,216,.8)" : c.rank === 2 ? "rgba(242,234,216,.66)" : "rgba(242,234,216,.54)";
    ctx.fillText(c.text, box[0] + 1, y);
  }
  ctx.restore();
}
