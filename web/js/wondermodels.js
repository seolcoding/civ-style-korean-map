// 세계유산 3D 모형: each of the 17 sites as a small low-poly diorama on a hex plinth (the map's own tile shape), built
// from three.js primitives. The same code serves two places:
//   tools/bake_wonders.mjs  renders every model in headless Chromium into a turntable sprite sheet (assets/wonders/*.webp)
//   wonder3d.js             the reveal shows that sheet; "직접 돌려보기" imports three.js and this file to draw it live
// THREE is passed in (no bare import), so the file loads without an import map. Units: the plinth has radius 10;
// +z faces the camera at the first frame. Everything is seeded, so a bake is the same every time.

export const MODEL_VERSION = 1; // bump when a model changes so baked sheets are refreshed (wonders3d.json keeps it)

// ---------- small tools ----------
function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function noise2(x, z) { // smooth-ish value noise from sines, enough for low-poly ground
  return (Math.sin(x * 1.7 + z * 0.9) + Math.sin(x * 0.6 - z * 1.3 + 1.7) * 0.7 + Math.sin(x * 2.9 + z * 2.3 + 4.1) * 0.3) / 2;
}
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const bump = (x, z, cx, cz, r, h) => h * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r));

const COL = {
  tile: "#4f555d", tileHi: "#666c74", pillar: "#a3392b", wall: "#efe5cd", wood: "#6e4428", dark: "#2c241d", dan: "#3d8b70",
  granite: "#c1b9a8", graniteDk: "#9b9484", earth: "#7c5d3c", earthDk: "#5b432c", grass: "#86a957", grassDk: "#66903f",
  pine: "#2f5b3a", pineDk: "#244a2f", leaf: "#78a44c", ginkgo: "#e5b93a", maple: "#c8492f", amber: "#d98a2c", pink: "#e59ab4",
  water: "#4d8fb5", sand: "#dcc99a", mud: "#6f5b45", mudWet: "#5a4a39", thatch: "#bca065", rock: "#8d877b", basalt: "#4a4542",
  red: "#b8322a", reed: "#c9a86a", white: "#f4efe6", brick: "#8f6a50", cloud: "#ffffff",
};

