// 뱃길: the main 연안여객선 routes (data/sea_routes.json, scripts/sea_routes.py) as dashed lines on the sea, with the
// ferries that ply them sailing slowly back and forth on a canvas of their own, and the 물결무늬 (a small wave
// pattern, as on 청자 and 민화 seas) along the shore when close in. Lines and waves go into the map's static picture; the
// ferries run their own loop only while the 지형·행정구역 map is shown and stop when the page is hidden or motion is reduced.

function track(pts) {
  const d = [0];
  for (let j = 1; j < pts.length; j++) d.push(d[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]));
  return { pts, d, len: d[d.length - 1] };
}
function at(tr, u) {
  const { pts, d } = tr;
  u = Math.max(0, Math.min(tr.len, u));
  let j = 1; while (j < d.length - 1 && d[j] < u) j++;
  const a = pts[j - 1], b = pts[j], f = (u - d[j - 1]) / (d[j] - d[j - 1] || 1);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, Math.atan2(b[1] - a[1], b[0] - a[0])];
}

// ---- static: route lines and ports, under the labels (world transform set on ctx) ----
export function drawSeaRoutes(ctx, doc, { s, zs }) {
  if (!doc || zs < 1.6) return;
  ctx.save();
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  ctx.beginPath();
  for (const r of doc.routes) { const l = r.line; ctx.moveTo(l[0][0], l[0][1]); for (let j = 1; j < l.length; j++) ctx.lineTo(l[j][0], l[j][1]); }
  ctx.setLineDash([5 / s, 4 / s]);
  ctx.strokeStyle = "rgba(20,30,40,.35)"; ctx.lineWidth = 2.6 / s; ctx.stroke();
  ctx.strokeStyle = "rgba(242,234,216,.62)"; ctx.lineWidth = 1.2 / s; ctx.stroke();
  ctx.setLineDash([]);
  if (zs >= 4) for (const p of doc.ports) { // 여객선 터미널: a small ring
    ctx.beginPath(); ctx.arc(p.x, p.y, 2.6 / s, 0, Math.PI * 2);
    ctx.fillStyle = "#f2ead8"; ctx.fill(); ctx.lineWidth = 1.2 / s; ctx.strokeStyle = "rgba(20,30,40,.8)"; ctx.stroke();
  }
  ctx.restore();
}

// ---- static: 물결무늬 along the shore, on sea tiles next to land (zoomed in, terrain map) ----
export function drawWaves(ctx, { W, G, r0, r1, c0, c1, s, zs }) {
  if (zs < 7) return;
  ctx.save();
  ctx.beginPath();
  const a = 0.26; // scallop radius (world units)
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const i = r * W.cols + c;
    if (W.owner[i] >= 0 || W.terrain[i] !== 1) continue; // only the coast tiles (sea next to land)
    if ((i * 2654435761) % 7 > 2) continue; // about every third one, so it stays a pattern, not a texture
    const x = G.cx[i] + (((i * 31) % 5) - 2) * 0.08, y = G.cy[i] + (((i * 17) % 5) - 2) * 0.08;
    for (let k = -1; k <= 1; k++) { // three small arcs side by side: ︶︶︶ as on 청자 상감 물결
      ctx.moveTo(x + k * 2 * a - a, y);
      ctx.arc(x + k * 2 * a, y, a, Math.PI, 0, true);
    }
  }
  ctx.strokeStyle = "rgba(222,236,242,.30)"; ctx.lineWidth = 1.1 / s; ctx.lineCap = "round"; ctx.stroke();
  ctx.restore();
}

