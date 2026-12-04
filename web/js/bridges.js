// A landmark bridge drawn along its real line (data from OpenStreetMap, shaped by scripts/bridge_geom.py): the deck
// from shore to shore on its piers, the approach spans, the cable-stayed or suspension main spans with their towers
// where they really stand and their cables, the arches or trusses of the 한강 bridges, and the stretch that runs
// under the sea (거가대교's immersed tunnel) as a faint line under the water between its two portals.
// lm.path is the centre line in world units (km); lm.kinds has one letter for each stretch of it (r road on land,
// b approach deck, m main spans, t tunnel); lm.mains lists the main sections, with tower positions as distances
// along the path and the towers' real height. Heights are drawn taller than life (vex) so a 200 m tower still reads at
// map scale; everything along the ground is true to scale.

const STEEL = { arch: "#c94f3d", truss: "#4f6f8f" };

// distances along the path, and the point / direction at a distance
function measure(lm) {
  if (lm._cum) return lm._cum;
  const p = lm.path, cum = [0];
  for (let j = 1; j < p.length; j++) cum.push(cum[j - 1] + Math.hypot(p[j][0] - p[j - 1][0], p[j][1] - p[j - 1][1]));
  return (lm._cum = cum);
}
export function pathAt(lm, d) {
  const p = lm.path, cum = measure(lm);
  let j = 1; while (j < p.length - 1 && cum[j] < d) j++;
  const a = p[j - 1], b = p[j], L = cum[j] - cum[j - 1] || 1, f = Math.max(0, Math.min(1, (d - cum[j - 1]) / L));
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, (b[0] - a[0]) / L, (b[1] - a[1]) / L];
}
export const pathLength = (lm) => { const c = measure(lm); return c[c.length - 1]; };

// the runs of the path that are deck above the water or road on land (not the tunnel), as lists of world points:
// life.js drives its cars along these
export function deckRuns(lm) {
  const out = []; let run = null;
  for (let j = 0; j < lm.kinds.length; j++) {
    if (lm.kinds[j] === "t") { run = null; continue; }
    if (!run) out.push((run = [lm.path[j]]));
    run.push(lm.path[j + 1]);
  }
  return out;
}