// ---------- the kit: materials and part builders bound to one THREE ----------
function makeKit(THREE, seed) {
  const R = rng(seed);
  const mats = {};
  const M = (c, o = {}) => (mats[c + JSON.stringify(o)] ||= new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.88, metalness: 0, ...o }));
  const root = new THREE.Group();
  let at = () => 0; // terrain height, set by terrain()

  const mesh = (geo, color, o) => { const m = new THREE.Mesh(geo, typeof color === "string" ? M(color, o) : color); m.castShadow = true; m.receiveShadow = true; return m; };
  const place = (obj, x = 0, z = 0, { y, rot = 0, s = 1, parent = root } = {}) => {
    obj.position.set(x, y ?? at(x, z), z); obj.rotation.y = rot; if (s !== 1) obj.scale.setScalar(s); parent.add(obj); return obj;
  };
  const box = (w, h, d, c, x = 0, y = 0, z = 0) => { const m = mesh(new THREE.BoxGeometry(w, h, d), c); m.position.set(x, y + h / 2, z); return m; };
  const cyl = (rt, rb, h, seg, c, x = 0, y = 0, z = 0) => { const m = mesh(new THREE.CylinderGeometry(rt, rb, h, seg), c); m.position.set(x, y + h / 2, z); return m; };
  const group = (...kids) => { const g = new THREE.Group(); for (const k of kids) if (k) g.add(k); return g; };

  // a Korean tiled roof: concave slopes and eaves that rise at the corners. hip=false gives a 맞배 (gable) roof.
  function roofGeo(W, D, H, { hip = true, curve = 1.45, lift = 0.22, nx = 18, nz = 8 } = {}) {
    const hw = W / 2, hd = D / 2;
    const Y = (x, z) => {
      const ax = Math.abs(x) / hw, az = Math.abs(z) / hd;
      let f = hip ? Math.min(hd - Math.abs(z), hw - Math.abs(x)) / hd : (hd - Math.abs(z)) / hd;
      f = Math.max(0, Math.min(1, f));
      return H * Math.pow(f, curve) + lift * Math.pow(ax, 5) * (1 - f) * (0.45 + 0.55 * az * az) + (hip ? lift * 0.6 * Math.pow(az, 6) * Math.pow(ax, 3) : 0);
    };
    const pos = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x0 = -hw + (W * i) / nx, x1 = -hw + (W * (i + 1)) / nx, z0 = -hd + (D * j) / nz, z1 = -hd + (D * (j + 1)) / nz;
      const p = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => [x, Y(x, z), z]);
      pos.push(...p[0], ...p[2], ...p[1], ...p[0], ...p[3], ...p[2]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
  }
  function roof(W, D, H, o = {}) {
    const g = new THREE.Group();
    const color = o.color || COL.tile;
    g.add(mesh(roofGeo(W, D, H, o), M(color, { side: THREE.DoubleSide })));
    const ridgeLen = o.hip === false ? W * 0.98 : Math.max(0.2, W - D * 0.95);
    if (!o.noRidge) g.add(box(ridgeLen, H * 0.09 + 0.04, 0.12, o.ridge || COL.tileHi, 0, H - 0.02, 0));
    if (o.hip === false) for (const sx of [-1, 1]) { // gable boards
      const sh = new THREE.Shape(); sh.moveTo(-D * 0.36, 0); sh.lineTo(0, H * 0.86); sh.lineTo(D * 0.36, 0); sh.closePath();
      const m = mesh(new THREE.ShapeGeometry(sh), M(o.gable || COL.wood, { side: THREE.DoubleSide })); m.rotation.y = Math.PI / 2; m.position.set(sx * (W / 2 - 0.25), 0.02, 0); g.add(m);
    }
    return g;
  }
  // a hall: stone base, red columns, white walls with dark doors, a 단청 band, the roof; tiers=2 stacks a second storey
  function hall({ w = 3, d = 1.8, col = 0.9, roofH = 0.75, base = 0.22, tiers = 1, hip = true, over = 0.45, open = false, wall = COL.wall, colC = COL.pillar, roofC, lift, doors = true } = {}) {
    const g = new THREE.Group();
    if (base) g.add(box(w + 0.5, base, d + 0.5, COL.granite));
    let y = base;
    for (let t = 0; t < tiers; t++) {
      const s = 1 - t * 0.25, ww = w * s, dd = d * s, ch = t ? col * 0.6 : col;
      const bays = Math.max(2, Math.round(ww / 0.75)), sb = Math.max(1, Math.round(dd / 0.75));
      for (let i = 0; i <= bays; i++) for (const sz of [-1, 1]) g.add(cyl(0.065, 0.075, ch, 6, colC, -ww / 2 + (i * ww) / bays, y, (sz * dd) / 2));
      for (let j = 1; j < sb; j++) for (const sx of [-1, 1]) g.add(cyl(0.065, 0.075, ch, 6, colC, (sx * ww) / 2, y, -dd / 2 + (j * dd) / sb));
      if (!open) {
        g.add(box(ww - 0.14, ch * 0.92, dd - 0.14, wall, 0, y, 0));
        if (doors) for (let i = 0; i < bays; i++) g.add(box((ww / bays) * 0.62, ch * 0.7, 0.04, COL.wood, -ww / 2 + ((i + 0.5) * ww) / bays, y + 0.02, dd / 2 - 0.06));
      } else g.add(box(ww, 0.08, dd, COL.wood, 0, y + ch * 0.35, 0)); // a raised floor (누각)
      g.add(box(ww + 0.08, 0.13, dd + 0.08, COL.dan, 0, y + ch - 0.13, 0));
      const r = roof(ww + over * 2, dd + over * 2, roofH * s, { hip, color: roofC, lift: lift ?? 0.2 * s + 0.05 });
      r.position.y = y + ch; g.add(r);
      y += ch + roofH * s * 0.42;
    }
    return g;
  }
  const house = (w, d, thatch = false) => thatch
    ? group(box(w - 0.1, 0.5, d - 0.1, COL.wall), box(w + 0.1, 0.12, d + 0.1, COL.earth), (() => { const r = roof(w + 0.5, d + 0.55, 0.55, { hip: true, curve: 0.55, lift: 0, color: COL.thatch, noRidge: true }); r.position.y = 0.5; return r; })())
    : hall({ w, d, col: 0.55, roofH: 0.5, base: 0.12, over: 0.3, colC: COL.wood, lift: 0.12 });
  // a stone pagoda: two-tier podium, shrinking storeys with thin upturned roof stones, a finial
  function pagoda(stories = 3, { w = 1, h = 0.42, slender = 1, c = COL.granite } = {}) {
    const g = new THREE.Group();
    g.add(box(w * 1.5, 0.28, w * 1.5, c)); g.add(box(w * 1.2, 0.3, w * 1.2, c, 0, 0.28));
    let y = 0.58;
    for (let i = 0; i < stories; i++) {
      const s = 1 - i * (0.11 / slender), bw = w * 0.62 * s, bh = (i ? h * 0.55 : h) * slender;
      g.add(box(bw, bh, bw, c, 0, y)); y += bh;
      const r = roof(w * 1.15 * s, w * 1.15 * s, 0.14, { hip: true, curve: 1, lift: 0.07, color: c, noRidge: true, nx: 6, nz: 6 });
      r.position.y = y; g.add(r); g.add(box(w * 1.05 * s, 0.05, w * 1.05 * s, c, 0, y - 0.03)); y += 0.16;
    }
    g.add(cyl(0.03, 0.05, 0.55, 6, COL.graniteDk, 0, y)); g.add(cyl(0.09, 0.09, 0.08, 8, COL.graniteDk, 0, y + 0.18));
    return g;
  }
  // trees
  function pine(s = 1) {
    const g = new THREE.Group(), lean = (R() - 0.5) * 0.3;
    const t = cyl(0.04 * s, 0.08 * s, 1.1 * s, 5, COL.earthDk); t.rotation.z = lean; g.add(t);
    for (const [hy, r] of [[0.75, 0.48], [1.0, 0.38], [1.22, 0.24]]) {
      const c = mesh(new THREE.IcosahedronGeometry(r * s, 0), R() < 0.5 ? COL.pine : COL.pineDk);
      c.scale.y = 0.42; c.position.set(-Math.sin(lean) * hy * s + (R() - 0.5) * 0.15 * s, hy * s, (R() - 0.5) * 0.15 * s); g.add(c);
    }
    return g;
  }
  function leafy(s = 1, color = COL.leaf, tall = 1) {
    const g = new THREE.Group();
    g.add(cyl(0.05 * s, 0.08 * s, 0.7 * s * tall, 5, COL.earthDk));
    const c = mesh(new THREE.IcosahedronGeometry(0.5 * s, 0), color); c.position.y = 0.85 * s * tall; c.scale.y = 1.1 * tall; c.rotation.y = R() * 3; g.add(c);
    return g;
  }
  const autumn = () => [COL.maple, COL.amber, COL.ginkgo, COL.leaf, COL.maple][Math.floor(R() * 5)];
  function scatter(n, rMin, rMax, make, { avoid = () => false, maxSlope = 9, minY = -Infinity, maxY = Infinity } = {}) {
    let placed = 0;
    for (let k = 0; k < n * 12 && placed < n; k++) {
      const a = R() * Math.PI * 2, r = rMin + Math.sqrt(R()) * (rMax - rMin), x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (!inHex(x, z, 9.4) || avoid(x, z)) continue;
      const y = at(x, z), sl = Math.abs(at(x + 0.3, z) - y) + Math.abs(at(x, z + 0.3) - y);
      if (sl > maxSlope * 0.3 || y < minY || y > maxY) continue;
      place(make(), x, z, { rot: R() * 6.28, s: 0.75 + R() * 0.5 }); placed++;
    }
  }
  const inHex = (x, z, r) => { // corners on the x axis (as the plinth below)
    const ax = Math.abs(x), az = Math.abs(z);
    return az <= (r * Math.sqrt(3)) / 2 && ax * Math.sqrt(3) / 2 + az / 2 <= (r * Math.sqrt(3)) / 2;
  };
  // a wall along a path on the ground: blocks with merlons on top (성곽)
  function wall(pts, { h = 0.55, t = 0.32, c = COL.granite, merlon = true, closed = false } = {}) {
    const g = new THREE.Group(), P = closed ? [...pts, pts[0]] : pts;
    for (let i = 0; i < P.length - 1; i++) {
      const [x0, z0] = P[i], [x1, z1] = P[i + 1], len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 0.5));
      for (let k = 0; k < n; k++) {
        const fx = x0 + ((x1 - x0) * (k + 0.5)) / n, fz = z0 + ((z1 - z0) * (k + 0.5)) / n, y = at(fx, fz);
        const seg = box(len / n + 0.04, h + 0.25, t, c, 0, -0.25, 0); seg.rotation.y = -Math.atan2(z1 - z0, x1 - x0); seg.position.x = fx; seg.position.z = fz; seg.position.y = y + (h - 0.25) / 2 + 0.25 - 0.25; g.add(seg);
        seg.position.y = y - 0.25 + (h + 0.25) / 2;
        if (merlon) { const m = box(len / n * 0.55, 0.16, t * 0.7, c, 0, 0, 0); m.rotation.y = seg.rotation.y; m.position.set(fx, y + h + 0.08, fz); g.add(m); }
      }
    }
    root.add(g); return g;
  }
  // a gate: a stone body with a dark arch and a pavilion on top (문루)
  function gate({ w = 2, d = 1.1, h = 1, tiers = 1, c = COL.granite } = {}) {
    const g = new THREE.Group();
    g.add(box(w, h, d, c));
    const arch = mesh(new THREE.CylinderGeometry(0.32, 0.32, d + 0.02, 10, 1, false, 0, Math.PI), COL.dark); arch.rotation.x = Math.PI / 2; arch.rotation.z = Math.PI / 2; arch.position.set(0, h * 0.55, 0); g.add(arch);
    g.add(box(0.64, h * 0.55, d + 0.02, COL.dark));
    const p = hall({ w: w * 0.85, d: d * 0.8, col: 0.55, roofH: 0.55, base: 0, tiers, over: 0.35 }); p.position.y = h; g.add(p);
    return g;
  }
  // mound (봉분 / 고분)
  const mound = (r, h, c = COL.grass) => { const m = mesh(new THREE.SphereGeometry(r, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), c); m.scale.y = h / r; return m; };
  const rock = (s, c = COL.rock) => { const m = mesh(new THREE.DodecahedronGeometry(s, 0), c); m.scale.set(1, 0.6 + R() * 0.4, 0.8 + R() * 0.4); m.rotation.set(R(), R() * 3, R()); return m; };
  function cloud(s = 1) {
    const g = new THREE.Group();
    for (let i = 0; i < 5; i++) { const m = mesh(new THREE.IcosahedronGeometry((0.5 + R() * 0.4) * s, 1), M(COL.cloud, { transparent: true, opacity: 0.9, roughness: 1 })); m.castShadow = false; m.position.set((i - 2) * 0.55 * s, (R() - 0.5) * 0.2 * s, (R() - 0.5) * 0.5 * s); m.scale.y = 0.6; g.add(m); }
    return g;
  }

  // the ground: a hex of small triangles on a height function, coloured by height and slope, with an earth skirt;
  // water (optional) fills the hex to its level like a glass block
  function terrain(h, { water = null, color = null, n = 26, radius = 10 } = {}) {
    at = h;
    const s = radius / n, P = (q, r) => [s * (q + r / 2), s * ((r * Math.sqrt(3)) / 2)];
    const inside = (q, r) => Math.abs(q) <= n && Math.abs(r) <= n && Math.abs(q + r) <= n;
    const pos = [], cols = [], edges = new Map(), c = new THREE.Color(), tmp = new THREE.Color();
    const addTri = (a, b, d) => {
      const v = [a, b, d].map(([q, r]) => { const [x, z] = P(q, r); return [x, h(x, z), z]; });
      // wind counter-clockwise seen from above
      const cr = (v[1][0] - v[0][0]) * (v[2][2] - v[0][2]) - (v[1][2] - v[0][2]) * (v[2][0] - v[0][0]);
      if (cr > 0) { [v[1], v[2]] = [v[2], v[1]]; [b, d] = [d, b]; }
      const cx = (v[0][0] + v[1][0] + v[2][0]) / 3, cy = (v[0][1] + v[1][1] + v[2][1]) / 3, cz = (v[0][2] + v[1][2] + v[2][2]) / 3;
      const ux = v[1][0] - v[0][0], uy = v[1][1] - v[0][1], uz = v[1][2] - v[0][2], wx = v[2][0] - v[0][0], wy = v[2][1] - v[0][1], wz = v[2][2] - v[0][2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, ny1 = Math.abs(ny) / Math.hypot(nx, ny, nz);
      let hex = color?.(cx, cy, cz, ny1);
      if (!hex) hex = water != null && cy < water + 0.12 ? COL.sand : ny1 < 0.72 ? COL.rock : noise2(cx * 0.8, cz * 0.8) > 0.15 ? COL.grassDk : COL.grass;
      c.set(hex); tmp.setHSL(0, 0, (R() - 0.5) * 0.05); c.offsetHSL(0, 0, (R() - 0.5) * 0.05);
      for (const p of v) { pos.push(...p); cols.push(c.r, c.g, c.b); }
      for (const [p0, p1] of [[a, b], [b, d], [d, a]]) { const k = [p0, p1].map((p) => p.join(",")).sort().join("|"); edges.set(k, edges.has(k) ? null : [p0, p1]); }
    };
    for (let q = -n; q < n; q++) for (let r = -n; r < n; r++) {
      if (inside(q, r) && inside(q + 1, r) && inside(q, r + 1)) addTri([q, r], [q + 1, r], [q, r + 1]);
      if (inside(q + 1, r) && inside(q + 1, r + 1) && inside(q, r + 1)) addTri([q + 1, r], [q + 1, r + 1], [q, r + 1]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3)); g.computeVertexNormals();
    const top = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 })); top.receiveShadow = true; top.castShadow = true; root.add(top);
    // skirt
    const sp = [], sc = [], earth = new THREE.Color(COL.earth), earthDk = new THREE.Color(COL.earthDk), BOT = -1.4;
    for (const e of edges.values()) {
      if (!e) continue;
      const [[x0, z0], [x1, z1]] = e.map(([q, r]) => P(q, r)), y0 = h(x0, z0), y1 = h(x1, z1);
      // outward: away from the centre
      let a = [x0, y0, z0], b = [x1, y1, z1];
      const cr = (x1 - x0) * (0 - z0) - (z1 - z0) * (0 - x0); if (cr < 0) [a, b] = [b, a];
      const quad = [a, [a[0], BOT, a[2]], [b[0], BOT, b[2]], a, [b[0], BOT, b[2]], b];
      for (const p of quad) { sp.push(...p); const cc = p[1] === BOT ? earthDk : earth; sc.push(cc.r, cc.g, cc.b); }
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute("color", new THREE.Float32BufferAttribute(sc, 3)); sg.computeVertexNormals();
    root.add(new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, side: THREE.DoubleSide })));
    const base = mesh(new THREE.CylinderGeometry(radius * 1.04, radius * 1.06, 0.3, 6), COL.dark); base.receiveShadow = false; base.rotation.y = Math.PI / 6; base.position.y = BOT - 0.15; root.add(base);
    if (water != null) {
      const wh = water - BOT, wm = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.999, radius * 0.999, wh, 6), M(COL.water, { transparent: true, opacity: 0.78, roughness: 0.25, metalness: 0.05, flatShading: false }));
      wm.rotation.y = Math.PI / 6; wm.position.y = BOT + wh / 2; wm.receiveShadow = true; root.add(wm);
    }
    return top;
  }
  return { THREE, R, M, root, mesh, place, box, cyl, group, roof, hall, house, pagoda, pine, leafy, autumn, scatter, inHex, wall, gate, mound, rock, cloud, terrain, at: (x, z) => at(x, z) };
}

