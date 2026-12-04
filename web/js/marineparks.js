// 해상·해안 국립공원의 바다 구역: 한려해상·다도해해상·태안해안·변산반도 are mostly sea, but the grid keeps only land
// tiles, so their islands floated alone. data/marine_parks.json adds each park's sea tiles (an approximate area grown
// from the park's shore to the size of its boundary; scripts/marine_parks.py). Drawn as a light 옥빛 wash with the
// same dashed green line the land parks have, and named when the pointer is over it.

export function makeMarineParks(doc, { W, G, parks }) {
  const byCell = new Map(); // sea tile → its record
  for (const m of doc.parks) {
    m.cells = m.sea_cells;
    for (const c of m.cells) byCell.set(c, m);
    const pk = parks?.[m.park];
    if (pk) pk.marine = m; // the park's tooltip reads it (logos.js)
  }
  // outline: sides of a sea tile that face neither the same park's sea nor its land
  const edges = [];
  for (const m of doc.parks) {
    const own = (j) => byCell.get(j) === m || (W.park && W.park[j] === m.park);
    for (const i of m.cells) for (const j of G.nb(i)) if (!own(j)) edges.push(...G.edge(i, j));
  }
  // the land parks' outline again, now without the shore a marine park shares with its own sea
  if (W.park) for (let i = 0; i < G.n; i++) {
    const p = W.park[i];
    if (p < 0) continue;
    for (const j of G.nb(i)) if (W.park[j] !== p && byCell.get(j)?.park !== p) edges.push(...G.edge(i, j));
  }
  const edgeArr = new Float32Array(edges);
  G.parkEdges = edgeArr; G.parksDone = true; // drawn where the park outlines always were (app.js, boot.js)
  return {
    // under the land: after the sea bands, before the tiles (world transform set)
    fill(ctx, s, { r0, r1, c0, c1 }) {
      const k = G.corners;
      ctx.beginPath();
      for (const m of doc.parks) for (const i of m.cells) {
        const r = (i / W.cols) | 0, c = i - r * W.cols;
        if (r < r0 || r > r1 || c < c0 || c > c1) continue;
        const x = G.cx[i], y = G.cy[i];
        ctx.moveTo(x + k[0][0] * 1.02, y + k[0][1] * 1.02);
        for (let j = 1; j < 6; j++) ctx.lineTo(x + k[j][0] * 1.02, y + k[j][1] * 1.02);
        ctx.closePath();
      }
      ctx.fillStyle = "rgba(150,226,170,.30)"; ctx.fill();
    },
    at: (i) => byCell.get(i) || null,
    tipHtml(m) {
      return `<div class="t-head">${m.name}</div><div class="t-sub">${m.kind === "해상" ? "해상" : "해안"} 국립공원 · ${m.designated}년 지정</div><div class="t-sub">바다 구역 (대략)</div>`;
    },
  };
}
