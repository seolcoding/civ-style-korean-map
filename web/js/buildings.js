// Built-up tiles as little 2.5D skylines (terrain lens, zoomed in): a few extruded blocks per hex, lit top face, two
// shaded sides and a soft shadow, their height from how many people live and work on the tile (tiles pop + jobs).
// Every tile of one density bucket and layout variant looks the same, so each (bucket, variant) is drawn once into a
// sprite at the current zoom bucket and stamped with drawImage; the variant comes from a hash of the cell index, so a
// city keeps its skyline from frame to frame.
const BUCKETS = 8, VARIANTS = 4;
const D0 = 1500, D1 = 60000; // people + jobs per km²: the built-up threshold … the densest 강남 / 중구 cells
const TOP = 2.1, PAD = 0.5; // sprite headroom above the hex (tallest tower) and margin for shadows, in hex radii
const MAXPX = 96; // sprite resolution cap (px per hex radius); deeper zooms scale the sprite up

// isometric footprint: axes e1 = (1, .5), e2 = (-1, .5) around (cx, cy); half-lengths a (along e1) and b (along e2)
export function corners(cx, cy, a, b) {
  return {
    N: [cx - a + b, cy - 0.5 * a - 0.5 * b], E: [cx + a + b, cy + 0.5 * a - 0.5 * b],
    S: [cx + a - b, cy + 0.5 * a + 0.5 * b], W: [cx - a - b, cy - 0.5 * a + 0.5 * b],
  };
}
const poly = (g, pts) => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let j = 1; j < pts.length; j++) g.lineTo(pts[j][0], pts[j][1]); g.closePath(); };
const up = (p, h) => [p[0], p[1] - h];
// convex hull (monotone chain): every shadow wound the same way, so their union fills without holes
function hull(pts) {
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const p of pts) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let j = pts.length - 1; j >= 0; j--) { const p = pts[j]; while (hi.length > 1 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}

// a small deterministic PRNG per (bucket, variant)
function rng(seed) {
  let x = (seed * 2654435761) >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}
const hash = (i) => { let x = (i * 374761393 + 668265263) >>> 0; x = ((x ^ (x >>> 13)) * 1274126177) >>> 0; return (x ^ (x >>> 16)) >>> 0; };

// styles: walls lit side / shaded side / top, plus the roof for houses
export const STYLE = { // (citytiles.js adds its own kinds: school, hospital, office …)
  house: { top: "rgb(236,230,216)", l: "rgb(214,204,186)", r: "rgb(168,158,142)" },
  low: { top: "rgb(214,210,200)", l: "rgb(196,188,174)", r: "rgb(150,144,134)" },
  apt: { top: "rgb(228,230,228)", l: "rgb(222,222,216)", r: "rgb(166,170,172)" },
  tower: { top: "rgb(196,214,226)", l: "rgb(150,176,196)", r: "rgb(92,116,138)" },
};
const ROOFS = [["rgb(196,92,72)", "rgb(150,64,52)", "rgb(220,120,96)"], ["rgb(84,128,140)", "rgb(58,94,106)", "rgb(112,156,166)"], ["rgb(170,120,80)", "rgb(128,88,58)", "rgb(196,148,104)"]];

// the blocks of one (bucket, variant): [{x, y, a, b, h, kind, roof}] sorted back to front
function layout(bucket, variant) {
  const R = rng(bucket * 31 + variant * 7 + 5), t = bucket / (BUCKETS - 1);
  const jit = (v) => (R() - 0.5) * v;
  const out = [];
  if (bucket <= 1) { // houses with hip roofs
    const spots = [[-0.42, -0.12], [0.02, -0.38], [0.44, -0.08], [-0.2, 0.3], [0.24, 0.32], [0.0, 0.0]];
    const n = 4 + (variant % 3);
    for (const [x, y] of spots.slice(0, n)) {
      const a = 0.13 + R() * 0.05, b = 0.1 + R() * 0.04;
      out.push({ x: x + jit(0.08), y: y + jit(0.06), a, b, h: 0.07 + R() * 0.05 + t * 0.06, kind: "house", roof: ROOFS[(R() * ROOFS.length) | 0] });
    }
  } else if (bucket <= 3) { // low-rise: shops and villas, a couple of houses
    const spots = [[-0.4, -0.15], [0.05, -0.38], [0.45, -0.05], [-0.15, 0.28], [0.28, 0.3]];
    for (const [x, y] of spots) {
      if (R() < 0.12) continue;
      const house = R() < 0.3;
      out.push({ x: x + jit(0.06), y: y + jit(0.05), a: 0.13 + R() * 0.06, b: 0.11 + R() * 0.05,
        h: house ? 0.1 : 0.16 + R() * 0.16 + (t - 0.3) * 0.25, kind: house ? "house" : "low", roof: ROOFS[(R() * ROOFS.length) | 0] });
    }
  } else if (bucket <= 5) { // 아파트 단지: parallel slabs
    const rows = [[-0.3, -0.22], [0.12, -0.36], [-0.12, 0.16], [0.32, 0.02], [0.1, 0.4]];
    for (const [x, y] of rows) {
      if (R() < 0.1) continue;
      out.push({ x: x + jit(0.04), y: y + jit(0.03), a: 0.26 + R() * 0.06, b: 0.07, h: 0.38 + R() * 0.22 + (t - 0.57) * 0.6, kind: "apt" });
    }
    if (bucket === 5 && variant % 2) out.push({ x: 0.45, y: 0.32, a: 0.11, b: 0.11, h: 0.75 + R() * 0.25, kind: "tower" });
  } else { // towers: one landmark near the middle, a ring of shorter ones
    const spots = [[-0.38, -0.2], [0.12, -0.4], [0.46, -0.06], [-0.34, 0.24], [0.3, 0.3], [-0.02, 0.44]];
    out.push({ x: jit(0.12), y: jit(0.1), a: 0.13 + R() * 0.04, b: 0.13 + R() * 0.04, h: 1.15 + t * 0.5 + R() * 0.35, kind: "tower" });
    for (const [x, y] of spots) {
      if (R() < 0.25) continue;
      const slab = R() < 0.35;
      out.push({ x: x + jit(0.06), y: y + jit(0.05), a: slab ? 0.2 : 0.1 + R() * 0.05, b: slab ? 0.07 : 0.1 + R() * 0.04,
        h: slab ? 0.5 + R() * 0.25 : 0.55 + R() * 0.55 * t, kind: slab ? "apt" : "tower" });
    }
  }
  return out.sort((p, q) => p.y - q.y);
}

export function paint(g, blocks, px) {
  // shadows first (light from the upper left: they fall right and slightly down): two unions, a wide faint one and
  // a tighter darker one, for a soft edge without a blur filter
  for (const [grow, alpha] of [[1.35, 0.13], [1, 0.2]]) {
    g.beginPath();
    for (const k of blocks) {
      const c = corners(k.x, k.y, k.a, k.b), dx = k.h * 0.55 * grow, dy = k.h * 0.12 * grow;
      const ring = [c.N, c.E, c.S, c.W], h = hull([...ring, ...ring.map((p) => [p[0] + dx, p[1] + dy])]);
      g.moveTo(h[0][0], h[0][1]); for (let j = 1; j < h.length; j++) g.lineTo(h[j][0], h[j][1]); g.closePath();
    }
    g.fillStyle = `rgba(20,24,28,${alpha})`; g.fill("nonzero");
  }
  const line = 1 / px;
  for (const k of blocks) {
    const st = STYLE[k.kind], c = corners(k.x, k.y, k.a, k.b), h = k.h;
    poly(g, [c.W, c.S, up(c.S, h), up(c.W, h)]); g.fillStyle = st.l; g.fill();
    poly(g, [c.S, c.E, up(c.E, h), up(c.S, h)]); g.fillStyle = st.r; g.fill();
    // floors / window bands on the sides once they are big enough to read
    const step = st.step ?? (k.kind === "tower" ? 0.07 : k.kind === "apt" ? 0.06 : 0);
    if (step && step * px > 2.5) {
      g.beginPath();
      for (let y = step; y < h - step * 0.5; y += step) {
        g.moveTo(c.W[0], c.W[1] - y); g.lineTo(c.S[0], c.S[1] - y); g.lineTo(c.E[0], c.E[1] - y);
      }
      g.strokeStyle = st.win || (k.kind === "tower" ? "rgba(225,240,250,.35)" : "rgba(80,86,90,.28)"); g.lineWidth = line; g.stroke();
    }
    if (k.kind === "house") { // hip roof: a low pyramid over the walls
      const top = [k.x, k.y - h - Math.min(k.a, k.b) * 0.9];
      const [rl, rr, rt] = k.roof;
      poly(g, [up(c.N, h), up(c.E, h), top]); g.fillStyle = rt; g.fill();
      poly(g, [up(c.W, h), up(c.N, h), top]); g.fillStyle = rt; g.fill();
      poly(g, [up(c.W, h), up(c.S, h), top]); g.fillStyle = rl; g.fill();
      poly(g, [up(c.S, h), up(c.E, h), top]); g.fillStyle = rr; g.fill();
    } else {
      poly(g, [up(c.N, h), up(c.E, h), up(c.S, h), up(c.W, h)]); g.fillStyle = st.top; g.fill();
      g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = line; g.stroke();
    }
    // a dark seam down the front corner keeps neighbouring boxes apart
    g.beginPath(); g.moveTo(c.S[0], c.S[1]); g.lineTo(c.S[0], c.S[1] - h); g.strokeStyle = "rgba(30,34,40,.25)"; g.lineWidth = line; g.stroke();
  }
}

export function makeBuildings({ W, G, ensure, onData }) {
  let asked = false, zb = -1, sprites = new Map();
  const cache = new Map(); // zoom bucket → sprites
  const per = W.hex_km2 || 2.598;
  const level = (i) => {
    const pop = W.pop ? W.pop[i] : 0, jobs = W.jobs ? W.jobs[i] : 0;
    const d = (pop + 0.7 * jobs) / per;
    const t = Math.log(Math.max(d, D0) / D0) / Math.log(D1 / D0);
    return Math.max(0, Math.min(BUCKETS - 1, Math.round(t * (BUCKETS - 1))));
  };
  function sprite(bucket, variant, px) {
    const key = bucket * VARIANTS + variant;
    let s = sprites.get(key);
    if (s) return s;
    const cv = document.createElement("canvas");
    cv.width = Math.ceil((2 + 2 * PAD) * px); cv.height = Math.ceil((1 + TOP + PAD) * px);
    const g = cv.getContext("2d");
    g.setTransform(px, 0, 0, px, (1 + PAD) * px, TOP * px);
    paint(g, layout(bucket, variant), px);
    sprites.set(key, (s = { cv, w: cv.width / px, h: cv.height / px }));
    return s;
  }
  // draw the buildings of cell i (ctx in world units, s px per hex radius)
  function draw(ctx, i, s, dpr) {
    if (!asked && !W.jobs && W.has?.("jobs")) { asked = true; ensure(["jobs"], "low").then(onData, () => {}); }
    const want = Math.min(MAXPX, s * dpr), b = Math.round(Math.log2(want) * 2); // half-octave zoom buckets
    if (b !== zb) { // keep the last few zoom buckets: zooming back and forth does not redraw the sprites
      zb = b;
      sprites = cache.get(b) || new Map(); cache.delete(b); cache.set(b, sprites);
      if (cache.size > 8) cache.delete(cache.keys().next().value); // (sprites stop at MAXPX, so 8 buckets stay small)
    }
    const px = Math.min(MAXPX, 2 ** (b / 2));
    const sp = sprite(level(i), hash(i) % VARIANTS, px);
    ctx.drawImage(sp.cv, G.cx[i] - 1 - PAD, G.cy[i] - TOP, sp.w, sp.h);
  }
  return { draw, level };
}
