// 실사 3D: a full-screen view of one place in real 3D buildings. The buildings stream from 브이월드 (국토교통부 공간정보
// 오픈플랫폼) as OGC 3D Tiles — cdn.vworld.kr/TDServer/services/map4/LoDALL.json, b3dm tiles whose glTF is Draco
// meshes with KTX2 (Basis) photo textures, unlit — through 3d-tiles-renderer (web/vendor/tiles-*.module.min.js,
// tools/vendor_tiles.sh). The tiles need no key and answer any origin (Access-Control-Allow-Origin: *), but they hold
// buildings only: no ground and no sea. So the place's ground — land, beach, green, inland water, roads, piers — comes
// from data/real3d/<spot>.json (scripts/real3d.py, OpenStreetMap) and is drawn flat under them.
//
// Nothing here loads until the button is pressed (three.js 0.7 MB, the tiles bundle 0.2 MB, Draco and Basis decoders
// 0.9 MB, then the tiles themselves), and a phone gets a lower resolution and a looser detail target.
//
// Coordinates: three's +X is east, +Y up, -Z north, metres from the spot's origin (the ground file's x east, y north
// → (x, 0, -y)). ReorientationPlugin puts the tileset's origin point at (0, 0, 0) with the same axes.
import { lucide } from "./icons.js";

const V = (p) => new URL(`../vendor/${p}`, import.meta.url).href;
const TILESET = "https://cdn.vworld.kr/TDServer/services/map4/LoDALL.json";
// 브이월드's heights here read as metres above the sea (buildings by the beach stand at 2–4 m, as the DEM has it), so
// the tiles need no shift; a spot whose buildings float or sink can set its own offset here
const BASE_HEIGHT = { haeundae: 0 };
const COL = {
  sky: 0xc9dde8, block: 0xe6dfd2, fog: 0xc9dde8, sea: 0x2c6e98, seaDeep: 0x24597c, land: 0xd9d0bb, side: 0x9c8f74, green: 0x8fb27a,
  beach: 0xf0dfae, water: 0x4d8fb8, pitch: 0x7fae6a, road: [0xf6f2ea, 0xfbf8f2, 0xfff6d8, 0xffe7a3], rail: 0x7d7a74, pier: 0xc8c2b4,
};
const ROAD_W = [3, 6, 10, 15, 4]; // m, by class (0 footway/service … 3 trunk, 4 rail)

let dlg = null, cur = null, libs = null;
const phone = () => matchMedia("(max-width: 760px), (pointer: coarse)").matches;
const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function loadLibs() {
  return (libs ||= Promise.all([import(V("three-0.170.0.module.min.js")), import(V("tiles-0.5.4.module.min.js"))])
    .then(([THREE, T]) => ({ THREE, ...T })));
}

function build() {
  dlg = document.createElement("dialog");
  dlg.id = "real3d-dialog"; dlg.className = "real3d"; dlg.setAttribute("aria-labelledby", "r3-name");
  dlg.innerHTML = `
    <div class="r3-stage" role="img" aria-label="실사 3D 건물 화면">
      <div class="r3-labels" aria-hidden="true"></div>
    </div>
    <header class="r3-head">
      <div>
        <p class="r3-eyebrow">실사 3D · 브이월드 3D 건물</p>
        <h2 id="r3-name" class="r3-name" tabindex="-1"></h2>
      </div>
      <form method="dialog"><button class="r3-close" aria-label="닫기">${lucide("x", "currentColor")}<span>닫기</span></button></form>
    </header>
    <p class="r3-status" role="status"></p>
    <div class="r3-foot">
      <p class="r3-hint" aria-hidden="true"></p>
      <nav class="r3-views" aria-label="바라볼 곳"></nav>
      <footer class="r3-credit"></footer>
    </div>`;
  document.body.append(dlg);
  dlg.addEventListener("close", stop);
  dlg.querySelector(".r3-hint").textContent = phone() ? "한 손가락으로 옮기고, 두 손가락으로 돌리고 확대" : "끌어서 옮기기 · 오른쪽 버튼(또는 Ctrl)으로 돌리기 · 휠로 확대";
  return dlg;
}