// ---- moving: the ferries ----
export function makeFerries({ canvas, cam, doc, metrics, active, reducedMotion, getBoxes }) {
  const ctx = canvas.getContext("2d");
  const boats = [];
  doc.routes.forEach((r, k) => {
    const t = track(r.line);
    const n = t.len > 150 ? 2 : 1; // the long 제주·울릉 lines carry two
    for (let j = 0; j < n; j++) boats.push({ t, u: t.len * ((k * 0.37 + j * 0.5) % 1), dir: (k + j) % 2 ? 1 : -1, sp: 2.2 + (k % 3) * 0.4, wait: 0, big: t.len > 150 });
  });
  let raf = 0, last = 0, drawnAt = "", dirty = true;
  const FRAME_MS = 1000 / 30;
  function boat(x, y, h, big, s) {
    const L = Math.max(big ? 1.5 : 1.1, (big ? 13 : 10) / s), Wd = L * 0.34; // never smaller than a few pixels
    ctx.save(); ctx.translate(x, y); ctx.rotate(h);
    // wake
    ctx.strokeStyle = "rgba(235,244,248,.45)"; ctx.lineWidth = L * 0.08; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-L * 0.55, -Wd * 0.3); ctx.lineTo(-L * 1.4, -Wd * 0.9); ctx.moveTo(-L * 0.55, Wd * 0.3); ctx.lineTo(-L * 1.4, Wd * 0.9); ctx.stroke();
    // hull: white, a pointed bow, a 빨강 stripe as on the 연안여객선
    ctx.beginPath(); ctx.moveTo(L * 0.6, 0); ctx.lineTo(L * 0.3, -Wd / 2); ctx.lineTo(-L * 0.5, -Wd / 2); ctx.lineTo(-L * 0.5, Wd / 2); ctx.lineTo(L * 0.3, Wd / 2); ctx.closePath();
    ctx.fillStyle = "#f4f1ea"; ctx.fill(); ctx.lineWidth = L * 0.05; ctx.strokeStyle = "rgba(20,30,40,.85)"; ctx.stroke();
    ctx.fillStyle = "#c2483c"; ctx.fillRect(-L * 0.5, -Wd * 0.08, L * 0.85, Wd * 0.16);
    ctx.fillStyle = "#3f6db3"; ctx.fillRect(-L * 0.3, -Wd * 0.3, L * 0.4, Wd * 0.6); // the cabin
    ctx.restore();
  }
  function frame(now) {
    raf = 0;
    if (!active() || reducedMotion()) { clear(); return; }
    raf = requestAnimationFrame(frame);
    if (document.hidden) { last = 0; return; }
    // 30 frames a second is plenty for a ferry (a frame where the map moved is drawn at once, so they keep to the sea)
    const ck = cam.x + "," + cam.y + "," + cam.s;
    if (last && now - last < FRAME_MS - 2 && ck === drawnAt) return;
    drawnAt = ck;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    const { vw, vh, dpr } = metrics(), s = cam.s;
    const x0 = cam.x - 3, y0 = cam.y - 3, x1 = cam.x + vw / s + 3, y1 = cam.y + vh / s + 3;
    const seen = [];
    for (const b of boats) {
      if (b.wait > 0) b.wait -= dt; // a short stop in port before the way back
      else {
        b.u += b.dir * b.sp * dt;
        if (b.u >= b.t.len || b.u <= 0) { b.u = Math.max(0, Math.min(b.t.len, b.u)); b.dir *= -1; b.wait = 3; }
      }
      const [x, y, h] = at(b.t, b.u);
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1) seen.push([x, y, b.dir > 0 ? h : h + Math.PI, b.big]);
    }
    // no ferry on screen: the layer is left alone once it is clear (wiping a whole-screen canvas 60 times a second for
    // nothing kept the compositor busy for as long as the map was open, and made every drag on the map heavier)
    if (!seen.length && !dirty) return;
    if (canvas.width !== Math.round(vw * dpr) || canvas.height !== Math.round(vh * dpr)) { canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr); }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
    dirty = seen.length > 0;
    if (!dirty) return;
    ctx.setTransform(dpr * s, 0, 0, dpr * s, -cam.x * s * dpr, -cam.y * s * dpr);
    for (const [x, y, h, big] of seen) boat(x, y, h, big, s);
    // nothing over the banners, names and badges drawn on the map below
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const b of getBoxes?.() || []) if (b.kind !== "ui") ctx.clearRect(b.box[0], b.box[1], b.box[2] - b.box[0], b.box[3] - b.box[1]);
  }
  function clear() { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); last = 0; dirty = false; }
  return {
    // called on every map render: starts the loop when the ferries should show (it stops itself otherwise)
    wake() { if (!raf && active() && !reducedMotion()) { last = 0; raf = requestAnimationFrame(frame); } else if (!active()) clear(); },
    get running() { return !!raf; },
    boats,
  };
}
