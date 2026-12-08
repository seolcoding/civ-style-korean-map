// 일러스트 지형 스프라이트: the terrain lens's tile pictures when zoomed in — clusters of round broadleaf trees and
// darker conifers for forest (more conifers the higher the tile), layered mountains with snow caps, rolling hills, and
// patchwork fields (golden grain, green paddies) on plains and grassland. Each kind is painted once per zoom bucket
// into a few offscreen variants and stamped per tile; which variant a tile gets is a hash of its index, so the map
// looks hand-placed but never changes between frames. Built-up tiles are not drawn here.
const VARIANTS = 5;
const SQ3 = Math.sqrt(3);

// deterministic random numbers per sprite (mulberry32)
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (r, a) => a[Math.floor(r() * a.length) % a.length];
const hexPath = (g, cx, cy, R) => { g.beginPath(); for (let k = 0; k < 6; k++) { const a = (Math.PI / 180) * (60 * k + 30); g.lineTo(cx + R * Math.cos(a), cy + R * Math.sin(a)); } g.closePath(); };
// points spread over the hex (rejection sampling with a minimum gap), nearest the viewer last
function scatter(r, n, R, rad, gap) {
  const out = [];
  for (let t = 0; t < n * 30 && out.length < n; t++) {
    const x = (r() * 2 - 1) * rad * R * 0.9, y = (r() * 2 - 1) * rad * R;
    if (Math.abs(x) > SQ3 / 2 * rad * R || Math.abs(y) + Math.abs(x) / SQ3 > rad * R) continue; // inside a smaller hex
    if (out.some((p) => (p[0] - x) ** 2 + (p[1] - y) ** 2 < (gap * R) ** 2)) continue;
    out.push([x, y]);
  }
  return out.sort((a, b) => a[1] - b[1]);
}