// ---------- the sites ----------
// each builder lays out its diorama through the kit; it may return camera hints { dist, el, ty }
const SITES = {
  // 석굴암과 불국사: the stone terraces and bridges of 불국사 with 석가탑 and 다보탑, the 석굴암 dome on the ridge behind
  bulguksa(K) {
    const h = (x, z) => 0.05 * noise2(x, z) + smooth(-2.5, -6.5, z) * (2.4 + 1.2 * noise2(x * 0.5, z * 0.5)) + bump(x, z, -4.5, -6.5, 2.6, 1.8);
    K.terrain(h);
    const T = K.box(9, 1.1, 5.2, COL.granite, 0, 0, -1.2); K.place(T, 0, 0, { y: 0 });
    for (let i = 0; i < 5; i++) K.place(K.box(1.1, 0.22 * (i + 1), 0.35, COL.graniteDk, 0, 0, 0), -2, 1.4 + 1.75 - i * 0.35 - 1.75, { y: 0 }); // 청운교·백운교
    for (let i = 0; i < 5; i++) K.place(K.box(1.1, 0.22 * (i + 1), 0.35, COL.graniteDk, 0, 0, 0), 2, 1.4 + 1.75 - i * 0.35 - 1.75, { y: 0 });
    for (let x = -4.2; x <= 4.2; x += 0.6) K.place(K.box(0.5, 0.25, 0.05, COL.graniteDk), x, 1.38, { y: 0.3 }); // terrace masonry rhythm
    K.place(K.hall({ w: 3.3, d: 2, col: 1, roofH: 0.85 }), 0, -2.3, { y: 1.1 });
    K.place(K.hall({ w: 1.8, d: 1, col: 0.7, roofH: 0.55, base: 0.1 }), 0, 0.6, { y: 1.1 });
    for (const sx of [-1, 1]) K.place(K.hall({ w: 0.7, d: 4.3, col: 0.6, roofH: 0.42, base: 0.08, over: 0.25, open: true }), sx * 4.05, -1.4, { y: 1.1 });
    K.place(K.hall({ w: 7.4, d: 0.7, col: 0.6, roofH: 0.42, base: 0.08, over: 0.25, open: true }), 0, -3.55, { y: 1.1 });
    K.place(K.pagoda(3, { w: 0.75 }), -1.7, -0.6, { y: 1.1 }); // 석가탑
    // 다보탑: square stair base, four posts, octagonal storeys with a lotus, finial
    const D = K.group(K.box(1.1, 0.35, 1.1, COL.granite), K.box(0.75, 0.06, 0.75, COL.granite, 0, 1.0));
    for (const [px, pz] of [[-0.28, -0.28], [0.28, -0.28], [-0.28, 0.28], [0.28, 0.28], [0, 0]]) D.add(K.box(0.1, 0.65, 0.1, COL.granite, px, 0.35, pz));
    D.add(K.box(0.95, 0.07, 0.95, COL.granite, 0, 1.06)); D.add(K.cyl(0.28, 0.32, 0.25, 8, COL.granite, 0, 1.13)); D.add(K.cyl(0.42, 0.22, 0.12, 8, COL.granite, 0, 1.38));
    D.add(K.cyl(0.2, 0.24, 0.22, 8, COL.granite, 0, 1.5)); D.add(K.cyl(0.34, 0.2, 0.1, 8, COL.granite, 0, 1.72)); D.add(K.cyl(0.02, 0.05, 0.45, 6, COL.graniteDk, 0, 1.82));
    K.place(D, 1.7, -0.6, { y: 1.1 });
    // 석굴암 on the ridge: a grassy dome with its small front hall
    K.place(K.mound(1.1, 0.9), -4.5, -6.6); K.place(K.hall({ w: 1, d: 0.8, col: 0.45, roofH: 0.38, base: 0.05, over: 0.2 }), -4.5, -5.4, { y: h(-4.5, -5.4) - 0.05 });
    K.scatter(70, 5.5, 10, () => (K.R() < 0.6 ? K.pine(0.9) : K.leafy(0.8, K.autumn())), { avoid: (x, z) => Math.abs(x + 4.5) < 1.6 && Math.abs(z + 6.1) < 1.6 });
    K.scatter(14, 3, 6, () => K.leafy(0.6, K.R() < 0.5 ? COL.maple : COL.leaf), { avoid: (x, z) => Math.abs(x) < 5 && z > -4.2 && z < 3 });
    return { el: 0.5 };
  },
  // 해인사 장경판전: two long plain halls with slatted windows on a terrace among the 가야산 slopes
  janggyeong(K) {
    const flat = (x, z) => Math.max(0, 1 - Math.max(Math.abs(x) / 6, Math.abs(z + 0.3) / 4.2));
    const h = (x, z) => 1.4 + (1 - smooth(0, 0.35, flat(x, z))) * (Math.max(0, -z) * 0.55 + 0.6 + 0.9 * noise2(x * 0.6, z * 0.6)) - smooth(2.5, 9, z) * 1.4;
    K.terrain(h);
    const Y = h(0, 0);
    K.place(K.box(11, 0.15, 6.8, COL.granite), 0, -0.3, { y: Y - 0.1 });
    for (const z of [-1.9, 1.5]) {
      const H = K.hall({ w: 8.2, d: 1.7, col: 1.15, roofH: 0.7, base: 0.2, hip: false, over: 0.4, colC: COL.wood, doors: false, wall: "#d9ccae" });
      for (const sz of [-1, 1]) for (let i = 0; i < 15; i++) for (const yy of [0.32, 0.92]) H.add(K.box(0.32, 0.22, 0.03, COL.dark, -3.7 + i * 0.53, yy, sz * 0.79)); // 살창
      K.place(H, 0, z, { y: Y });
    }
    for (const sx of [-1, 1]) K.place(K.hall({ w: 1.3, d: 1.1, col: 0.8, roofH: 0.5, base: 0.15, hip: false, colC: COL.wood }), sx * 3.2, -0.2, { y: Y, rot: Math.PI / 2 });
    K.place(K.hall({ w: 2.6, d: 1.6, col: 0.9, roofH: 0.7 }), 0, 4.2, { y: h(0, 4.2) });
    K.scatter(110, 5, 10, () => (K.R() < 0.75 ? K.pine(1) : K.leafy(0.8, K.autumn())), { avoid: (x, z) => flat(x, z) > 0.05 || (Math.abs(x) < 2 && z > 3 && z < 5.5) });
    K.place(K.cloud(1.4), -5, -4, { y: 5.4 }); K.place(K.cloud(1), 4.5, -6, { y: 5.9 });
    return { el: 0.55, dist: 37, ty: 1.2 };
  },
  // 종묘: the long 정전 with its rows of red columns on the wide stone 월대, wings on either side, wooded grounds
  jongmyo(K) {
    K.terrain((x, z) => 0.06 * noise2(x, z) + bump(x, z, 0, -9, 4, 1.2));
    K.place(K.box(11.6, 0.35, 6.2, COL.granite), 0, 0.6, { y: 0 });
    const J = K.hall({ w: 10.4, d: 1.9, col: 1.2, roofH: 0.85, base: 0.3, hip: false, over: 0.5, wall: COL.wood, doors: false });
    K.place(J, 0, -2.2, { y: 0.35 });
    for (const sx of [-1, 1]) K.place(K.hall({ w: 4.6, d: 1.1, col: 0.85, roofH: 0.55, base: 0.15, hip: false, over: 0.3 }), sx * 6.3, 0.4, { y: 0, rot: Math.PI / 2 });
    K.place(K.box(0.9, 0.06, 5, COL.graniteDk), 0, 6, { y: 0 }); // 신로
    K.place(K.hall({ w: 2, d: 0.9, col: 0.8, roofH: 0.5, base: 0.1, hip: false }), 0, 4.4);
    K.wall([[-7.2, 4.4], [-1.2, 4.4]], { h: 0.6, t: 0.2, c: COL.brick, merlon: false }); K.wall([[1.2, 4.4], [7.2, 4.4]], { h: 0.6, t: 0.2, c: COL.brick, merlon: false });
    K.scatter(90, 7.2, 10, () => (K.R() < 0.5 ? K.pine(1) : K.leafy(0.9)), {});
    K.scatter(18, 5, 7.2, () => K.leafy(0.8), { avoid: (x, z) => Math.abs(x) < 7.4 && z < 4.8 && z > -4 });
    return { el: 0.5 };
  },
  // 창덕궁: 인정전 with its two-tier roof on a double terrace inside its cloister, and the 부용지 pond of the rear garden
  changdeok(K) {
    const h = (x, z) => 0.06 * noise2(x, z) + smooth(-3, -8, z) * 1.8 + bump(x, z, 5, -3, 2.5, 1.3);
    K.terrain(h, { water: -0.2, color: (x, y, z) => (Math.hypot(x - 4.2, z - 2.8) < 1.6 && y < 0 ? COL.granite : null) });
    // 부용지 (dig the pond: overwrite by a lower square of stone with water)
    K.place(K.box(3.2, 0.25, 3.2, COL.granite), 4.4, 3, { y: -0.25 }); K.place(K.box(2.7, 0.18, 2.7, COL.water), 4.4, 3, { y: -0.22 });
    K.place(K.leafy(0.5), 4.4, 3, { y: -0.05 }); K.place(K.mound(0.45, 0.12), 4.4, 3, { y: -0.05 });
    K.place(K.hall({ w: 1.2, d: 0.9, col: 0.55, roofH: 0.45, base: 0.1, over: 0.25 }), 4.4, 4.8);
    K.place(K.hall({ w: 2.4, d: 1.2, col: 0.7, roofH: 0.55, tiers: 2 }), 4.6, 0.2, { y: h(4.6, 0.2) - 0.1 }); // 주합루
    K.place(K.box(5.6, 0.25, 4.6, COL.granite), -1.6, -0.9, { y: 0 }); K.place(K.box(4.6, 0.25, 3.6, COL.granite), -1.6, -1.1, { y: 0.25 });
    K.place(K.hall({ w: 3.4, d: 2.1, col: 1, roofH: 0.8, tiers: 2, base: 0.15 }), -1.6, -1.3, { y: 0.5 });
    const cl = [[-5.4, -4.4], [2.2, -4.4], [2.2, 3.4], [-5.4, 3.4]];
    for (let i = 0; i < 4; i++) { const [x0, z0] = cl[i], [x1, z1] = cl[(i + 1) % 4], len = Math.hypot(x1 - x0, z1 - z0); K.place(K.hall({ w: len, d: 0.7, col: 0.5, roofH: 0.38, base: 0.05, over: 0.2, open: true }), (x0 + x1) / 2, (z0 + z1) / 2, { rot: -Math.atan2(z1 - z0, x1 - x0) }); }
    K.place(K.hall({ w: 2, d: 1, col: 0.7, roofH: 0.55, base: 0.15 }), -1.6, 3.4);
    K.scatter(70, 5.6, 10, () => K.leafy(0.85, K.R() < 0.6 ? K.autumn() : COL.leaf), { avoid: (x, z) => Math.hypot(x - 4.4, z - 3) < 2.2 || (x > -6 && x < 2.8 && z > -5 && z < 4) });
    return { el: 0.55 };
  },
  // 수원 화성: the stone circuit wall climbing 팔달산 with its square bastions, 장안문 and its 옹성, 화홍문 over the stream
  hwaseong(K) {
    const stream = (x, z) => Math.abs(x - 3.2 - 0.6 * Math.sin(z * 0.5));
    const h = (x, z) => 0.05 * noise2(x, z) + bump(x, z, -5, -3.5, 3.2, 3) - (stream(x, z) < 0.6 ? 0.45 : 0);
    K.terrain(h, { water: -0.25 });
    const loop = []; for (let i = 0; i < 30; i++) { const a = (i / 30) * Math.PI * 2; loop.push([Math.cos(a) * (6.6 + 0.5 * Math.sin(a * 3)), Math.sin(a) * (6.2 + 0.4 * Math.cos(a * 2))]); }
    K.wall(loop, { h: 0.55, t: 0.34, closed: true });
    for (const i of [2, 7, 12, 17, 22, 27]) { const [x, z] = loop[i]; K.place(K.box(0.8, 0.75, 0.8, COL.granite), x, z, { y: K.at(x, z) - 0.15 }); }
    // 장안문 with its 옹성 in front
    K.place(K.gate({ w: 2.4, d: 1.2, h: 1.05, tiers: 2 }), 0, loop[7][1] + 0.05, { y: K.at(0, 6.4) - 0.1 });
    const og = []; for (let i = 0; i <= 10; i++) { const a = Math.PI * (i / 10); og.push([Math.cos(a) * 1.9, 6.4 + Math.sin(a) * 1.5]); } K.wall(og, { h: 0.5, t: 0.3 });
    // 화홍문: arched sluice over the stream with a pavilion
    const [hx, hz] = loop[3];
    const HH = K.group(K.box(2.0, 0.5, 1, COL.granite)); for (let i = 0; i < 5; i++) HH.add(K.box(0.18, 0.3, 1.02, COL.dark, -0.72 + i * 0.36, 0, 0));
    const hp = K.hall({ w: 1.6, d: 0.8, col: 0.5, roofH: 0.45, base: 0, over: 0.25 }); hp.position.y = 0.5; HH.add(hp);
    K.place(HH, 3.2 + 0.6 * Math.sin(hz * 0.5), hz, { y: -0.3, rot: Math.PI / 2 });
    K.place(K.hall({ w: 1.4, d: 1, col: 0.55, roofH: 0.5, base: 0.1, tiers: 2 }), -5, -3.5, { y: K.at(-5, -3.5) - 0.05 }); // 서장대
    // 공심돈
    const G = K.group(K.cyl(0.55, 0.7, 1.6, 8, COL.brick), K.cyl(0.62, 0.62, 0.12, 8, COL.granite, 0, 1.6)); const gp = K.hall({ w: 0.8, d: 0.8, col: 0.35, roofH: 0.35, base: 0, over: 0.2 }); gp.position.y = 1.7; G.add(gp);
    K.place(G, loop[25][0], loop[25][1], { y: K.at(loop[25][0], loop[25][1]) - 0.1 });
    for (const [x, z, w] of [[-1, 0.5, 2.6], [-1.2, 2.2, 1.8], [1.1, -1.4, 2], [0.2, -3, 1.6]]) K.place(K.house(w, 1.1), x, z, { rot: 0.05 });
    K.scatter(45, 0, 6, () => K.pine(0.8), { avoid: (x, z) => Math.abs(x + 0.2) < 2.8 && Math.abs(z + 0.4) < 3.6 || stream(x, z) < 0.9, minY: 0.4 });
    K.scatter(40, 7.6, 10, () => K.leafy(0.75), { avoid: (x, z) => stream(x, z) < 0.9 || Math.hypot(x, z - 7) < 2.2 });
    return { el: 0.62 };
  },
  // 경주역사유적지구: 첨성대 among the grassy royal tumuli of 대릉원, rapeseed fields and the 월지 pond
  gyeongju(K) {
    const h = (x, z) => 0.05 * noise2(x, z) - (Math.hypot((x - 5) / 1.5, z + 4.5) < 1.3 ? 0.4 : 0);
    K.terrain(h, { water: -0.2, color: (x, y, z) => (Math.abs(x - 2.6) < 1.6 && z > 1.8 && z < 4.6 && y > -0.1 ? (Math.floor(z * 2) % 2 ? "#e4c842" : "#c9b23a") : null) });
    const C = new K.THREE.LatheGeometry([[0.95, 0], [0.92, 0.6], [0.82, 1.3], [0.66, 2.0], [0.55, 2.55], [0.52, 2.9], [0.0, 2.9]].map(([r, y]) => new K.THREE.Vector2(r, y)), 14);
    const CH = K.group(K.box(2.1, 0.22, 2.1, COL.granite), (() => { const m = K.mesh(C, "#c4b495"); m.position.y = 0.22; return m; })());
    for (let i = 1; i < 9; i++) { const r = 0.95 - i * 0.05; CH.add(K.cyl(r + 0.012, r + 0.012, 0.03, 14, "#a89a7c", 0, 0.22 + i * 0.32 - (i > 6 ? i * 0.01 : 0))); }
    CH.add(K.box(0.3, 0.32, 0.2, COL.dark, 0, 1.25, 0.74)); for (const r of [0, Math.PI / 2]) { const b = K.box(1.25, 0.14, 0.18, "#b6a685", 0, 3.12, 0.38); const b2 = K.box(1.25, 0.14, 0.18, "#b6a685", 0, 3.12, -0.38); const gg = K.group(b, b2); gg.rotation.y = r; CH.add(gg); }
    K.place(CH, -0.4, 1.4);
    for (const [x, z, r, hh] of [[-4.5, -4.5, 2.1, 1.5], [-2.1, -5.8, 1.5, 1.1], [-6.4, -1.2, 1.4, 1], [-3.2, -2.2, 1.1, 0.8], [1.2, -5.4, 1.2, 0.85], [-5.2, 2.6, 1, 0.7], [-2.6, -4.2, 1.3, 0.95]]) K.place(K.mound(r, hh, COL.grassDk), x, z);
    K.place(K.mound(1.7, 1.2, COL.grassDk), -6.6, -4.6); K.place(K.mound(1.6, 1.25, COL.grassDk), -7.8, -3.6);
    for (const [x, z, rot] of [[5.4, -3, 0.2], [3.6, -4.6, 1.2]]) K.place(K.hall({ w: 1.5, d: 1, col: 0.55, roofH: 0.45, base: 0.1, over: 0.25 }), x, z, { rot });
    K.scatter(50, 6.5, 10, () => K.leafy(0.8, K.R() < 0.3 ? COL.amber : COL.leaf), { avoid: (x, z) => Math.hypot((x - 5) / 1.5, z + 4.5) < 1.6 });
    for (let i = 0; i < 6; i++) K.place(K.leafy(0.75, COL.leaf), 3.8 + (i % 3) * 0.7, -0.6 + Math.floor(i / 3) * 0.8); // 계림
    return { el: 0.5 };
  },
  // 고인돌: table and go-board dolmens scattered over low grassy hills
  dolmen(K) {
    const h = (x, z) => 0.35 * noise2(x * 0.35, z * 0.35) + bump(x, z, -3, -5, 4, 1.6) + bump(x, z, 5, -4, 3, 1.1);
    K.terrain(h);
    const table = () => { const g = K.group(); for (const sx of [-1, 1]) { const s = K.box(0.22, 1.1, 1.3, COL.rock, sx * 0.75, 0, 0); s.rotation.z = sx * 0.05; g.add(s); } const cap = K.box(2.6, 0.32, 2.1, COL.rock, 0, 1.08, 0); cap.rotation.y = 0.15; cap.rotation.z = 0.04; g.add(cap); return g; };
    const board = () => { const g = K.group(); for (const [px, pz] of [[-0.6, -0.5], [0.6, -0.5], [0, 0.6]]) g.add(K.rock(0.25)); g.children.forEach((c, i) => c.position.set([-0.6, 0.6, 0][i], 0.12, [-0.5, -0.5, 0.6][i])); const cap = K.rock(1.1); cap.scale.set(1.3, 0.35, 1); cap.position.y = 0.5; g.add(cap); return g; };
    K.place(table(), 0, 1.2, { rot: 0.3, s: 1.3 });
    for (const [x, z, t, r] of [[-3.5, 2.6, 0, 1], [3.2, 2.4, 1, 0.4], [-2, -1.6, 1, 2], [2.4, -1, 0, 0.9], [5.4, 0.8, 1, 2.2], [-5.2, -0.4, 1, 0.6], [0.6, 5, 1, 1.4], [-1, -4.6, 0, 0.2]]) K.place(t ? board() : table(), x, z, { rot: r, s: 0.8 + (x * 7 + z) % 3 * 0.1 });
    K.place(K.box(0.8, 0.02, 9, COL.earth), 0.8, 2.6, { rot: 0.4 });
    K.scatter(28, 6, 10, () => (K.R() < 0.5 ? K.pine(0.9) : K.leafy(0.8)), {});
    K.scatter(30, 0, 10, () => K.rock(0.18), {});
    return { el: 0.5 };
  },
  // 제주 화산섬과 용암동굴: 성산일출봉's tuff cone rising from the sea, 한라산 with 백록담 behind, an 오름 or two
  jeju(K) {
    const sea = -0.9;
    const cone = (x, z) => { const r = Math.hypot(x - 3.2, z - 1.6); return r < 2.1 ? 2.6 - 1.4 * smooth(2.1, 0.4, r) : 2.6 * Math.exp(-(((r - 2.1) / 1.25) ** 2)); };
    const halla = (x, z) => { const r = Math.hypot(x + 3.6, z + 4); return 4.6 * Math.exp(-((r / 4.4) ** 1.6)) - (r < 0.8 ? 0.6 * (1 - r / 0.8) : 0); };
    const land = (x, z) => Math.max(sea - 0.6, -1.25 + 1.6 * smooth(7.5, 2.5, Math.hypot(x + 2, z + 2.4)));
    const h = (x, z) => Math.max(land(x, z) + halla(x, z) + bump(x, z, -6.2, 1.4, 1.1, 0.8) + bump(x, z, 0.2, 2.3, 0.9, 0.6) + 0.08 * noise2(x * 1.4, z * 1.4), sea - 0.7 + cone(x, z) * 1.15 + (cone(x, z) > 0.4 ? 0.15 * noise2(x * 3, z * 3) : 0));
    K.terrain(h, { water: sea, n: 30, color: (x, y, z, ny) => (y < sea + 0.1 ? COL.basalt : ny < 0.6 ? COL.basalt : y > 3.4 ? "#7d9a73" : Math.hypot(x - 3.2, z - 1.6) < 3.5 && ny < 0.8 ? "#9a7d5c" : null) });
    for (let i = 0; i < 10; i++) K.place(K.house(0.7, 0.55, true), -4 + (i % 5) * 0.8, 3 + Math.floor(i / 5) * 0.9, { rot: (i % 3) * 0.2 });
    K.place(K.mesh(new K.THREE.CylinderGeometry(0.35, 0.35, 0.05, 10), COL.dark), -6.2, 3.9, { y: K.at(-6.2, 3.9) + 0.01 }); // 용암동굴 입구
    K.scatter(30, 0, 10, () => K.leafy(0.55, COL.pineDk), { minY: sea + 0.4, maxY: 2.8, avoid: (x, z) => Math.hypot(x - 3.2, z - 1.6) < 3 });
    K.place(K.cloud(1.2), -1.6, -6, { y: 5.4 });
    return { el: 0.42, ty: 0.6 };
  },
  // 조선왕릉: the royal mound with its stone screen and figures on the slope, 정자각 below, the red 홍살문, pine woods
  wangneung(K) {
    const h = (x, z) => smooth(0, -6, z) * 2.4 + bump(x, z, 0, -7.5, 4, 1.3) + 0.06 * noise2(x, z);
    K.terrain(h);
    const top = h(0, -4.3);
    K.place(K.box(4.6, 0.2, 3.6, COL.grassDk), 0, -4.4, { y: top - 0.1 });
    K.place(K.mound(1.25, 0.95), 0, -4.6, { y: top + 0.1 }); K.place(K.cyl(1.28, 1.3, 0.3, 14, COL.granite), 0, -4.6, { y: top + 0.05 });
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; K.place(K.box(0.07, 0.3, 0.07, COL.granite), Math.cos(a) * 1.65, -4.6 + Math.sin(a) * 1.65, { y: top + 0.1 }); }
    for (const sx of [-1, 1]) { K.place(K.box(0.18, 0.55, 0.18, COL.granite), sx * 1.2, -2.9, { y: top + 0.1 }); K.place(K.box(0.18, 0.45, 0.18, COL.granite), sx * 0.7, -2.6, { y: top + 0.1 }); K.place(K.cyl(0.07, 0.08, 0.8, 8, COL.granite), sx * 1.9, -3.4, { y: top + 0.1 }); }
    K.place(K.box(0.6, 0.12, 0.4, COL.granite), 0, -3.1, { y: top + 0.1 });
    const J = K.group(K.hall({ w: 2.4, d: 1.2, col: 0.75, roofH: 0.55, hip: false })); const J2 = K.hall({ w: 1.4, d: 1, col: 0.75, roofH: 0.5, hip: false }); J2.rotation.y = Math.PI / 2; J2.position.z = 1.0; J.add(J2);
    K.place(J, 0, 0.3);
    K.place(K.box(0.5, 0.05, 5.2, COL.granite), 0, 3.8, { y: K.at(0, 3.8) + 0.01 });
    const Hs = K.group(); for (const sx of [-1, 1]) Hs.add(K.cyl(0.07, 0.08, 1.6, 6, COL.red, sx * 0.9, 0, 0)); Hs.add(K.box(2.0, 0.08, 0.08, COL.red, 0, 1.25, 0)); Hs.add(K.box(2.0, 0.08, 0.08, COL.red, 0, 1.5, 0)); for (let i = 0; i < 11; i++) Hs.add(K.box(0.03, 0.5, 0.03, COL.red, -0.75 + i * 0.15, 1.3, 0));
    K.place(Hs, 0, 6.2);
    K.scatter(120, 3.2, 10, () => K.pine(1.05), { avoid: (x, z) => Math.abs(x) < 2.6 && z > -6.5 });
    return { el: 0.45 };
  },
  // 역사마을 하회: tile-roofed and thatched houses inside the bend of the 낙동강, the cliff of 부용대 across, the old zelkova
  village(K) {
    const riv = (x, z) => { const r = Math.hypot(x, (z + 0.5) * 1.05), a = Math.atan2(z + 0.5, x); return Math.abs(r - 6.3) < 0.9 && !(a > 1.1 && a < 2.0) ? 1 : 0; };
    const h = (x, z) => { const r = Math.hypot(x, (z + 0.5) * 1.05), a = Math.atan2(z + 0.5, x); const inBend = a > 1.1 && a < 2.0; const band = inBend ? 1 : smooth(0.4, 1.1, Math.abs(r - 6.3)); return -0.5 + band * (0.75 + (r > 6.3 && z < -3 && !inBend ? smooth(7, 8, r) * 2.6 : 0)) + 0.06 * noise2(x, z); };
    K.terrain(h, { water: -0.05, color: (x, y, z, ny) => (ny < 0.6 ? "#a08a70" : y > 0.1 && y < 0.4 && Math.hypot(x, z + 0.5) > 7.2 ? (noise2(x * 2, z * 2) > 0 ? "#a8b85a" : "#b9c46a") : null) });
    const homes = [[0, 0, 2.3, 1.2, 0, 0], [-2.2, -1.6, 2, 1.1, 0, 0.3], [1.4, -2.4, 1.8, 1, 0, -0.2], [-1.6, 1.8, 1.6, 0.9, 0, 0.5], [2.6, 1.2, 1.5, 0.9, 0, -0.4], [-3.8, 0.4, 1.1, 0.8, 1, 0.9], [3.6, -0.8, 1.1, 0.8, 1, -0.9], [-0.4, 3.4, 1.1, 0.8, 1, 0.1], [1.8, 3.2, 1, 0.8, 1, -0.3], [-3, 2.8, 1, 0.8, 1, 0.7], [-4, -2.6, 1, 0.8, 1, 1.2], [3.8, 2.6, 1, 0.8, 1, -0.8], [0.2, -4, 1.2, 0.8, 1, 0], [-1.6, -3.6, 1, 0.8, 1, 0.4]];
    for (const [x, z, w, d, th, r] of homes) K.place(K.house(w, d, !!th), x, z, { rot: r });
    K.place(K.hall({ w: 1.2, d: 0.9, col: 0.5, roofH: 0.45, base: 0.1, hip: false, over: 0.25 }), 0.6, -1.1, { rot: Math.PI / 2 });
    K.place(K.leafy(1.8, "#6f9a48"), -0.4, -0.9);
    K.wall([[-1.4, 1.1], [1.4, 1.1]], { h: 0.3, t: 0.12, c: COL.earth, merlon: false });
    K.scatter(45, 7, 10, () => K.pine(0.9), { minY: 0.9 }); K.scatter(14, 7, 10, () => K.leafy(0.7), { maxY: 0.6, minY: 0.1 });
    K.scatter(16, 0, 5.2, () => K.leafy(0.6), { avoid: (x, z) => homes.some(([hx, hz]) => Math.hypot(x - hx, z - hz) < 1.3) });
    return { el: 0.6 };
  },
  // 남한산성: the wall riding the ridges around a high basin, 남문 in front, 수어장대 on the highest point
  namhan(K) {
    const ridge = (a) => 5.2 + 0.6 * Math.sin(a * 3 + 0.4);
    const h = (x, z) => { const r = Math.hypot(x, z), a = Math.atan2(z, x), rr = ridge(a); return 1.4 + 2.6 * Math.exp(-(((r - rr) / 1.6) ** 2)) - (r > rr ? smooth(rr, 10.5, r) * 2.2 : 0) + 0.25 * noise2(x * 0.6, z * 0.6) + bump(x, z, -3.6, -4.4, 1.4, 0.9); };
    K.terrain(h, { color: (x, y, z, ny) => (ny < 0.5 ? COL.rock : noise2(x * 0.8, z * 0.8) > 0.15 ? COL.grassDk : COL.grass) });
    const loop = []; for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; let best = ridge(a), bh = -9; for (let r = 4; r < 6.8; r += 0.15) { const y = h(Math.cos(a) * r, Math.sin(a) * r); if (y > bh) { bh = y; best = r; } } loop.push([Math.cos(a) * best, Math.sin(a) * best]); }
    K.wall(loop, { h: 0.45, t: 0.3, closed: true, c: "#cfc6b4" });
    const [gx, gz] = loop[10]; K.place(K.gate({ w: 1.6, d: 0.9, h: 0.8 }), gx, gz, { y: K.at(gx, gz) - 0.15, rot: -Math.atan2(gz, gx) + Math.PI / 2 });
    const [sx, sz] = loop[25]; K.place(K.hall({ w: 1.5, d: 1.1, col: 0.6, roofH: 0.5, tiers: 2 }), sx * 0.9, sz * 0.9, { y: K.at(sx * 0.9, sz * 0.9) - 0.05 });
    for (const [x, z, w] of [[-0.6, 0.6, 2.4], [1.2, -0.8, 1.8], [-1.6, -1.4, 1.6], [0.8, 1.8, 1.4]]) K.place(K.house(w, 1), x, z, { y: K.at(x, z) - 0.03 });
    K.scatter(140, 0, 10, () => (K.R() < 0.6 ? K.pine(0.85) : K.leafy(0.75, K.autumn())), { avoid: (x, z) => Math.hypot(x, z) < 2.6 || loop.some(([lx, lz]) => Math.hypot(x - lx, z - lz) < 0.6) });
    K.place(K.cloud(1.3), 6, 2, { y: 4.6 });
    return { el: 0.58 };
  },
  // 백제역사유적지구: the slender 정림사지 오층석탑 before its hall, 부소산 and the 백마강 behind, 궁남지 with its island pavilion
  baekje(K) {
    const h = (x, z) => 0.05 * noise2(x, z) + bump(x, z, -4, -5.5, 3.2, 2.6) - smooth(-6.2, -7.5, z + 0.3 * x) * 1.2 - (Math.hypot((x - 4.4) / 1.3, z - 3) < 1.6 ? 0.5 : 0);
    K.terrain(h, { water: -0.3, color: (x, y, z, ny) => (ny < 0.6 && y > 0 ? "#9a8a72" : null) });
    K.place(K.pagoda(5, { w: 0.85, h: 0.5, slender: 1.25 }), 0, 1);
    K.place(K.hall({ w: 3.4, d: 1.8, col: 0.95, roofH: 0.8 }), 0, -2.2);
    K.place(K.hall({ w: 1.6, d: 0.9, col: 0.6, roofH: 0.45, base: 0.1 }), 0, 4);
    K.wall([[-3, 4], [-0.9, 4]], { h: 0.4, t: 0.12, c: COL.earth, merlon: false }); K.wall([[0.9, 4], [3, 4]], { h: 0.4, t: 0.12, c: COL.earth, merlon: false });
    for (const sx of [-1, 1]) K.place(K.hall({ w: 6, d: 0.6, col: 0.45, roofH: 0.35, base: 0.05, over: 0.2, open: true }), sx * 3, 0.6, { rot: Math.PI / 2 });
    K.place(K.mound(0.5, 0.2), 4.4, 3, { y: -0.35 }); K.place(K.hall({ w: 0.8, d: 0.8, col: 0.5, roofH: 0.45, base: 0, over: 0.2 }), 4.4, 3, { y: -0.2 });
    K.place(K.box(0.15, 0.06, 1.6, COL.wood), 4.4, 4.3, { y: -0.2 });
    K.place(K.hall({ w: 1, d: 1, col: 0.45, roofH: 0.45, base: 0.05, over: 0.2 }), -4, -5.4, { y: K.at(-4, -5.4) - 0.05 });
    K.scatter(60, 4, 10, () => (K.R() < 0.6 ? K.pine(0.9) : K.leafy(0.8)), { minY: 0.6 });
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; K.place(K.leafy(0.55, "#9cc45e", 1.3), 4.4 + Math.cos(a) * 2.2, 3 + Math.sin(a) * 1.7); }
    return { el: 0.5 };
  },
  // 산사: a mountain temple climbing three terraces up the slope, 일주문 to 대웅전, autumn woods and drifting mist
  sansa(K) {
    const ter = (z) => (z > 2.5 ? 0.4 : z > 0.2 ? 1.1 : z > -2.2 ? 1.8 : 2.5);
    const inSite = (x, z) => Math.abs(x) < 3.2 && z > -4.4 && z < 5;
    const h = (x, z) => { const m = 0.8 + 0.28 * Math.hypot(x, z) + 0.6 * noise2(x * 0.5, z * 0.5) + bump(x, z, -5, -6, 3, 3.2) + bump(x, z, 5.5, -5, 3, 2.6) - smooth(4, 9.5, z) * 1.5; return inSite(x, z) ? ter(z) : Math.max(m, ter(Math.min(5, Math.max(-4.4, z))) + 0.2); };
    K.terrain(h);
    for (const z of [2.5, 0.2, -2.2]) K.place(K.box(6.4, 0.08, 0.12, COL.granite), 0, z, { y: ter(z + 0.1) - 0.02 });
    K.place(K.hall({ w: 2.6, d: 1.6, col: 0.85, roofH: 0.75, base: 0.2 }), 0, -3.3);
    K.place(K.pagoda(3, { w: 0.55 }), 0, -1.4);
    for (const sx of [-1, 1]) K.place(K.hall({ w: 1.6, d: 1, col: 0.6, roofH: 0.5, base: 0.12 }), sx * 2.1, -1.2, { rot: (-sx * Math.PI) / 2 });
    K.place(K.hall({ w: 2.4, d: 1.1, col: 0.6, roofH: 0.5, tiers: 2, open: true }), 0, 1.2); // 누각
    K.place(K.hall({ w: 0.9, d: 0.9, col: 0.55, roofH: 0.45, base: 0.08, open: true }), 2.4, 1.4); // 범종각
    const I = K.group(K.cyl(0.08, 0.09, 0.9, 6, COL.wood, -0.5), K.cyl(0.08, 0.09, 0.9, 6, COL.wood, 0.5)); const ir = K.roof(1.7, 0.8, 0.4, { hip: false }); ir.position.y = 0.9; I.add(ir); K.place(I, 0, 4.2); // 일주문
    for (let i = 0; i < 6; i++) K.place(K.box(1, 0.1, 0.3, COL.granite), 0, 2.3 - i * 0.04, { y: ter(2.6) + i * 0.1 - 0.4 });
    K.scatter(150, 3.4, 10, () => (K.R() < 0.4 ? K.pine(0.95) : K.leafy(0.8, K.autumn())), { avoid: inSite });
    K.place(K.cloud(1.5), -4.6, -1.5, { y: 4.4 }); K.place(K.cloud(1.2), 5, 0.5, { y: 3.8 }); K.place(K.cloud(1), 2, -7, { y: 5.6 });
    return { el: 0.5 };
  },
  // 서원: 병산서원's layout, river and cliff in front, the open 만대루, the lecture hall between two dormitories, the shrine behind
  seowon(K) {
    const site = (z) => (z > 3.2 ? 0.25 : z > 0.8 ? 0.35 : z > -2.6 ? 0.75 : 1.15);
    const h = (x, z) => {
      if (z > 4.2) return -0.55 * smooth(4.2, 5.4, z) * (1 - smooth(6.2, 7, z)) + smooth(6.6, 7.4, z) * (0.3 + 0.1 * noise2(x, z)) + 0.25 * (1 - smooth(4.2, 5.4, z)); // the 낙동강 in front, a sand bank across
      const inner = Math.abs(x) < 4.2 && z > -4.2;
      const hill = 0.6 + smooth(-3.5, -7.5, z) * 2.2 + smooth(4.2, 7, Math.abs(x)) * 1.1 + 0.35 * noise2(x * 0.5, z * 0.5);
      return inner ? site(z) : Math.max(site(Math.max(-4.2, z)), hill * smooth(4.6, 3.4, z) + 0.25);
    };
    K.terrain(h, { water: -0.25, color: (x, y, z, ny) => (z > 6.5 ? COL.sand : null) });
    K.place(K.hall({ w: 6, d: 1.3, col: 1, roofH: 0.6, base: 0.12, open: true, hip: false, over: 0.35 }), 0, 1.7); // 만대루
    K.place(K.hall({ w: 3.6, d: 1.5, col: 0.8, roofH: 0.65 }), 0, -1.7); // 입교당
    for (const sx of [-1, 1]) K.place(K.hall({ w: 2, d: 1, col: 0.6, roofH: 0.5, base: 0.15, hip: false }), sx * 2.2, -0.2, { rot: (-sx * Math.PI) / 2 }); // 동재·서재
    K.place(K.hall({ w: 1.4, d: 1, col: 0.6, roofH: 0.5, base: 0.15, hip: false }), 0, -3.4); // 사당
    K.wall([[-1.4, -2.7], [1.4, -2.7], [1.4, -4.1], [-1.4, -4.1]], { h: 0.4, t: 0.12, c: COL.brick, merlon: false, closed: true });
    K.place(K.hall({ w: 1, d: 0.5, col: 0.5, roofH: 0.35, base: 0.05, hip: false }), 0, 3.1); // 복례문
    K.wall([[-4, 3.1], [-0.6, 3.1]], { h: 0.35, t: 0.1, c: COL.earth, merlon: false }); K.wall([[0.6, 3.1], [4, 3.1]], { h: 0.35, t: 0.1, c: COL.earth, merlon: false });
    for (const [x, z, c] of [[-3.2, -1.6, COL.ginkgo], [3.3, 1, COL.pink], [-3.3, 1.2, COL.pink], [2.8, -3.2, COL.ginkgo]]) K.place(K.leafy(c === COL.ginkgo ? 1.3 : 0.8, c), x, z);
    K.scatter(90, 5, 10, () => (K.R() < 0.65 ? K.pine(0.9) : K.leafy(0.8, K.autumn())), { minY: 0.5, avoid: (x, z) => z > 3.5 && z < 6.8 });
    return { el: 0.55 };
  },
  // 한국의 갯벌: mudflats with winding tidal creeks, round reed beds, stake rows and a boat waiting for the tide
  mudflat(K) {
    const creek = (x, z) => Math.min(Math.abs(x - 1.5 * Math.sin(z * 0.45) - 0.8), Math.abs(x + 4 - 1.2 * Math.sin(z * 0.6 + 1)) + (z < -1 ? 9 : 0), Math.abs(z - 2 - 0.8 * Math.sin(x * 0.5)) + (x < 0 ? 9 : 0));
    const h = (x, z) => { const shore = smooth(-5.3, -5.8, z) * 0.75 + smooth(-6, -8.5, z) * 0.6; const sea = smooth(5.5, 7.5, z) * 0.6; return -0.12 + shore - sea + 0.04 * noise2(x * 2, z * 2) - (creek(x, z) < 0.35 ? 0.25 : 0); };
    K.terrain(h, { water: -0.2, n: 30, color: (x, y, z) => (y > 0.5 ? null : y > -0.17 ? (noise2(x * 3, z * 3) > 0.3 ? COL.mudWet : COL.mud) : COL.mudWet) });
    for (const [x, z, r] of [[-5.5, -3.6, 1.4], [-3, -4.4, 1], [4.6, -3.4, 1.3], [3, -4.8, 0.8], [6.2, -1.8, 0.9]]) {
      for (let i = 0; i < 46; i++) { const a = K.R() * 6.28, d = Math.sqrt(K.R()) * r; const c = K.cyl(0.0, 0.06, 0.4 + K.R() * 0.25, 4, K.R() < 0.5 ? COL.reed : "#b08a54"); K.place(c, x + Math.cos(a) * d, z + Math.sin(a) * d); }
    }
    for (let row = 0; row < 3; row++) for (let i = 0; i < 12; i++) K.place(K.cyl(0.03, 0.03, 0.55, 5, COL.wood), -1 + i * 0.5, 3.2 + row * 0.6, { y: K.at(-1 + i * 0.5, 3.2 + row * 0.6) - 0.1 });
    const boat = K.group(K.box(1.4, 0.25, 0.5, "#e8e2d4"), K.box(0.5, 0.3, 0.4, "#3a6ea5", -0.2, 0.25, 0)); K.place(boat, -2.6, 1.2, { rot: 0.5, y: K.at(-2.6, 1.2) - 0.05 });
    for (let i = 0; i < 18; i++) { const b = K.mesh(new K.THREE.ConeGeometry(0.06, 0.18, 3), COL.white); b.rotation.z = Math.PI / 2; K.place(b, 1 + K.R() * 4, -1 + K.R() * 3, { y: 1.6 + K.R() * 1.2 }); }
    K.wall([[-6.5, -5.5], [6.5, -5.5]], { h: 0.2, t: 0.45, c: COL.granite, merlon: false });
    for (const [x, z] of [[-3, -7], [-1.6, -7.4], [2, -7.1], [3.4, -7.4]]) K.place(K.house(1, 0.7, x > 0), x, z, { y: K.at(x, z) - 0.03 });
    K.scatter(25, 7, 10, () => K.pine(0.8), { minY: 0.9 });
    return { el: 0.55 };
  },
  // 가야고분군: great round mounds lined along a ridge above the valley
  gaya(K) {
    const ridgeZ = (x) => -1.5 + 0.08 * x * x * 0.3 + 0.6 * Math.sin(x * 0.35);
    const h = (x, z) => 0.3 + 2.4 * Math.exp(-(((z - ridgeZ(x)) / 2.6) ** 2)) * smooth(-11, -2, -Math.abs(x) - 2) + 0.12 * noise2(x * 0.7, z * 0.7) - smooth(4, 8, z) * 0.6;
    K.terrain(h);
    for (const [x, r] of [[-6.4, 0.9], [-4.6, 1.1], [-2.6, 1.35], [-0.4, 1.6], [2, 1.4], [4.1, 1.2], [5.9, 1]]) { const z = ridgeZ(x); K.place(K.mound(r, r * 0.72, "#a3c46c"), x, z, { y: K.at(x, z) - 0.1 }); }
    for (let i = 0; i < 6; i++) { const x = -5 + i * 2.2, z = ridgeZ(x) + 2.2; K.place(K.mound(0.5, 0.35, COL.grass), x, z, { y: K.at(x, z) - 0.05 }); }
    const path = []; for (let x = -8; x <= 8; x += 0.5) path.push([x, ridgeZ(x) + 0.9]);
    for (const [x, z] of path) K.place(K.box(0.5, 0.02, 0.3, COL.earth), x, z, { y: K.at(x, z) + 0.01 });
    for (const [x, z] of [[-2, 5.4], [0, 5.8], [2.2, 5.2]]) K.place(K.house(1.2, 0.8), x, z);
    K.scatter(70, 4, 10, () => K.pine(0.85), { avoid: (x, z) => Math.abs(z - ridgeZ(x) - 0.4) < 2.6 || z > 4.4 });
    return { el: 0.45 };
  },
  // 반구천의 암각화: the carved cliff of 반구대 (whales, deer, hunters) over the 대곡천, the 천전리 slab beside it
  petroglyph(K) {
    const strm = (x, z) => Math.abs(z - 1.2 - 0.5 * Math.sin(x * 0.4));
    const h = (x, z) => { const cliff = smooth(-0.2, -1.2, z) * (3.4 + 0.5 * noise2(x * 0.5, z)) + smooth(-3, -8, z) * 1.2; return 0.3 + cliff - (strm(x, z) < 1 ? 0.55 : 0) + 0.05 * noise2(x * 2, z * 2) + (z > 3 ? smooth(5, 9, z) * 0.6 : 0); };
    K.terrain(h, { water: -0.1, n: 30, color: (x, y, z, ny) => (ny < 0.55 ? "#9b8c78" : null) });
    // the panel: a canvas drawn with the carvings, on a plane against the cliff
    const cv = document.createElement("canvas"); cv.width = 512; cv.height = 256; const g = cv.getContext("2d");
    g.fillStyle = "#8a7a66"; g.fillRect(0, 0, 512, 256); for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(${60 + Math.random() * 40},${50 + Math.random() * 30},40,.25)`; g.fillRect(Math.random() * 512, Math.random() * 256, 3, 2); }
    g.fillStyle = "#e9dcc3"; g.strokeStyle = "#e9dcc3"; g.lineWidth = 4;
    const whale = (x, y, s, r) => { g.save(); g.translate(x, y); g.rotate(r); g.scale(s, s); g.beginPath(); g.ellipse(0, 0, 10, 26, 0, 0, Math.PI * 2); g.fill(); g.beginPath(); g.moveTo(0, 24); g.lineTo(-12, 40); g.lineTo(12, 40); g.closePath(); g.fill(); g.restore(); };
    for (const [x, y, s, r] of [[80, 80, 1.3, -0.4], [140, 70, 1, -0.2], [200, 120, 1.4, 0.1], [260, 70, 0.9, -0.5], [330, 140, 1.2, 0.3], [110, 170, 0.8, -0.1], [420, 90, 1.1, -0.3]]) whale(x, y, s, r);
    const deer = (x, y) => { g.beginPath(); g.ellipse(x, y, 18, 8, 0, 0, Math.PI * 2); g.fill(); g.fillRect(x - 14, y, 3, 16); g.fillRect(x + 11, y, 3, 16); g.beginPath(); g.moveTo(x + 14, y - 4); g.lineTo(x + 22, y - 18); g.lineTo(x + 30, y - 26); g.moveTo(x + 22, y - 18); g.lineTo(x + 14, y - 28); g.stroke(); };
    for (const [x, y] of [[380, 200], [450, 190], [300, 210], [470, 140]]) deer(x, y);
    const man = (x, y) => { g.beginPath(); g.arc(x, y - 14, 5, 0, 7); g.fill(); g.beginPath(); g.moveTo(x, y - 9); g.lineTo(x, y + 8); g.moveTo(x - 9, y - 4); g.lineTo(x + 9, y - 4); g.moveTo(x, y + 8); g.lineTo(x - 6, y + 18); g.moveTo(x, y + 8); g.lineTo(x + 6, y + 18); g.stroke(); };
    man(250, 200); man(40, 210);
    g.beginPath(); g.moveTo(170, 225); g.quadraticCurveTo(210, 250, 250, 225); g.stroke(); for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(180 + i * 12, 218, 3, 0, 7); g.fill(); } // a boat with its crew
    const tex = new K.THREE.CanvasTexture(cv); tex.colorSpace = K.THREE.SRGBColorSpace;
    const P = new K.THREE.Mesh(new K.THREE.PlaneGeometry(5, 2.5), new K.THREE.MeshStandardMaterial({ map: tex, roughness: 1 })); P.receiveShadow = true;
    K.place(P, -1, -0.55, { y: 2.0 }); P.rotation.x = -0.1;
    // 천전리 각석: a tilted slab with geometric carvings
    const cv2 = document.createElement("canvas"); cv2.width = 256; cv2.height = 128; const g2 = cv2.getContext("2d"); g2.fillStyle = "#8f7f6a"; g2.fillRect(0, 0, 256, 128); g2.strokeStyle = "#eadfc8"; g2.lineWidth = 3;
    for (const [x, y] of [[40, 40], [90, 70], [150, 40], [210, 80]]) for (let r = 6; r < 22; r += 6) { g2.beginPath(); g2.arc(x, y, r, 0, 7); g2.stroke(); }
    for (let i = 0; i < 5; i++) { g2.beginPath(); g2.moveTo(20 + i * 48, 110); g2.lineTo(44 + i * 48, 96); g2.lineTo(68 + i * 48, 110); g2.lineTo(44 + i * 48, 124); g2.closePath(); g2.stroke(); }
    const t2 = new K.THREE.CanvasTexture(cv2); t2.colorSpace = K.THREE.SRGBColorSpace;
    const S = K.group(K.box(2.6, 0.3, 1.4, "#8f7f6a"), (() => { const m = new K.THREE.Mesh(new K.THREE.PlaneGeometry(2.5, 1.3), new K.THREE.MeshStandardMaterial({ map: t2, roughness: 1 })); m.rotation.x = -Math.PI / 2; m.position.y = 0.31; return m; })());
    S.rotation.x = -0.9; K.place(S, 5, -0.4, { y: 1.1 }); S.rotation.x = 0.9; S.rotation.y = -0.3;
    K.place(K.box(2.6, 0.06, 0.6, COL.wood), -1, 3.2, { y: K.at(-1, 3.2) + 0.25 }); // 전망대
    K.scatter(70, 3.5, 10, () => (K.R() < 0.5 ? K.pine(0.9) : K.leafy(0.75, K.autumn())), { avoid: (x, z) => strm(x, z) < 1.3 || (Math.abs(x + 1) < 3 && z > -2.5 && z < 0.5) });
    K.scatter(20, 0, 10, () => K.rock(0.25, "#9b8c78"), { avoid: (x, z) => strm(x, z) > 1.4 });
    return { el: 0.42, ty: 1.2 };
  },
  // ---- 랜드마크·문화재 (landmarks.json): same kit, opened from the landmark on the map or its card in a city panel ----
  // 숭례문: the stone gate platform with its 홍예 arch and the two-storey 우진각 pavilion, short stretches of 한양도성
  // wall on either side, on its grassy island with the roads of the city running round it
  sungnyemun(K) {
    const road = (x, z) => { const e = Math.hypot(x / 7.4, z / 5.6); return e > 0.86 && e < 1.08; };
    const h = (x, z) => 0.02 * noise2(x, z) + (Math.hypot(x / 6.4, z / 4.6) < 1 ? 0.18 : 0);
    K.terrain(h, { color: (x, y, z) => (road(x, z) ? (Math.abs(Math.hypot(x / 7.4, z / 5.6) - 0.97) < 0.012 ? "#e9d98a" : "#55585c") : Math.hypot(x / 7.4, z / 5.6) >= 1.08 ? (noise2(x, z) > 0.3 ? "#b9b2a4" : "#c7c0b1") : null) });
    // the gate: a granite platform with one arch, the pavilion of two storeys on it
    const G = K.gate({ w: 2.7, d: 1.45, h: 1.0, tiers: 0 }); // the platform and arch only
    const P = K.hall({ w: 2.55, d: 1.2, col: 0.62, roofH: 0.62, base: 0, tiers: 2, over: 0.42, lift: 0.2 }); P.position.y = 1.0; G.add(P);
    K.place(G, 0, 0, { y: 0.16, s: 1.75 });
    // 한양도성 stubs either side, rising a little as on the real hill-side
    K.wall([[-2.6, 0], [-4.2, -0.2], [-5.3, -0.9]], { h: 0.75, t: 0.42 });
    K.wall([[2.6, 0], [4.2, -0.2], [5.3, -0.9]], { h: 0.75, t: 0.42 });
    // the stone path through the arch, lawn, pines and the city round it
    for (let z = 1.6; z <= 4.2; z += 0.55) K.place(K.box(1.1, 0.05, 0.5, COL.granite), 0, z, { y: K.at(0, z) });
    for (let z = -4.2; z <= -1.6; z += 0.55) K.place(K.box(1.1, 0.05, 0.5, COL.granite), 0, z, { y: K.at(0, z) });
    K.scatter(26, 2.2, 6, () => K.pine(0.75), { avoid: (x, z) => Math.abs(x) < 1.1 || Math.abs(z) < 1.6 && Math.abs(x) < 6 || Math.hypot(x / 6.4, z / 4.6) > 0.94 });
    const R = K.R;
    for (let i = 0; i < 18; i++) { // the city: low blocks of offices beyond the road
      const a = (i / 18) * Math.PI * 2 + 0.1, r = 8.3 + R() * 0.6, x = Math.cos(a) * r * 1.02, z = Math.sin(a) * r * 0.86;
      if (!K.inHex(x, z, 9.6)) continue;
      const w = 0.9 + R() * 0.7, hh = (0.6 + R() * 1.6) * (z > 3 ? 0.35 : 1); // low on the camera side, so the gate shows
      K.place(K.group(K.box(w, hh, w * 0.8, R() < 0.5 ? "#9aa3a8" : "#c9c3b6"), K.box(w * 0.9, 0.06, w * 0.72, "#6b7378", 0, hh)), x, z, { rot: -a });
    }
    for (const [x, z, r] of [[-6.2, 3.6, 0.6], [6.4, 3.2, 1.4], [-6.6, -2.8, 2.4], [6.1, -3.4, 0.3]]) K.place(K.group(K.box(0.7, 0.32, 0.36, r > 1 ? "#d24a3a" : "#3f6fb0"), K.box(0.5, 0.18, 0.32, "#2a2e33", 0.02, 0.32)), x, z, { rot: r }); // cars
    return { el: 0.46, ty: 1.2, dist: 30 };
  },
  // 경복궁: 광화문 (three arches) at the front, 흥례문, the cloister round 근정전 on its two-tier stone terrace, 경회루
  // standing in its pond to the west, and 북악산 rising behind
  gyeongbok(K) {
    const pond = (x, z) => Math.abs(x + 5.2) < 1.7 && Math.abs(z + 0.6) < 1.5;
    const h = (x, z) => 0.03 * noise2(x, z) + smooth(-5, -9.5, z) * (2.6 + 0.8 * noise2(x * 0.4, z * 0.4)) + bump(x, z, 1, -9, 3.2, 1.6) - (pond(x, z) ? 0.5 : 0);
    K.terrain(h, { water: -0.3, color: (x, y, z) => (Math.abs(x) < 3.6 && z > -4.6 && z < 6.4 && y < 0.3 && !pond(x, z) ? (Math.abs(x) < 0.45 ? "#c9c0ab" : "#d9cfb6") : null) });
    // 광화문: a long granite platform with three arches and a two-storey pavilion
    const GH = K.group(K.box(3.4, 1.0, 1.3, COL.granite));
    for (const ax of [-0.9, 0, 0.9]) { const a = K.mesh(new K.THREE.CylinderGeometry(0.26, 0.26, 1.32, 10, 1, false, 0, Math.PI), COL.dark); a.rotation.x = Math.PI / 2; a.rotation.z = Math.PI / 2; a.position.set(ax, 0.52, 0); GH.add(a); GH.add(K.box(0.52, 0.52, 1.32, COL.dark, ax, 0, 0)); }
    const gp = K.hall({ w: 2.7, d: 1.0, col: 0.5, roofH: 0.5, base: 0, tiers: 2, over: 0.35 }); gp.position.y = 1.0; GH.add(gp);
    K.place(GH, 0, 6.3, { y: 0 });
    K.wall([[-1.7, 6.3], [-4.6, 6.3]], { h: 0.55, t: 0.3, merlon: false, c: "#d8b7a0" }); K.wall([[1.7, 6.3], [4.6, 6.3]], { h: 0.55, t: 0.3, merlon: false, c: "#d8b7a0" });
    // 흥례문
    K.place(K.hall({ w: 2.2, d: 0.9, col: 0.55, roofH: 0.48, base: 0.18 }), 0, 3.4, { y: 0 });
    // 근정전 courtyard: a cloister (회랑) of open halls on four sides
    K.place(K.hall({ w: 7, d: 0.55, col: 0.45, roofH: 0.32, base: 0.06, over: 0.2, open: true }), 0, 1.9, { y: 0 });
    K.place(K.hall({ w: 7, d: 0.55, col: 0.45, roofH: 0.32, base: 0.06, over: 0.2, open: true }), 0, -4.3, { y: 0 });
    for (const sx of [-1, 1]) K.place(K.hall({ w: 0.55, d: 6.2, col: 0.45, roofH: 0.32, base: 0.06, over: 0.2, open: true }), sx * 3.5, -1.2, { y: 0 });
    // 근정전: two-tier stone terrace (월대) with stairs, the great two-storey hall
    K.place(K.box(4.2, 0.22, 3.2, COL.granite), 0, -1.5, { y: 0 }); K.place(K.box(3.4, 0.22, 2.5, COL.granite), 0, -1.6, { y: 0.22 });
    K.place(K.box(0.6, 0.44, 0.7, COL.graniteDk), 0, 0.1, { y: 0 });
    K.place(K.hall({ w: 2.8, d: 1.6, col: 0.85, roofH: 0.7, base: 0.12, tiers: 2, over: 0.45 }), 0, -1.8, { y: 0.44 });
    for (let x = -1.3; x <= 1.31; x += 0.65) K.place(K.box(0.08, 0.12, 0.08, COL.graniteDk), x, 0.05, { y: 0.22 }); // 품계석
    // 사정전 and 강녕전 behind
    K.place(K.hall({ w: 2.4, d: 1.1, col: 0.55, roofH: 0.5, base: 0.15 }), 0, -5.6, { y: K.at(0, -5.6) });
    K.place(K.hall({ w: 2.8, d: 1.2, col: 0.55, roofH: 0.5, base: 0.15, hip: false }), 0, -7.1, { y: K.at(0, -7.1) });
    // 경회루: a wide pavilion on stone pillars in the pond
    const KH = K.group(); for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) KH.add(K.box(0.12, 0.7, 0.12, COL.granite, -1.05 + i * 0.42, 0, -0.6 + j * 0.4));
    const kp = K.hall({ w: 2.3, d: 1.4, col: 0.42, roofH: 0.55, base: 0, open: true, over: 0.4 }); kp.position.y = 0.7; KH.add(kp);
    K.place(KH, -5.2, -0.6, { y: -0.4 });
    K.place(K.box(0.35, 0.06, 1.0, COL.granite), -3.4, -0.6, { y: -0.05 }); // its bridge
    K.scatter(60, 6.5, 10, () => K.pine(0.85), { minY: 0.8 });
    K.scatter(22, 4, 9.5, () => K.leafy(0.7, K.autumn()), { avoid: (x, z) => Math.abs(x) < 4 && z > -8 || pond(x, z) || z > 5.5, maxY: 0.9 });
    return { el: 0.58, ty: 0.6 };
  },
};

// every 세계유산 on the map (layers.json name) → its model
export const SLUG = {
  "석굴암과 불국사": "bulguksa", "해인사 장경판전": "janggyeong", "종묘": "jongmyo", "창덕궁": "changdeok", "수원 화성": "hwaseong",
  "경주역사유적지구": "gyeongju", "고창·화순·강화 고인돌 유적": "dolmen", "제주 화산섬과 용암동굴": "jeju", "조선왕릉": "wangneung",
  "한국의 역사마을: 하회와 양동": "village", "남한산성": "namhan", "백제역사유적지구": "baekje", "산사, 한국의 산지승원": "sansa",
  "한국의 서원": "seowon", "한국의 갯벌": "mudflat", "가야고분군": "gaya", "반구천의 암각화": "petroglyph",
};
// landmarks (landmarks.json name) that have a model; each is added with its build intro (wonderbuild.js BUILD)
export const LANDMARK_SLUG = { "숭례문": "sungnyemun", "경복궁": "gyeongbok" };
export const SLUGS = Object.keys(SITES);

// lights, the model and a camera that orbits it. angle in radians around the y axis; el in radians above the horizon.
export function stageWonder(THREE, slug, { aspect = 4 / 3 } = {}) {
  const K = makeKit(THREE, [...slug].reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
  const hints = SITES[slug](K) || {};
  const scene = new THREE.Scene();
  scene.add(K.root);
  scene.add(new THREE.HemisphereLight("#fff4dc", "#5b4a36", 1.25));
  const sun = new THREE.DirectionalLight("#fff0d2", 2.6);
  sun.position.set(-9, 16, 7); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 50 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
  scene.add(sun);
  K.root.traverse((o) => { if (o.isMesh && o.castShadow === undefined) o.castShadow = true; });
  const camera = new THREE.PerspectiveCamera(30, aspect, 0.5, 200);
  const view = { dist: hints.dist || 34, el: hints.el ?? 0.5, ty: hints.ty ?? 0.4 };
  function aim(angle, el = view.el, dist = view.dist) {
    camera.position.set(Math.sin(angle) * Math.cos(el) * dist, view.ty + Math.sin(el) * dist, Math.cos(angle) * Math.cos(el) * dist);
    camera.lookAt(0, view.ty, 0);
  }
  aim(0);
  return { scene, camera, aim, view, root: K.root };
}

// the renderer settings both the bake and the live view use
export function makeRenderer(THREE, canvas, { alpha = true } = {}) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha, preserveDrawingBuffer: true });
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.outputColorSpace = THREE.SRGBColorSpace;
  r.setClearColor(0x000000, 0);
  return r;
}