export async function openReal3d(spot) {
  if (!dlg) build();
  stop();
  const status = dlg.querySelector(".r3-status");
  dlg.querySelector(".r3-name").textContent = "";
  dlg.querySelector(".r3-views").innerHTML = "";
  dlg.querySelector(".r3-credit").textContent = "";
  status.textContent = "실사 3D를 준비하는 중…";
  if (!dlg.open) dlg.showModal();
  const me = (cur = { spot, alive: true });
  let G, L;
  try {
    [G, L] = await Promise.all([fetch(new URL(`../data/real3d/${spot}.json`, import.meta.url)).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }), loadLibs()]);
  } catch (e) {
    console.error(e);
    if (me === cur) status.textContent = "실사 3D를 불러오지 못했어요. 잠시 뒤에 다시 열어 주세요.";
    return;
  }
  if (me !== cur || !dlg.open) return;
  dlg.querySelector(".r3-name").textContent = `${G.name} 실사 3D`;
  dlg.querySelector(".r3-credit").innerHTML = `<span>${G.attribution.buildings}</span><span>${G.attribution.ground.replace("OpenStreetMap", '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>')}</span>`;
  try { start(me, G, L); } catch (e) { console.error(e); status.textContent = "이 기기에서는 3D 화면을 열 수 없어요 (WebGL)."; }
}

function stop() {
  if (!cur) return;
  cur.alive = false;
  cur.dispose?.();
  cur = null;
}

