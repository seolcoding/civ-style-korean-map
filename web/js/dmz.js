// 휴전선 as a land border (data/dmz.json from scripts/dmz.py). The grid ends a little south of the line, and the tiles
// past it used to be drawn as coast water with a shore line, so the DMZ looked like a river between two countries.
// Now those tiles are left clear (the land under them shows), South Korean land between the grid and the line is
// filled as quiet land, and the line itself is drawn as a national border. The 한강 하구 중립수역 stays water.
// Everything here is drawn into the cached map layer, from Path2D objects built once.

const GAP_LAND = "#4a5a45"; // between the grid's terrain and the muted neighbouring land: land, but without data

// once the data is in: the skipped tiles are no longer coast (no light water, no 물결무늬, no shore line against them)
export function applyDmz(W, G, D) {
  if (!D?.skip?.length) return;
  const skip = new Set();
  let a = 0;
  for (const d of D.skip) skip.add((a += d));
  for (const i of skip) if (W.owner[i] < 0) W.terrain[i] = 0;
  G.notSea = skip;
  G.edgesDone = false; // the coast edges are walked again without them (world.js)
  D.skipSet = skip;
}

const pathOf = (lines, close) => lines.reduce((p, l) => {
  p.moveTo(l[0], l[1]);
  for (let j = 2; j < l.length; j += 2) p.lineTo(l[j], l[j + 1]);
  if (close) p.closePath();
  return p;
}, new Path2D());

// under the grid: the strip of South Korean land up to the line
export function drawDmzLand(ctx, D) {
  if (!D?.gap?.length) return;
  D.gapPath ||= pathOf(D.gap, true);
  ctx.fillStyle = GAP_LAND; ctx.fill(D.gapPath);
}

// over the grid: the line, as a land border (a dark casing under a pale dash, like a national border on a road atlas)
export function drawDmzLine(ctx, D, s, zs) {
  if (!D?.mdl?.length) return;
  D.linePath ||= pathOf(D.mdl, false);
  const w = zs > 6 ? 2.4 : 1.6;
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(20,24,22,.55)"; ctx.lineWidth = (w + 1.6) / s; ctx.stroke(D.linePath);
  ctx.setLineDash([6 / s, 3 / s, 1.5 / s, 3 / s]); // 一点鎖線, the usual mark of a national border
  ctx.strokeStyle = "rgba(242,234,216,.85)"; ctx.lineWidth = w / s; ctx.stroke(D.linePath);
  ctx.restore();
}

// is this off-grid tile land around the line (for the sea tooltip)?
export const onDmzLand = (D, i) => !!D?.skipSet?.has(i);
