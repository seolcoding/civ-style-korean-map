// 바다 수심 (해저 지형): the sea drawn by depth, like the colour layers of a 해도 (chart), with 등심선 (isobaths).
//
// data/bathymetry.json holds, for each depth level, the rings of the sea deeper than it (world units, flat x,y pairs).
// Filled shallow to deep they make the bands; stroked they are the isobaths. Everything sits under the land.
// Light 쪽빛 (indigo) shallows over the 대륙붕 darkening to the deep 동해 basin.

// band colours: index 0 is the sea shallower than the first level (the background), then one per level
export const SEA_BANDS = ["#2d6283", "#295a7a", "#255270", "#214a66", "#1d415b", "#193951", "#163148", "#132a3f", "#102336"];

export function makeSeabed(data) {
  const levels = data.bands.map((b) => b.depth);
  const paths = data.bands.map((b) => {
    const p = new Path2D();
    for (const r of b.rings) {
      p.moveTo(r[0], r[1]);
      for (let j = 2; j < r.length; j += 2) p.lineTo(r[j], r[j + 1]);
      p.closePath();
    }
    return p;
  });
  // ring bounding boxes, so a hover test only looks at rings near the pointer
  const boxes = data.bands.map((b) => b.rings.map((r) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let j = 0; j < r.length; j += 2) { const x = r[j], y = r[j + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return [x0, y0, x1, y1];
  }));
  const inside = (r, x, y) => { // even-odd test against one ring
    let c = false;
    for (let a = 0, b = r.length - 2; a < r.length; b = a, a += 2) {
      const xa = r[a], ya = r[a + 1], xb = r[b], yb = r[b + 1];
      if ((ya > y) !== (yb > y) && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) c = !c;
    }
    return c;
  };
  // how many levels the point is deeper than (0 = shallower than the first)
  function bandAt(x, y) {
    let k = 0;
    for (let L = 0; L < levels.length; L++) {
      const rings = data.bands[L].rings, bx = boxes[L];
      let c = false;
      for (let q = 0; q < rings.length; q++) { const b = bx[q]; if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && inside(rings[q], x, y)) c = !c; }
      if (!c) break;
      k = L + 1;
    }
    return k;
  }
  return {
    levels,
    // the bands, under a world transform already set on ctx (the caller has filled the background)
    draw(ctx, s, zs) {
      ctx.fillStyle = SEA_BANDS[0];
      ctx.fillRect(-1e4, -1e4, 3e4, 3e4);
      for (let L = 0; L < paths.length; L++) { ctx.fillStyle = SEA_BANDS[L + 1]; ctx.fill(paths[L], "evenodd"); }
      // 등심선: faint hairlines; the 200 m line (the shelf edge) a little stronger
      if (zs < 1.2) return;
      ctx.lineJoin = "round";
      for (let L = 0; L < paths.length; L++) {
        const shelf = levels[L] === 200;
        ctx.strokeStyle = shelf ? "rgba(214,232,240,.22)" : "rgba(214,232,240,.11)";
        ctx.lineWidth = (shelf ? 1.1 : 0.7) / s;
        ctx.stroke(paths[L]);
      }
    },
    bandAt,
    // "수심 50~100m" for a band index
    label(k) {
      if (k === 0) return `수심 ${levels[0]}m 안쪽`;
      if (k >= levels.length) return `수심 ${levels.at(-1).toLocaleString("ko-KR")}m 넘음`;
      return `수심 ${levels[k - 1].toLocaleString("ko-KR")}~${levels[k].toLocaleString("ko-KR")}m`;
    },
  };
}

// the sea a point belongs to, by the nearest sea name on the map (surround.json labels: 동해·서해·남해·대한해협)
export function seaName(SUR, x, y) {
  let best = null, bd = Infinity;
  for (const l of SUR?.labels || []) {
    if (l.kind !== "sea" && l.kind !== "strait") continue;
    const d = (l.x - x) ** 2 + (l.y - y) ** 2 * (l.kind === "strait" ? 2.5 : 1); // a strait is narrow: reach less far north–south
    if (d < bd) { bd = d; best = l.text; }
  }
  return best;
}