function start(me, G, L) {
  const { THREE } = L;
  const stage = dlg.querySelector(".r3-stage"), status = dlg.querySelector(".r3-status"), labelsEl = dlg.querySelector(".r3-labels");
  const small = phone();
  const renderer = new THREE.WebGLRenderer({ antialias: !small, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.localClippingEnabled = true;
  renderer.domElement.className = "r3-canvas";
  stage.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COL.sky);
  scene.fog = new THREE.Fog(COL.fog, 3500, 9000);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9a8f78, 2.2));
  const sun = new THREE.DirectionalLight(0xfff3dc, 1.2); sun.position.set(-1, 2, 1.2); scene.add(sun);
  const camera = new THREE.PerspectiveCamera(42, 1, 8, 9500);

  // ── ground: the place's own heights (the data's dem grid) under a painted map of it ──
  const ground = new THREE.Group(); scene.add(ground);
  const [x0, y0, x1, y1] = G.extent, D = G.dem;
  const gx1 = D.x0 + (D.w - 1) * D.step, gy0 = D.y1 - (D.h - 1) * D.step; // the grid's own corners
  const zAt = (c, r) => D.z[Math.max(0, Math.min(D.h - 1, r)) * D.w + Math.max(0, Math.min(D.w - 1, c))] * D.unit;
  const heightAt = (x, y) => { // bilinear, metres
    const fc = (x - D.x0) / D.step, fr = (D.y1 - y) / D.step, c = Math.floor(fc), r = Math.floor(fr), u = fc - c, v = fr - r;
    return (zAt(c, r) * (1 - u) + zAt(c + 1, r) * u) * (1 - v) + (zAt(c, r + 1) * (1 - u) + zAt(c + 1, r + 1) * u) * v;
  };
  // the painted map: land, green, beach, water, roads, piers on one canvas over the grid's extent
  const TW = small ? 2048 : 4096, TH = Math.round((TW * (D.y1 - gy0)) / (gx1 - D.x0)), kx = TW / (gx1 - D.x0), ky = TH / (D.y1 - gy0);
  const cv = document.createElement("canvas"); cv.width = TW; cv.height = TH;
  const g2 = cv.getContext("2d"), hex = (n) => "#" + n.toString(16).padStart(6, "0");
  const P = ([x, y]) => [(x - D.x0) * kx, (D.y1 - y) * ky];
  const fillPolys = (polys, color) => {
    if (!polys?.length) return;
    g2.fillStyle = hex(color); g2.beginPath();
    for (const rings of polys) for (const ring of rings) ring.forEach((p, i) => { const [a, b] = P(p); i ? g2.lineTo(a, b) : g2.moveTo(a, b); });
    g2.fill("evenodd");
  };
  const strokeLines = (lines, color, wm) => {
    if (!lines.length) return;
    g2.strokeStyle = hex(color); g2.lineWidth = Math.max(1, wm * kx); g2.lineCap = g2.lineJoin = "round"; g2.beginPath();
    for (const p of lines) p.forEach((q, i) => { const [a, b] = P(q); i ? g2.lineTo(a, b) : g2.moveTo(a, b); });
    g2.stroke();
  };
  g2.fillStyle = hex(COL.sea); g2.fillRect(0, 0, TW, TH);
  fillPolys(G.land, COL.land); fillPolys(G.green, COL.green); fillPolys(G.pitch, COL.pitch); fillPolys(G.beach, COL.beach); fillPolys(G.water, COL.water);
  strokeLines(G.piers || [], COL.pier, 6);
  for (let c = 0; c <= 4; c++) strokeLines(G.roads.filter((r) => r.c === c).map((r) => r.p), c === 4 ? COL.rail : COL.road[c], ROAD_W[c]);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const terrG = new THREE.PlaneGeometry(gx1 - D.x0, D.y1 - gy0, D.w - 1, D.h - 1);
  terrG.rotateX(-Math.PI / 2); terrG.translate((D.x0 + gx1) / 2, 0, -(D.y1 + gy0) / 2);
  const tp = terrG.attributes.position;
  for (let r = 0; r < D.h; r++) for (let c = 0; c < D.w; c++) tp.setY(r * D.w + c, zAt(c, r));
  terrG.computeVertexNormals();
  ground.add(new THREE.Mesh(terrG, new THREE.MeshLambertMaterial({ map: tex })));
  // the cut edges of the model: walls from the ground down under the sea, so it reads as a block on the table
  const wall = [], BOT = -14;
  const edge = (pts) => { for (let i = 0; i < pts.length - 1; i++) { const [ax, ay, az] = pts[i], [bx, by, bz] = pts[i + 1]; wall.push(ax, ay, az, bx, by, bz, ax, BOT, az, bx, by, bz, bx, BOT, bz, ax, BOT, az); } };
  const vx = (c, r) => [D.x0 + c * D.step, Math.max(zAt(c, r), -1), -(D.y1 - r * D.step)];
  edge([...Array(D.w)].map((_, c) => vx(c, 0)));
  edge([...Array(D.w)].map((_, c) => vx(D.w - 1 - c, D.h - 1)));
  edge([...Array(D.h)].map((_, r) => vx(0, D.h - 1 - r)));
  edge([...Array(D.h)].map((_, r) => vx(D.w - 1, r)));
  const wallG = new THREE.BufferGeometry(); wallG.setAttribute("position", new THREE.Float32BufferAttribute(wall, 3)); wallG.computeVertexNormals();
  ground.add(new THREE.Mesh(wallG, new THREE.MeshLambertMaterial({ color: COL.side, side: THREE.DoubleSide })));
  // the sea: a wide plane just above the grid's drowned points, so the coast is where the land rises out of it
  const pad = 6000;
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 + pad * 2, y1 - y0 + pad * 2), new THREE.MeshLambertMaterial({ color: COL.sea }));
  sea.rotation.x = -Math.PI / 2; sea.position.set((x0 + x1) / 2, 0.2, -(y0 + y1) / 2); ground.add(sea);
  // the buildings are cut at the ground's edges, so the place stands as one model on the sea
  const clip = [new THREE.Plane(new THREE.Vector3(1, 0, 0), -D.x0), new THREE.Plane(new THREE.Vector3(-1, 0, 0), gx1),
    new THREE.Plane(new THREE.Vector3(0, 0, 1), D.y1), new THREE.Plane(new THREE.Vector3(0, 0, -1), -gy0)];

  // ── buildings: 브이월드 3D Tiles ──
  const tiles = new L.TilesRenderer(TILESET);
  tiles.errorTarget = small ? 24 : 10;
  tiles.maxDepth = 30;
  if (tiles.lruCache) { tiles.lruCache.minSize = small ? 300 : 600; tiles.lruCache.maxSize = small ? 500 : 1000; tiles.lruCache.maxBytesSize = (small ? 160 : 400) * 2 ** 20; }
  const dec = globalThis.__real3dDecoders || V(""); // (a test may point the decoders elsewhere)
  const draco = new L.DRACOLoader().setDecoderPath(dec + "draco/");
  const ktx2 = new L.KTX2Loader().setTranscoderPath(dec + "basis/").detectSupport(renderer);
  tiles.registerPlugin(new L.GLTFExtensionsPlugin({ dracoLoader: draco, ktxLoader: ktx2, autoDispose: false }));
  tiles.registerPlugin(new L.ReorientationPlugin({ lat: (G.origin.lat * Math.PI) / 180, lon: (G.origin.lon * Math.PI) / 180, height: BASE_HEIGHT[G.spot] ?? 0, azimuth: Math.PI, recenter: true }));
  tiles.setCamera(camera);
  scene.add(tiles.group);
  let loaded = 0, failed = 0;
  // LoD4 (photo-textured models) are unlit, as 브이월드 made them. LoD1 (TG9EMURJRkY = "LoD1DIFF": the plain blocks
  // for buildings without a model, 엘시티 among them) come white and unlit, so they would read as flat cut-outs:
  // they get one shared lit material instead, a pale stone that shows its faces in the sun
  const block = new THREE.MeshLambertMaterial({ color: COL.block, clippingPlanes: clip, side: THREE.DoubleSide });
  tiles.addEventListener("load-model", ({ scene: s, url }) => {
    loaded++;
    const lod1 = /TG9EMURJRkY/.test(url || "");
    s.traverse((o) => {
      if (!o.isMesh) return;
      if (lod1) { o.material.map?.dispose(); o.material.dispose?.(); o.material = block; if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals(); return; }
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) { m.fog = true; m.clippingPlanes = clip; m.side = THREE.DoubleSide; }
    });
  });
  tiles.addEventListener("load-error", (e) => { failed++; if (failed < 4) console.warn("vworld tile", e.url || "", e.error?.message || e.error); });

  // the canvas follows the dialog's size
  let w = 0, h = 0, raf = 0;
  const size = () => {
    const r = stage.getBoundingClientRect();
    if (r.width === w && r.height === h) return;
    w = r.width; h = r.height;
    renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
    tiles.setResolutionFromRenderer(camera, renderer);
  };
  // ── camera and controls ──
  const controls = new L.MapControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.12; controls.screenSpacePanning = false;
  controls.minDistance = 120; controls.maxDistance = 6000; controls.maxPolarAngle = (80 * Math.PI) / 180;
  controls.zoomToCursor = true;
  const setView = (v, fly) => {
    // a narrow (phone) screen sees less across, so it stands further back
    const az = (v.azimuth * Math.PI) / 180, tilt = (v.tilt * Math.PI) / 180, d = v.distance * Math.max(1, 1.5 / (camera.aspect + 0.5));
    const t = new THREE.Vector3(v.target[0], Math.max(0, heightAt(v.target[0], v.target[2])), -v.target[2] || 0);
    // azimuth: compass bearing the camera looks along (0 = north); tilt: from straight down
    const p = new THREE.Vector3(t.x - Math.sin(az) * Math.sin(tilt) * d, Math.cos(tilt) * d, t.z + Math.cos(az) * Math.sin(tilt) * d);
    if (!fly || reduce()) { camera.position.copy(p); controls.target.copy(t); controls.update(); return; }
    const p0 = camera.position.clone(), t0 = controls.target.clone(), s = performance.now();
    me.fly = (now) => {
      const k = Math.min(1, (now - s) / 1400), e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
      camera.position.lerpVectors(p0, p, e); controls.target.lerpVectors(t0, t, e);
      if (k >= 1) me.fly = null;
    };
  };
  size(); setView(G.view);
  controls.addEventListener("start", () => { me.fly = null; dlg.querySelector(".r3-hint").classList.add("gone"); });
  // keep the target over the place
  const clampTarget = () => {
    const t = controls.target, m = 400;
    t.x = Math.min(x1 + m, Math.max(x0 - m, t.x)); t.z = Math.min(-y0 + m, Math.max(-y1 - m, t.z));
  };

  // ── preset views from the labels ──
  const views = [{ name: G.name, view: G.view }, ...(G.labels || []).filter((l) => l.view).map((l) => ({ name: l.name, view: l.view }))];
  const nav = dlg.querySelector(".r3-views");
  nav.innerHTML = views.map((v, i) => `<button type="button" data-v="${i}"${i ? "" : ' aria-pressed="true"'}>${v.name}</button>`).join("");
  nav.onclick = (e) => {
    const b = e.target.closest("[data-v]"); if (!b) return;
    nav.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    setView(views[+b.dataset.v].view, true);
  };

  // ── place names over the scene ──
  labelsEl.innerHTML = (G.labels || []).map((l) => `<span class="r3-label k-${l.kind}">${l.name}</span>`).join("");
  const labelEls = [...labelsEl.children], lv = new THREE.Vector3();
  const LABEL_Y = { tower: 420, bridge: 70 };
  (G.labels || []).forEach((l) => { l.h = Math.max(0, heightAt(l.x, l.y)) + (LABEL_Y[l.kind] ?? 30); });

  // ── loop ──
  const frame = (now) => {
    if (!me.alive) return;
    raf = requestAnimationFrame(frame);
    if (document.hidden) return;
    size();
    me.fly?.(now);
    controls.update(); clampTarget();
    camera.updateMatrixWorld();
    tiles.update();
    renderer.render(scene, camera);
    (G.labels || []).forEach((l, i) => {
      const el = labelEls[i], far = camera.position.distanceTo(lv.set(l.x, 0, -l.y)) > 5200;
      lv.set(l.x, l.h, -l.y).project(camera);
      el.style.opacity = !far && lv.z < 1 && Math.abs(lv.x) < 1.05 && Math.abs(lv.y) < 1.05 ? "1" : "0";
      el.style.transform = `translate(${((lv.x + 1) / 2) * w}px, ${((1 - lv.y) / 2) * h}px) translate(-50%, -100%)`;
    });
    const busy = tiles.loadProgress < 1;
    status.textContent = failed && !loaded ? "브이월드 건물을 불러오지 못했어요 (바닥만 보여요)." : busy ? `건물 불러오는 중… ${Math.round(tiles.loadProgress * 100)}%` : "";
    status.classList.toggle("busy", busy);
  };
  raf = requestAnimationFrame(frame);
  me.dispose = () => {
    cancelAnimationFrame(raf);
    controls.dispose(); tiles.dispose(); draco.dispose(); ktx2.dispose(); block.dispose();
    ground.traverse((o) => { o.geometry?.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m?.map?.dispose(); m?.dispose?.(); }); });
    renderer.dispose(); renderer.forceContextLoss?.(); renderer.domElement.remove();
    labelsEl.innerHTML = "";
  };
  // for tests and the curious: window.__real3d
  window.__real3d = { get loaded() { return loaded; }, get failed() { return failed; }, get progress() { return tiles.loadProgress; }, camera, controls, tiles, scene, setView, heightAt };
  dlg.querySelector(".r3-name").focus({ preventScroll: true });
}