// ---- painters (sprite-local pixels; centre cx, cy; R = hex radius in px) ----------------------------------------------
const LEAF = ["#5e9a3e", "#4f8c37", "#6aa645", "#44803a", "#73a94a"], AUTUMN = ["#b9a23e", "#c98a3a", "#a7ad45"];
const PINE = ["#2f5f3a", "#285334", "#356a3f"];
export function broadleaf(g, x, y, sz, col) {
  g.fillStyle = "rgba(20,35,15,.32)"; g.beginPath(); g.ellipse(x + sz * 0.15, y + sz * 0.95, sz * 0.85, sz * 0.32, 0, 0, Math.PI * 2); g.fill(); // shadow
  g.fillStyle = "#5b4430"; g.fillRect(x - sz * 0.1, y + sz * 0.35, sz * 0.2, sz * 0.55); // trunk
  g.fillStyle = col; g.beginPath(); g.arc(x, y, sz * 0.72, 0, Math.PI * 2); g.fill();
  g.fillStyle = "rgba(20,40,10,.22)"; g.beginPath(); g.arc(x + sz * 0.2, y + sz * 0.18, sz * 0.55, 0, Math.PI * 2); g.fill(); // shade toward the south-east
  g.fillStyle = "rgba(255,255,210,.28)"; g.beginPath(); g.arc(x - sz * 0.25, y - sz * 0.28, sz * 0.32, 0, Math.PI * 2); g.fill(); // light from the north-west
}
export function conifer(g, x, y, sz, col) {
  g.fillStyle = "rgba(15,30,15,.3)"; g.beginPath(); g.ellipse(x + sz * 0.15, y + sz * 0.95, sz * 0.55, sz * 0.22, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#4a3828"; g.fillRect(x - sz * 0.07, y + sz * 0.6, sz * 0.14, sz * 0.35);
  for (let k = 0; k < 3; k++) { // three tiers
    const ty = y - sz * 1.0 + k * sz * 0.5, w = sz * (0.38 + k * 0.14);
    g.fillStyle = col; g.beginPath(); g.moveTo(x, ty); g.lineTo(x + w, ty + sz * 0.75); g.lineTo(x - w, ty + sz * 0.75); g.closePath(); g.fill();
    g.fillStyle = "rgba(255,255,220,.16)"; g.beginPath(); g.moveTo(x, ty); g.lineTo(x, ty + sz * 0.75); g.lineTo(x - w, ty + sz * 0.75); g.closePath(); g.fill();
  }
}
// pine share: 0 = broadleaf only … 1 = conifers only
function forest(g, cx, cy, R, r, pine) {
  const n = R < 16 ? 8 : R < 30 ? 13 : 18, sz = R * (R < 16 ? 0.24 : R < 30 ? 0.2 : 0.18);
  for (const [x, y] of scatter(r, n, R, 0.78, R < 16 ? 0.32 : R < 30 ? 0.27 : 0.24)) {
    if (r() < pine) conifer(g, cx + x, cy + y, sz * 1.05, pick(r, PINE));
    else broadleaf(g, cx + x, cy + y, sz * (0.9 + r() * 0.25), r() < 0.07 ? pick(r, AUTUMN) : pick(r, LEAF));
  }
}
const ROCK = ["#b9b0a0", "#a09684", "#7f8a62"], GREENPEAK = ["#8fa564", "#6f8a4c", "#53703c"];
function peak(g, x, base, w, h, snow, r, pal = ROCK) {
  const top = base - h, sk = (r() - 0.5) * w * 0.25; // the summit leans a little
  const gr = g.createLinearGradient(0, top, 0, base);
  gr.addColorStop(0, pal[0]); gr.addColorStop(0.6, pal[1]); gr.addColorStop(1, pal[2]); // greener toward the foot
  g.fillStyle = gr; g.beginPath(); g.moveTo(x - w, base); g.lineTo(x + sk, top); g.lineTo(x + w, base); g.closePath(); g.fill();
  g.strokeStyle = "rgba(45,40,34,.55)"; g.lineWidth = Math.max(0.6, w * 0.035); g.lineJoin = "round"; g.stroke();
  g.fillStyle = "rgba(40,36,30,.42)"; g.beginPath(); g.moveTo(x + sk, top); g.lineTo(x + w, base); g.lineTo(x + sk * 0.3 + w * 0.12, base); g.closePath(); g.fill(); // shadow side
  g.strokeStyle = "rgba(60,52,44,.45)"; g.lineWidth = Math.max(0.6, w * 0.04); g.beginPath(); g.moveTo(x + sk, top); g.lineTo(x + sk * 0.5 + w * 0.05, top + h * 0.55); g.stroke(); // ridge
  if (snow) {
    const sh = h * 0.32, f = sh / h;
    g.fillStyle = "#f4f6f7"; g.beginPath(); g.moveTo(x + sk, top); g.lineTo(x + sk + (w - sk) * f, top + sh);
    g.lineTo(x + sk + (w - sk) * f * 0.4, top + sh * 0.78); g.lineTo(x + sk, top + sh * 1.05); g.lineTo(x + sk - (w + sk) * f * 0.45, top + sh * 0.8); g.lineTo(x + sk - (w + sk) * f, top + sh); g.closePath(); g.fill();
    g.fillStyle = "rgba(150,170,190,.55)"; g.beginPath(); g.moveTo(x + sk, top); g.lineTo(x + sk + (w - sk) * f, top + sh); g.lineTo(x + sk + (w - sk) * f * 0.4, top + sh * 0.78); g.lineTo(x + sk, top + sh * 1.05); g.closePath(); g.fill();
  }
}
// wooded: the lower ranges, green ridges under conifers (most of Korea's mountains); else bare rock, maybe snow
function mountain(g, cx, cy, R, r, snow, wooded) {
  const pal = wooded ? GREENPEAK : ROCK, tall = wooded ? 0.85 : 1;
  const back = [[-0.45, 0.0, 0.42, 0.8], [0.42, 0.05, 0.42, 0.72]];
  for (const [dx, dy, w, h] of back) peak(g, cx + dx * R + (r() - 0.5) * R * 0.1, cy + dy * R + R * 0.3, w * R, h * R * tall * (0.85 + r() * 0.3), snow && r() < 0.6, r, pal);
  peak(g, cx + (r() - 0.5) * R * 0.16, cy + R * 0.55, 0.66 * R, R * tall * (1.2 + r() * 0.15), snow, r, pal);
  for (const dx of [-0.3, 0.35]) peak(g, cx + dx * R, cy + R * 0.62, 0.3 * R, R * (0.38 + r() * 0.15), false, r, pal); // foothills
  if (R >= 12) for (const [x, y] of scatter(r, wooded ? 7 : 3, R, 0.72, 0.22).filter((p) => p[1] > (wooded ? -R * 0.1 : R * 0.3))) conifer(g, cx + x, cy + y, R * (R < 20 ? 0.13 : 0.11), pick(r, PINE));
}
function hills(g, cx, cy, R, r) {
  const humps = [[-0.35, -0.12, 0.42], [0.3, -0.18, 0.38], [0.0, 0.22, 0.5]];
  for (const [dx, dy, w] of humps) {
    const x = cx + (dx + (r() - 0.5) * 0.1) * R, y = cy + dy * R + R * 0.15, ww = w * R * (0.9 + r() * 0.2), hh = ww * (0.5 + r() * 0.15);
    const gr = g.createLinearGradient(x - ww, y - hh, x + ww * 0.6, y);
    gr.addColorStop(0, "#b8c47a"); gr.addColorStop(0.5, "#8fa052"); gr.addColorStop(1, "#56662f");
    g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, ww, hh, 0, Math.PI, 0); g.closePath(); g.fill();
    g.strokeStyle = "rgba(55,62,30,.45)"; g.lineWidth = Math.max(0.6, R * 0.025); g.beginPath(); g.ellipse(x, y, ww, hh, 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
  }
  if (R >= 14) for (const [x, y] of scatter(r, 4, R, 0.72, 0.3)) broadleaf(g, cx + x, cy + y, R * 0.1, pick(r, LEAF));
}
// patchwork fields: parcels of grain and paddy with furrows, hedges between them; plains lean golden, grassland green
const GOLD = ["#ccb25c", "#bfa24e", "#d4bd76", "#b39748"], GREEN = ["#8fab57", "#7d9c4b", "#a1b866", "#71934a"], PADDY = ["#9bbb6e", "#88ad66"];
function fields(g, cx, cy, R, r, green) {
  g.save();
  hexPath(g, cx, cy, R * 0.94); g.clip();
  g.translate(cx, cy); g.rotate((r() - 0.5) * 0.9);
  const cells = R < 16 ? 3 : 4, step = (R * 2.2) / cells;
  for (let a = 0; a < cells; a++) {
    let y = -R * 1.1 + a * step;
    for (let x = -R * 1.1; x < R * 1.1;) {
      const w = step * (0.7 + r() * 0.9);
      const pal = r() < (green ? 0.7 : 0.3) ? (r() < 0.4 ? PADDY : GREEN) : GOLD;
      const col = pick(r, pal), gap = Math.max(0.7, R * 0.035);
      g.fillStyle = col; g.fillRect(x + gap / 2, y + gap / 2, w - gap, step - gap);
      if (R >= 12) { // furrows
        g.strokeStyle = pal === GOLD ? "rgba(140,105,30,.35)" : "rgba(50,90,30,.3)"; g.lineWidth = Math.max(0.5, R * 0.018);
        g.beginPath();
        const vert = r() < 0.5, n = Math.max(2, Math.round((vert ? w : step) / Math.max(2.2, R * 0.09)));
        for (let k = 1; k < n; k++) {
          if (vert) { const fx = x + (w * k) / n; g.moveTo(fx, y + gap); g.lineTo(fx, y + step - gap); } else { const fy = y + (step * k) / n; g.moveTo(x + gap, fy); g.lineTo(x + w - gap, fy); }
        }
        g.stroke();
      }
      x += w;
    }
  }
  g.restore();
  if (R >= 18 && r() < 0.25) { // a farmhouse
    const x = cx + (r() - 0.5) * R * 0.8, y = cy + (r() - 0.5) * R * 0.8, b = R * 0.09;
    g.fillStyle = "rgba(30,30,20,.3)"; g.fillRect(x - b + b * 0.3, y + b * 0.4, b * 2.2, b * 0.5);
    g.fillStyle = "#efe6d2"; g.fillRect(x - b, y - b * 0.2, b * 2, b * 1.1);
    g.fillStyle = "#b24a35"; g.beginPath(); g.moveTo(x - b * 1.2, y - b * 0.1); g.lineTo(x, y - b * 1.1); g.lineTo(x + b * 1.2, y - b * 0.1); g.closePath(); g.fill();
  }
}

const PAINT = {
  broadleaf: (g, cx, cy, R, r) => forest(g, cx, cy, R, r, 0.12),
  mixed: (g, cx, cy, R, r) => forest(g, cx, cy, R, r, 0.5),
  pine: (g, cx, cy, R, r) => forest(g, cx, cy, R, r, 0.9),
  ridge: (g, cx, cy, R, r) => mountain(g, cx, cy, R, r, false, true),
  mountain: (g, cx, cy, R, r) => mountain(g, cx, cy, R, r, false, false),
  snow: (g, cx, cy, R, r) => mountain(g, cx, cy, R, r, true, false),
  hills: hills,
  plains: (g, cx, cy, R, r) => fields(g, cx, cy, R, r, false),
  grassland: (g, cx, cy, R, r) => fields(g, cx, cy, R, r, true),
};
const KIND_ID = Object.fromEntries(Object.keys(PAINT).map((k, n) => [k, n]));

export function makeSprites(W) {
  // sprites by zoom bucket (B, √2 steps), the most recently used bucket last. B stops at MAX_B (deeper zooms scale that
  // sprite up), so all the buckets a visit can reach fit (about 10 × 45 sprites, under 30 MB): the old cache was
  // cleared whenever it filled, and a long visit that zoomed through every bucket then painted every sprite of the view
  // again in one frame on each zoom sweep (a hitch that came back again and again), with sprites up to 520 px tall.
  const byB = new Map(); // B → Map(kind|variant → canvas)
  const KEEP = 12, MAX_B = 128;
  const bucketOf = (px) => Math.min(MAX_B, Math.max(8, Math.round(2 ** (Math.round(Math.log2(px) * 2) / 2)))); // √2 steps
  let curB = -1, cache = null;
  function sprite(kind, v, B) {
    if (B !== curB) {
      curB = B; cache = byB.get(B) || new Map(); byB.delete(B); byB.set(B, cache);
      while (byB.size > KEEP) byB.delete(byB.keys().next().value);
    }
    const key = kind + "|" + v;
    let c = cache.get(key);
    if (c) return c;
    c = document.createElement("canvas");
    const pad = Math.ceil(B * 0.15); // trees may spill a little past the hex
    c.width = Math.ceil(SQ3 * B) + 2 * pad; c.height = 2 * B + 2 * pad;
    const g = c.getContext("2d");
    PAINT[kind](g, c.width / 2, c.height / 2, B, rng((KIND_ID[kind] + 1) * 7919 + v * 104729));
    c.pad = pad;
    cache.set(key, c);
    return c;
  }
  // which picture a land tile gets (null: no picture)
  function kindOf(i) {
    const t = W.terrain[i], f = W.feature[i], e = W.elev ? W.elev[i] : 0;
    if (t === 5) return f === 2 || e > 1300 ? "snow" : e > 1000 ? "mountain" : "ridge";
    if (f === 1) return e > 420 ? "pine" : e > 180 ? "mixed" : "broadleaf";
    if (t === 4) return "hills";
    if (t === 3) return "plains";
    if (t === 2) return "grassland";
    return null;
  }
  // stamp tile i's picture at (x, y); ctx is in world units (hex radius 1), pxPerUnit = s × dpr
  function draw(ctx, i, x, y, pxPerUnit) {
    const kind = kindOf(i);
    if (!kind) return false;
    const B = bucketOf(pxPerUnit), v = (Math.imul(i, 2654435761) >>> 16) % VARIANTS;
    const c = sprite(kind, v, B), k = 1 / B;
    ctx.drawImage(c, x - (c.width / 2) * k, y - (c.height / 2) * k, c.width * k, c.height * k);
    return true;
  }
  return { draw, kindOf };
}
