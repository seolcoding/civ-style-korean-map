// 3D 지형 타일: zoomed in on the terrain lens, land hexes read as raised tiles. Each hex keeps its top where the flat map
// has it (so roads, rivers, borders, icons and the hover outline still line up) and hangs a side wall over the lower
// tile to its south-east / south-west, as high as the step in elevation between them (tiles/elev.bin). Walls are
// painted row by row from north to south, so a nearer cliff covers a farther one. Tops get a hillshade tint lit from
// the north-west. Off with the "3D" button, which writes t3=0 into the link (hashstate.js).
const MIN_S = 9, FULL_S = 13; // walls grow in between, so crossing the threshold does not pop
const EX = 3; // world units (hex radius) per 1000 m of elevation
const BASE = 0.07; // land stands a little above the sea even at 0 m
const MAX_DROP = 1; // < the 1.5 between rows: walls of two rows never overlap, so they can share one path per colour
const SHADES = 4; // hillshade alpha steps either way (each step one batched path)

export function makeTerrain3d({ W, G, onChange }) {
  let enabled = true;
  if (/(?:^#|&)t3=0(?:&|$)/.test(location.hash)) enabled = false;
  let lift = null, shade = null; // per cell, worked out once elev is in
  function prepare() {
    if (lift || !W.elev) return !!lift;
    const n = W.cols * W.rows;
    lift = new Float32Array(n); shade = new Int8Array(n);
    for (let i = 0; i < n; i++) if (W.owner[i] >= 0) lift[i] = BASE + Math.max(0, W.elev[i]) / 1000 * EX;
    for (let i = 0; i < n; i++) {
      if (W.owner[i] < 0) continue;
      const e = W.owner[i] >= 0 ? W.elev[i] : 0;
      let gx = 0, gy = 0;
      for (const j of G.nb(i)) {
        const d = (W.owner[j] >= 0 ? W.elev[j] : 0) - e;
        gx += d * (G.cx[j] - G.cx[i]); gy += d * (G.cy[j] - G.cy[i]);
      }
      // rising toward the south-east = a slope facing the north-west light
      const v = (gx + gy) / 600; // ~metres of rise across the hex for a full tint
      shade[i] = Math.max(-SHADES, Math.min(SHADES, Math.round(v * SHADES)));
    }
    return true;
  }
  const active = (lens, s) => enabled && lens === "terrain" && s > MIN_S && prepare();

  // darker shades of a tile fill for its two walls (south-west catches some of the light, south-east none)
  const walls = new Map();
  function wallColors(f) {
    let w = walls.get(f);
    if (w) return w;
    let c = [128, 128, 128];
    const m = /^#([0-9a-f]{6})$/i.exec(f), r = /rgba?\(([^)]+)\)/.exec(f);
    if (m) { const n = parseInt(m[1], 16); c = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; } else if (r) c = r[1].split(",").slice(0, 3).map(Number);
    const sh = (k) => `rgb(${c.map((v) => Math.round(v * k)).join(",")})`;
    walls.set(f, (w = [sh(0.68), sh(0.5)]));
    return w;
  }

  // draws over the flat tiles, before glyphs and buildings: those stand up from their tile, so a tree or block on the
  // lower tile is in front of the wall behind it; before the lines too. ctx is in world units
  function draw(ctx, { r0, r1, c0, c1, s, fills }) {
    const k = G.corners, cols = W.cols, ex = Math.min(1, (s - MIN_S) / (FULL_S - MIN_S));
    // hillshade: one path per tint step
    const steps = Array.from({ length: SHADES * 2 + 1 }, () => []);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const i = r * cols + c; if (W.owner[i] >= 0 && shade[i]) steps[shade[i] + SHADES].push(i); }
    for (let t = 0; t < steps.length; t++) {
      const arr = steps[t]; if (!arr.length) continue;
      ctx.beginPath();
      for (const i of arr) { const x = G.cx[i], y = G.cy[i]; ctx.moveTo(x + k[0][0], y + k[0][1]); for (let j = 1; j < 6; j++) ctx.lineTo(x + k[j][0], y + k[j][1]); ctx.closePath(); }
      const v = (t - SHADES) / SHADES;
      ctx.fillStyle = v > 0 ? `rgba(255,248,225,${(0.16 * v).toFixed(3)})` : `rgba(12,18,28,${(-0.22 * v).toFixed(3)})`;
      ctx.fill();
    }
    // walls, north to south, one path per colour and side
    const minD = 0.5 / s, lip = [], byCol = new Map();
    for (let r = Math.max(0, r0 - 2); r <= r1; r++) {
      const odd = r & 1, last = r + 1 >= W.rows;
      for (let c = c0; c <= c1; c++) {
        const i = r * cols + c; if (W.owner[i] < 0) continue;
        const h = lift[i] * ex, x = G.cx[i], y = G.cy[i];
        const cse = c + odd, csw = cse - 1;
        const dSE = last || cse >= cols ? h : Math.min(MAX_DROP, h - lift[(r + 1) * cols + cse] * ex);
        const dSW = last || csw < 0 ? h : Math.min(MAX_DROP, h - lift[(r + 1) * cols + csw] * ex);
        if (dSE < minD && dSW < minD) continue;
        const f = fills[i];
        let g = byCol.get(f); if (!g) byCol.set(f, (g = [[], []]));
        if (dSW >= minD) g[0].push(x + k[1][0], y + k[1][1], x + k[2][0], y + k[2][1], dSW);
        if (dSE >= minD) g[1].push(x + k[0][0], y + k[0][1], x + k[1][0], y + k[1][1], dSE);
      }
    }
    for (const [f, g] of byCol) {
      const wc = wallColors(f);
      for (let side = 0; side < 2; side++) {
        const a = g[side]; if (!a.length) continue;
        ctx.beginPath();
        for (let j = 0; j < a.length; j += 5) {
          const d = a[j + 4];
          ctx.moveTo(a[j], a[j + 1]); ctx.lineTo(a[j + 2], a[j + 3]); ctx.lineTo(a[j + 2], a[j + 3] + d); ctx.lineTo(a[j], a[j + 1] + d); ctx.closePath();
          lip.push(a[j], a[j + 1], a[j + 2], a[j + 3]);
        }
        ctx.fillStyle = wc[side]; ctx.fill();
      }
    }
    // a light rim where a top meets its wall
    if (lip.length && s > 11) {
      ctx.beginPath();
      for (let j = 0; j < lip.length; j += 4) { ctx.moveTo(lip[j], lip[j + 1]); ctx.lineTo(lip[j + 2], lip[j + 3]); }
      ctx.strokeStyle = "rgba(255,250,232,.28)"; ctx.lineWidth = 1 / s; ctx.lineCap = "round"; ctx.stroke();
    }
  }

  // the "3D" switch on the map (shown on the terrain lens)
  const btn = document.createElement("button");
  btn.type = "button"; btn.id = "btn-3d"; btn.className = "t3-btn"; btn.textContent = "3D";
  btn.title = "입체 지형 켜기·끄기 (확대하면 보인다)"; btn.hidden = true;
  const sync = () => btn.setAttribute("aria-pressed", String(enabled));
  sync();
  function set(on) {
    on = !!on;
    if (on === enabled) return;
    enabled = on; sync();
    onChange?.();
  }
  btn.onclick = () => set(!enabled);
  const show = (lens) => { btn.hidden = lens !== "terrain"; };
  return { draw, active, set, show, button: btn, get enabled() { return enabled; } };
}
