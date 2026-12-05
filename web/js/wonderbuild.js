// 쌓아 올리는 공개 연출: a model from wondermodels.js turned into small blocks that tumble in and stack up from the
// ground, then the real model sweeps up through the blocks from the bottom and replaces them.
//
// Like the turntable, this is baked ahead of time (tools/bake_wonders.mjs → assets/wonders/<slug>-build.webp), so a
// phone only plays a sprite sheet. The camera swings round while the blocks stack and lands exactly on the turntable's
// first view (angle 0), so the reveal can hand over to the turntable sheet without a jump.
//
// BUILD lists the models that have the stacking intro. It grows one model at a time (each is checked by eye before
// it is added); models not in it open straight on the turntable as before.
import { stageWonder } from "./wondermodels.js";

export const BUILD = ["bulguksa", "hwaseong", "jongmyo", "changdeok", "gyeongju", "namhan", "baekje", "janggyeong", "dolmen", "jeju", "wangneung", "village", "sansa", "seowon", "mudflat", "gaya", "petroglyph", "sungnyemun", "gyeongbok"];
export const BUILD_VERSION = 1; // bump when the effect changes so the sheets are rebaked

function rng(seed) { // mulberry32, as in wondermodels.js
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (x) => Math.max(0, Math.min(1, x));
const easeOut = (t) => 1 - (1 - t) ** 3;
const easeBack = (t) => { const c = 1.4; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; }; // a small overshoot as a block lands

// average colour of a texture (canvas-made in wondermodels.js), so a textured face gets a fitting block colour
function textureColor(THREE, map) {
  try {
    const c = document.createElement("canvas"); c.width = c.height = 1;
    const g = c.getContext("2d"); g.drawImage(map.image, 0, 0, 1, 1);
    const [r, gg, b] = g.getImageData(0, 0, 1, 1).data;
    return new THREE.Color().setRGB(r / 255, gg / 255, b / 255, THREE.SRGBColorSpace);
  } catch { return null; }
}

// sample every triangle's surface onto a grid of cubes of side v; each cube takes the average colour of what fell in it
function voxelize(THREE, root, v) {
  root.updateMatrixWorld(true);
  const cells = new Map(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3();
  const ca = new THREE.Color(), cb = new THREE.Color(), cc = new THREE.Color(), col = new THREE.Color();
  const R = rng(97), step = v * 0.45;
  const add = (pt, color) => {
    const i = Math.round(pt.x / v), j = Math.round(pt.y / v), k = Math.round(pt.z / v), key = `${i},${j},${k}`;
    let e = cells.get(key);
    if (!e) cells.set(key, (e = { i, j, k, r: 0, g: 0, b: 0, n: 0 }));
    e.r += color.r; e.g += color.g; e.b += color.b; e.n++;
  };
  root.traverse((o) => {
    // see-through parts (water blocks, clouds) are left to the real model: as cubes they would bury the ground in blue
    if (!o.isMesh || !o.visible || o.material.transparent) return;
    const geo = o.geometry, pos = geo.attributes.position, idx = geo.index, vc = o.material.vertexColors && geo.attributes.color;
    const base = (o.material.map && textureColor(THREE, o.material.map)) || o.material.color;
    const n = idx ? idx.count : pos.count;
    for (let t = 0; t < n; t += 3) {
      const ia = idx ? idx.getX(t) : t, ib = idx ? idx.getX(t + 1) : t + 1, ic = idx ? idx.getX(t + 2) : t + 2;
      a.fromBufferAttribute(pos, ia).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(pos, ib).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(pos, ic).applyMatrix4(o.matrixWorld);
      if (vc) { ca.fromBufferAttribute(vc, ia); cb.fromBufferAttribute(vc, ib); cc.fromBufferAttribute(vc, ic); }
      const area = p.subVectors(b, a).cross(c.clone().sub(a)).length() / 2;
      const samples = 3 + Math.ceil(area / (step * step));
      for (let s = 0; s < samples; s++) {
        let u = R(), w = R(); if (u + w > 1) { u = 1 - u; w = 1 - w; }
        p.copy(a).multiplyScalar(1 - u - w).addScaledVector(b, u).addScaledVector(c, w);
        if (vc) col.setRGB(ca.r * (1 - u - w) + cb.r * u + cc.r * w, ca.g * (1 - u - w) + cb.g * u + cc.g * w, ca.b * (1 - u - w) + cb.b * u + cc.b * w);
        else col.copy(base);
        add(p, col);
      }
    }
  });
  // drop cubes buried under others on all six sides: they can never be seen and only cost draw time
  const has = (i, j, k) => cells.has(`${i},${j},${k}`);
  return [...cells.values()].filter((e) => !(has(e.i + 1, e.j, e.k) && has(e.i - 1, e.j, e.k) && has(e.i, e.j + 1, e.k) && has(e.i, e.j - 1, e.k) && has(e.i, e.j, e.k + 1) && has(e.i, e.j, e.k - 1)));
}

// The build scene. set(p) poses it for p in [0, 1]:
//   p < SPLIT  blocks tumble down and stack, lowest first
//   p ≥ SPLIT  the real model rises through the blocks (a clipping plane sweeping up), the blocks it passes vanish
// The camera swings in from behind and higher up and ends on aim(0), the turntable's first frame.
export const SPLIT = 0.72;
export function stageBuild(THREE, slug, { aspect = 4 / 3, voxel = 0.34 } = {}) {
  const st = stageWonder(THREE, slug, { aspect });
  const { scene, root, aim, view } = st;
  const cells = voxelize(THREE, root, voxel);
  const R = rng(1234);
  let yMin = Infinity, yMax = -Infinity;
  for (const e of cells) { yMin = Math.min(yMin, e.j * voxel); yMax = Math.max(yMax, e.j * voxel); }
  const span = Math.max(0.01, yMax - yMin);
  const DUR = 0.2, LAST = 1 - DUR;
  const blocks = cells.map((e) => {
    const y = e.j * voxel, h = (y - yMin) / span, r = Math.hypot(e.i, e.k) * voxel / 10;
    // lower first; within a level, the centre a little before the rim, and some jitter so it reads as a pile, not a scan
    const start = clamp(h * 0.86 + r * 0.06 + R() * 0.08) * LAST;
    const ax = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize();
    return { x: e.i * voxel, y, z: e.k * voxel, start, ax, spin: (1.5 + R() * 2) * Math.PI, drop: 2.5 + R() * 3.5, dx: (R() - 0.5) * 1.4, dz: (R() - 0.5) * 1.4,
      color: new THREE.Color(e.r / e.n, e.g / e.n, e.b / e.n) };
  });
  const geo = new THREE.BoxGeometry(voxel * 0.94, voxel * 0.94, voxel * 0.94);
  const mat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.8, metalness: 0 });
  const inst = new THREE.InstancedMesh(geo, mat, blocks.length);
  inst.castShadow = true; inst.receiveShadow = true; inst.frustumCulled = false;
  blocks.forEach((b, i) => inst.setColorAt(i, b.color));
  scene.add(inst);

  // the real model is clipped to below `plane.constant`
  const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), -1e3);
  const mats = new Set();
  root.traverse((o) => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m)); });
  for (const m of mats) { m.clippingPlanes = [plane]; m.clipShadows = true; m.needsUpdate = true; }

  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3();
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  function set(p) {
    const build = 0.06 + 0.94 * clamp(p / SPLIT), sweep = clamp((p - SPLIT) / (1 - SPLIT));
    const cut = yMin - voxel + sweep * (span + voxel * 3); // height the real model has risen to
    plane.constant = sweep > 0 ? cut : -1e3; // n·x + c ≥ 0 is kept: −y + cut ≥ 0 → y ≤ cut
    root.visible = sweep > 0;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i], t = clamp((build - b.start) / DUR);
      if (t <= 0 || (sweep > 0 && b.y < cut - voxel * 0.5)) { inst.setMatrixAt(i, ZERO); continue; }
      const f = 1 - easeOut(t), land = easeBack(t);
      P.set(b.x + b.dx * f, b.y + b.drop * f, b.z + b.dz * f);
      Q.setFromAxisAngle(b.ax, b.spin * f);
      const s = sweep > 0 ? clamp((b.y - cut) / voxel + 1.2) : Math.min(1.08, 0.35 + 0.65 * land);
      S.setScalar(s);
      inst.setMatrixAt(i, M.compose(P, Q, S));
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.visible = p < 1;
    if (p >= 1) { plane.constant = 1e3; root.visible = true; }
    // camera: from behind and above, settling on the turntable's first view
    const c = easeOut(clamp(p / 0.95));
    aim(-2.3 * (1 - c), view.el + 0.32 * (1 - c), view.dist * (1 + 0.18 * (1 - c)));
  }
  set(0);
  return { ...st, set, count: blocks.length };
}