// draw `lm` with toScreen (world → screen px) at pxkm screen px per km. opts.focus: 도시 뷰 (the deck stands at deckZ
// km above the water at true scale, so life.js's cars sit on it). Returns { mid, top, hits } — the screen point to
// hang the name from, the highest point drawn above it, and points along the deck for the tooltip.
export function drawBridge(ctx, lm, toScreen, pxkm, opts = {}) {
  const { focus = false, deckZ = 0.08 } = opts;
  const P = lm.path, K = lm.kinds, n = P.length, cum = measure(lm);
  const S = P.map(([x, y]) => toScreen(x, y));
  // deck width and lift above the water, in px
  const w = focus ? Math.max(5, pxkm * 0.13) : Math.max(2.2, Math.min(6.5, 1.5 + pxkm * 0.05));
  const lift = focus ? deckZ * pxkm : Math.max(1.2, Math.min(7, pxkm * 0.06));
  const vex = focus ? 2.4 : 5; // towers: how much taller than life
  // each point's lift: on the deck, except where the deck meets the land or the tunnel (a ramp over one stretch)
  const up = S.map((_, j) => {
    const a = K[j - 1], b = K[j];
    const deck = (k) => k === "b" || k === "m";
    if ((a !== undefined && !deck(a)) || (b !== undefined && !deck(b))) return 0;
    return lift;
  });
  const seg = (j) => [S[j], S[j + 1]];
  const runs = (test) => { // consecutive stretches passing `test`, as index ranges [j0, j1] of points
    const out = []; let r = null;
    for (let j = 0; j < K.length; j++) { if (test(K[j])) { if (r) r[1] = j + 1; else out.push((r = [j, j + 1])); } else r = null; }
    return out;
  };
  const strokeRun = ([j0, j1], dy = (j) => up[j], dx = 0, extra = 0) => {
    ctx.beginPath();
    for (let j = j0; j <= j1; j++) { const x = S[j][0] + dx, y = S[j][1] - dy(j) + extra; j === j0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
    ctx.stroke();
  };
  ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";

  // the tunnel: a darker band in the water and a dashed line, with a portal at each end
  for (const r of runs((k) => k === "t")) {
    ctx.strokeStyle = "rgba(8,26,44,.38)"; ctx.lineWidth = w * 2.4; strokeRun(r, () => 0);
    ctx.setLineDash([Math.max(3, w * 1.6), Math.max(2, w * 1.2)]);
    ctx.strokeStyle = "rgba(214,232,244,.72)"; ctx.lineWidth = Math.max(1.2, w * 0.55); strokeRun(r, () => 0);
    ctx.setLineDash([]);
    for (const j of [r[0], r[1]]) {
      const [x, y] = S[j], o = j === r[0] ? S[Math.min(n - 1, j + 1)] : S[Math.max(0, j - 1)];
      const a = Math.atan2(o[1] - y, o[0] - x), R = Math.max(2.4, w * 1.05);
      ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      ctx.fillStyle = "#d9d4c6"; ctx.fillRect(-R * 1.1, -R * 1.15, R * 1.6, R * 2.3); // the portal building
      ctx.fillStyle = "#26292d"; ctx.beginPath(); ctx.arc(R * 0.5, 0, R * 0.72, -Math.PI / 2, Math.PI / 2); ctx.fill(); // its mouth, toward the tunnel
      ctx.restore();
    }
  }
  // the small islands it crosses between its parts (거가대교's 대죽도·중죽도·저도) are too small for a 1 km tile: a
  // little islet of rock and pine under the road
  for (const r of runs((k) => k === "r")) {
    if (r[0] === 0 || r[1] === n - 1) continue;
    ctx.strokeStyle = "#cdbb8e"; ctx.lineWidth = Math.max(7, w * 3.4); strokeRun(r, () => 0);
    ctx.strokeStyle = "#5f7f45"; ctx.lineWidth = Math.max(4.5, w * 2.5); strokeRun(r, () => 0);
  }
  // roads on land (islands it crosses, the run up to the shore)
  for (const r of runs((k) => k === "r")) {
    ctx.strokeStyle = "rgba(24,26,28,.55)"; ctx.lineWidth = w + 1.6; strokeRun(r);
    ctx.strokeStyle = "#cfc9ba"; ctx.lineWidth = w * 0.8; strokeRun(r);
  }
  const decks = runs((k) => k === "b" || k === "m");
  // shadow on the water, cast down and to the right by the deck's height
  ctx.strokeStyle = "rgba(8,18,30,.32)"; ctx.lineWidth = w;
  for (const r of decks) strokeRun(r, () => 0, lift * 0.55 + 1, lift * 0.25 + 1);
  // piers, where the deck is long enough on screen to show them
  const pierGap = focus ? Math.max(14, pxkm * 0.12) : 9;
  if (lift >= 2) for (const [j0, j1] of decks) {
    const L = cum[j1] - cum[j0], np = Math.floor((L * pxkm) / pierGap);
    ctx.fillStyle = "#7f7c74";
    for (let q = 1; q < np; q++) {
      const d = cum[j0] + (L * q) / np, [x, y] = toScreen(...pathAt(lm, d).slice(0, 2));
      ctx.fillRect(x - Math.max(0.6, w * 0.12), y - lift, Math.max(1.2, w * 0.24), lift);
    }
  }
  // the deck: dark edge, its side (도시 뷰), its top, kerbs and a centre line when there is room
  const deckCol = lm.color || "#e9e6dc";
  for (const r of decks) {
    ctx.strokeStyle = "rgba(20,22,26,.75)"; ctx.lineWidth = w + 1.8; strokeRun(r);
    if (focus) { ctx.strokeStyle = "#6f6b63"; ctx.lineWidth = w; strokeRun(r, (j) => up[j] - Math.max(2, pxkm * 0.03)); ctx.strokeStyle = "#5b5f66"; ctx.lineWidth = w; strokeRun(r); }
    else { ctx.strokeStyle = deckCol; ctx.lineWidth = w; strokeRun(r); }
    if (w >= 4) {
      ctx.setLineDash([Math.max(2, w * 0.5), Math.max(2, w * 0.5)]);
      ctx.strokeStyle = focus ? "rgba(246,220,120,.8)" : "rgba(120,116,104,.75)"; ctx.lineWidth = Math.max(0.6, w * 0.1); strokeRun(r);
      ctx.setLineDash([]);
    }
  }
  if (focus) for (const r of decks) { // kerbs in the bridge's colour along both edges
    ctx.strokeStyle = deckCol; ctx.lineWidth = Math.max(1, pxkm * 0.012);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      for (let j = r[0]; j <= r[1]; j++) {
        const a = S[Math.max(0, j - 1)], b = S[Math.min(n - 1, j + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const x = S[j][0] - ((b[1] - a[1]) / L) * (w / 2) * side, y = S[j][1] + ((b[0] - a[0]) / L) * (w / 2) * side - up[j];
        j === r[0] ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  // a screen point d km along the path, h px above the deck, o px to the side
  const at = (d, h = 0, o = 0) => {
    const [x, y, ux, uy] = pathAt(lm, d), [sx, sy] = toScreen(x, y), [sx2, sy2] = toScreen(x + ux * 0.01, y + uy * 0.01);
    const L = Math.hypot(sx2 - sx, sy2 - sy) || 1;
    return [sx - ((sy2 - sy) / L) * o, sy + ((sx2 - sx) / L) * o - h - (lift > 0 ? lift : 0)];
  };
  const line = (pts, col, lw) => { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]); ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.stroke(); };
  let top = lift + w / 2;
  const lw = Math.max(0.8, Math.min(2.2, pxkm * (focus ? 0.014 : 0.03)));

  // arches (성산·한강·동작대교) and trusses (성수대교·한강철교) along the deck, once there is room for them
  const style = lm.sprite;
  if ((style === "arch" || style === "truss") && pxkm >= (focus ? 0 : 14)) {
    const steel = STEEL[style];
    for (const [j0, j1] of decks) {
      const L = cum[j1] - cum[j0], nsp = Math.max(2, Math.round((L * pxkm) / (focus ? Math.max(40, pxkm * 0.35) : 26)));
      const H = style === "arch" ? Math.min(26, ((L * pxkm) / nsp) * 0.32) : Math.min(14, ((L * pxkm) / nsp) * 0.22);
      top = Math.max(top, lift + H);
      for (const o of [-w * 0.4, w * 0.4]) {
        if (style === "arch") for (let q = 0; q < nsp; q++) {
          const pts = []; for (let f = 0; f <= 10; f++) pts.push(at(cum[j0] + (L * (q + f / 10)) / nsp, Math.sin((Math.PI * f) / 10) * H, o));
          line(pts, steel, lw * 1.3);
        } else {
          line([at(cum[j0] + L * 0.01, H, o), at(cum[j1] - L * 0.01, H, o)], steel, lw);
          const pts = []; for (let q = 0; q <= nsp * 3; q++) pts.push(at(cum[j0] + L * (0.01 + (0.98 * q) / (nsp * 3)), q % 2 ? H : 0, o));
          line(pts, steel, lw * 0.8);
        }
      }
    }
  }
  // the main sections: cables, then the towers over them
  for (const m of lm.mains || []) {
    const H = Math.max(focus ? 18 : 7, Math.min(focus ? 220 : 64, m.h * pxkm * vex)), susp = m.t === "s";
    top = Math.max(top, lift + H);
    const tw = m.tw, legO = Math.max(1.2, w * 0.45), tcol = susp ? "#d8d2c2" : "#efebe1";
    const cableCol = "rgba(244,240,230,.85)";
    if (susp) {
      // main cables: from the anchor at each end of the section over the towers, sagging to just above the deck
      for (const o of [-legO, legO]) {
        const pts = [], N = 48;
        for (let q = 0; q <= N; q++) {
          const d = m.a + ((m.b - m.a) * q) / N; let h;
          if (tw.length === 2 && Math.abs(tw[0] - m.a) < 1e-3) h = H * (0.12 + 0.88 * ((2 * (d - m.a)) / (m.b - m.a) - 1) ** 2); // single span (울산대교)
          else if (d <= tw[0]) h = H * ((d - m.a) / (tw[0] - m.a || 1)) ** 1.5;
          else if (d >= tw[tw.length - 1]) h = H * ((m.b - d) / (m.b - tw[tw.length - 1] || 1)) ** 1.5;
          else { const k = tw.findIndex((t) => t >= d), t0 = tw[k - 1], t1 = tw[k], f = (d - t0) / (t1 - t0); h = H * (0.1 + 0.9 * (2 * f - 1) ** 2); }
          pts.push([d, h]);
        }
        line(pts.map(([d, h]) => at(d, h, o)), "#e8e2d4", lw * 1.1);
        const every = Math.max(1, Math.round(N / Math.max(6, ((m.b - m.a) * pxkm) / 7)));
        for (let q = every; q < N; q += every) { const [d, h] = pts[q]; if (h > H * 0.08) line([at(d, h, o), at(d, 0, o)], "rgba(232,226,212,.55)", lw * 0.45); }
      }
    } else {
      // stay cables: a fan from each tower to the deck, out to halfway to the next tower or the section's end
      for (let q = 0; q < tw.length; q++) {
        const back = q ? (tw[q] - tw[q - 1]) / 2 : tw[q] - m.a, fwd = q < tw.length - 1 ? (tw[q + 1] - tw[q]) / 2 : m.b - tw[q];
        const nc = Math.max(3, Math.min(9, Math.round((Math.max(back, fwd) * pxkm) / 6)));
        for (const o of [-legO * 0.5, legO * 0.5]) for (let c = 1; c <= nc; c++) {
          const top0 = at(tw[q], H * (0.62 + (0.34 * c) / nc), o);
          line([top0, at(tw[q] - (back * 0.95 * c) / nc, 0, o)], cableCol, lw * 0.45);
          line([top0, at(tw[q] + (fwd * 0.95 * c) / nc, 0, o)], cableCol, lw * 0.45);
        }
      }
    }
    for (const d of tw) { // the towers: two legs (an A for a cable-stayed tower) and a cross beam
      const footL = at(d, -1, -legO * 1.3), footR = at(d, -1, legO * 1.3);
      const topL = at(d, H, susp ? -legO : -legO * 0.25), topR = at(d, H, susp ? legO : legO * 0.25);
      ctx.strokeStyle = "rgba(20,22,26,.7)"; ctx.lineWidth = lw * 3.4;
      for (const [f, t] of [[footL, topL], [footR, topR]]) { ctx.beginPath(); ctx.moveTo(f[0], f[1]); ctx.lineTo(t[0], t[1]); ctx.stroke(); }
      for (const [f, t] of [[footL, topL], [footR, topR]]) line([f, t], tcol, lw * 2.1);
      line([at(d, H * (susp ? 0.82 : 0.7), -legO * (susp ? 1 : 0.55)), at(d, H * (susp ? 0.82 : 0.7), legO * (susp ? 1 : 0.55))], tcol, lw * 1.6);
      if (susp) line([at(d, H * 0.45, -legO * 1.15), at(d, H * 0.45, legO * 1.15)], tcol, lw * 1.4);
      const cap = at(d, H + 1.5, 0); ctx.fillStyle = "#c94f3d"; ctx.beginPath(); ctx.arc(cap[0], cap[1], Math.max(0.9, lw * 0.8), 0, 6.283); ctx.fill(); // aviation light
    }
  }
  if (lm.accent === "fountain" && decks.length && (focus || pxkm >= 14)) { // 반포대교 달빛무지개분수: rainbow arcs from the deck's side
    const cols = ["#ff6b6b", "#ffd166", "#6bd08f", "#6bb7ff", "#b48ae6"], [j0, j1] = decks[0], L = cum[j1] - cum[j0];
    ctx.lineWidth = Math.max(1, w * 0.18); ctx.globalAlpha = 0.65;
    for (let j = 0; j < 12; j++) {
      const d = cum[j0] + L * (0.15 + (0.7 * j) / 11), p = at(d, 0, w / 2), q = at(d, -lift, w / 2 + w * 1.6);
      ctx.strokeStyle = cols[j % cols.length]; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.quadraticCurveTo(q[0], p[1] - w * 0.4, q[0], q[1]); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  // where to hang the name: under the middle of the main span if there is one, else the middle of the deck
  const L = pathLength(lm), mm = lm.mains?.length ? lm.mains.reduce((a, b) => (b.b - b.a > a.b - a.a ? b : a)) : null;
  const dm = mm ? (mm.a + mm.b) / 2 : decks.length ? (cum[decks[0][0]] + cum[decks[decks.length - 1][1]]) / 2 : L / 2;
  const mid = at(dm, -lift, 0);
  const hits = [];
  const stepKm = Math.max(0.05, 26 / pxkm);
  for (let d = 0; d <= L; d += stepKm) hits.push(at(d, 0, 0));
  return { mid, top, hits, w };
}
