// 세계유산 공개 화면: clicking a 세계유산 on the map (or its name in a city panel) opens a full-screen reveal with the
// site's 3D diorama turning slowly on a gold-lit stage, its name, year and a line about it.
//
// The model is rendered ahead of time (tools/bake_wonders.mjs → assets/wonders/<slug>.webp, a sprite sheet of
// FRAMES views around it), so opening it costs one picture and no 3D work on the phone. Dragging steps through the
// frames. "직접 돌려보기" loads three.js and wondermodels.js and draws the same model live (any angle, zoom); a site
// whose sheet is missing goes straight to that.
import { lucide } from "./icons.js";

const THREE_URL = new URL("../vendor/three-0.170.0.module.min.js", import.meta.url).href;
let manifestP = null, dlg = null, cur = null, sites = [];
const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const loadManifest = () => (manifestP ||= fetch(new URL("../data/wonders3d.json", import.meta.url)).then((r) => (r.ok ? r.json() : null)).catch(() => null));

// the map's wonders (layers.json); names in city panels are looked up here
export function initWonders(list) {
  sites = list || [];
  if (initWonders.done) return; initWonders.done = true;
  document.addEventListener("click", (e) => {
    const el = e.target.closest?.("[data-wonder]");
    if (!el) return;
    const w = sites.find((s) => s.name === el.dataset.wonder);
    if (w) { e.preventDefault(); openWonder(w); }
  });
}

function build() {
  dlg = document.createElement("dialog");
  dlg.id = "wonder-dialog"; dlg.className = "wonder-reveal"; dlg.setAttribute("aria-labelledby", "wr-name");
  dlg.innerHTML = `
    <div class="wr-stage">
      <div class="wr-rays" aria-hidden="true"></div>
      <div class="wr-turn" role="img" tabindex="0"></div>
      <p class="wr-hint" aria-hidden="true">끌어서 돌려 보기</p>
      <p class="wr-status" role="status"></p>
    </div>
    <div class="wr-card">
      <p class="wr-eyebrow"></p>
      <h2 id="wr-name" class="wr-name" tabindex="-1"></h2>
      <p class="wr-blurb"></p>
      <p class="wr-where muted"></p>
      <div class="wr-actions">
        <button type="button" class="wr-live">${lucide("rotate-3d", "currentColor")}<span>직접 돌려보기</span></button>
        <form method="dialog"><button class="wr-close">${lucide("x", "currentColor")}<span>닫기</span></button></form>
      </div>
      <p class="wr-note muted">모형은 실제 배치와 비례를 단순하게 줄여 만든 것입니다.</p>
    </div>`;
  document.body.append(dlg);
  dlg.addEventListener("close", stop);
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); }); // the backdrop
  dlg.querySelector(".wr-live").onclick = () => cur && goLive(cur);
  const turn = dlg.querySelector(".wr-turn");
  turn.addEventListener("keydown", (e) => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!d || !cur?.sheet) return;
    e.preventDefault(); cur.idle = performance.now() + 4000; show(cur.frame + d);
  });
  turn.addEventListener("pointerdown", (e) => {
    if (!cur?.sheet) return;
    turn.setPointerCapture(e.pointerId);
    const x0 = e.clientX, f0 = cur.frame;
    const move = (ev) => { cur.idle = performance.now() + 2500; show(f0 - Math.round((ev.clientX - x0) / 10)); };
    const up = () => { turn.removeEventListener("pointermove", move); turn.removeEventListener("pointerup", up); turn.removeEventListener("pointercancel", up); };
    turn.addEventListener("pointermove", move); turn.addEventListener("pointerup", up); turn.addEventListener("pointercancel", up);
  });
}

function show(f) {
  const s = cur.sheet, n = s.frames;
  cur.frame = ((f % n) + n) % n;
  const c = cur.frame % s.cols, r = Math.floor(cur.frame / s.cols), rows = Math.ceil(n / s.cols);
  cur.turn.style.backgroundPosition = `${s.cols > 1 ? (c / (s.cols - 1)) * 100 : 0}% ${rows > 1 ? (r / (rows - 1)) * 100 : 0}%`;
}

function stop() {
  if (!cur) return;
  cancelAnimationFrame(cur.raf); cur.live?.dispose(); cur.alive = false;
  dlg.classList.remove("is-live", "is-ready");
  cur = null;
}

export async function openWonder(w) {
  const { SLUG } = await import("./wondermodels.js").catch(() => ({ SLUG: {} })); // small; three.js itself is not loaded here
  if (!dlg) build();
  stop();
  const slug = SLUG[w.name];
  const turn = dlg.querySelector(".wr-turn"), status = dlg.querySelector(".wr-status");
  cur = { w, slug, turn, frame: 0, idle: 0, alive: true, raf: 0 };
  dlg.querySelector(".wr-eyebrow").textContent = `유네스코 세계유산 · ${w.year}년 등재`;
  dlg.querySelector(".wr-name").textContent = w.name;
  dlg.querySelector(".wr-blurb").textContent = w.blurb || "";
  dlg.querySelector(".wr-where").textContent = w.anchor ? `지도 표시 위치: ${w.anchor}` : "";
  dlg.querySelector(".wr-live").hidden = !slug;
  turn.setAttribute("aria-label", `${w.name} 모형`);
  turn.style.backgroundImage = ""; status.textContent = slug ? "모형을 불러오는 중…" : "이 유산의 모형은 아직 없습니다.";
  dlg.classList.remove("is-ready");
  if (!dlg.open) dlg.showModal();
  dlg.querySelector(".wr-name").focus({ preventScroll: true });
  if (!slug) return;
  const me = cur, m = await loadManifest(), entry = m?.sites?.[slug];
  if (cur !== me) return;
  if (!entry) return goLive(me);
  const url = new URL("../" + entry.file, import.meta.url).href;
  const img = new Image(); img.decoding = "async"; img.src = url;
  try { await img.decode(); } catch { if (cur === me) goLive(me); return; }
  if (cur !== me) return;
  me.sheet = { frames: m.frames, cols: m.cols };
  const rows = Math.ceil(m.frames / m.cols);
  turn.style.backgroundImage = `url("${url}")`; turn.style.backgroundSize = `${m.cols * 100}% ${rows * 100}%`;
  show(0); status.textContent = ""; dlg.classList.add("is-ready");
  if (reduce()) return;
  let last = 0;
  const tick = (t) => {
    if (!me.alive || me.live) return;
    if (t > me.idle && t - last > 140) { last = t; show(me.frame + 1); }
    me.raf = requestAnimationFrame(tick);
  };
  me.raf = requestAnimationFrame(tick);
}

// live three.js view of the same model: drag to orbit, wheel / pinch to zoom
async function goLive(me) {
  if (me.live || !me.slug) return;
  const status = dlg.querySelector(".wr-status");
  status.textContent = "3D 모형을 준비하는 중…";
  let THREE, models;
  try { [THREE, models] = await Promise.all([import(THREE_URL), import("./wondermodels.js")]); } catch { if (cur === me) status.textContent = "3D 모형을 불러오지 못했습니다."; return; }
  if (cur !== me) return;
  cancelAnimationFrame(me.raf);
  const canvas = document.createElement("canvas"); canvas.className = "wr-canvas";
  me.turn.replaceChildren(canvas); me.turn.style.backgroundImage = "";
  let renderer;
  try { renderer = models.makeRenderer(THREE, canvas); } catch { status.textContent = "이 기기에서는 3D 화면을 쓸 수 없습니다."; return; }
  const { scene, camera, aim, view } = models.stageWonder(THREE, me.slug);
  let angle = ((me.frame || 0) / 36) * Math.PI * 2, el = view.el, dist = view.dist, dirty = true, spin = !reduce();
  const size = () => { const r = me.turn.getBoundingClientRect(); renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); dirty = true; };
  const ro = new ResizeObserver(size); ro.observe(me.turn); size();
  const pts = new Map(); let pinch = 0;
  canvas.addEventListener("pointerdown", (e) => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); spin = false; });
  canvas.addEventListener("pointermove", (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    if (pts.size === 2) {
      const [a, b] = [...pts.values()], d0 = Math.hypot(a[0] - b[0], a[1] - b[1]);
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      const [c, d] = [...pts.values()], d1 = Math.hypot(c[0] - d[0], c[1] - d[1]);
      if (d0 && pinch) dist = Math.min(60, Math.max(14, dist * (d0 / d1)));
      pinch = 1; dirty = true; return;
    }
    angle -= (e.clientX - p[0]) * 0.008; el = Math.min(1.35, Math.max(0.12, el + (e.clientY - p[1]) * 0.006));
    pts.set(e.pointerId, [e.clientX, e.clientY]); dirty = true;
  });
  const lift = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = 0; };
  canvas.addEventListener("pointerup", lift); canvas.addEventListener("pointercancel", lift);
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); dist = Math.min(60, Math.max(14, dist * Math.exp(e.deltaY * 0.001))); dirty = true; }, { passive: false });
  me.live = {
    dispose() {
      ro.disconnect();
      scene.traverse((o) => { o.geometry?.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m?.map?.dispose(); m?.dispose(); }); });
      renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
    },
  };
  dlg.classList.add("is-live", "is-ready"); status.textContent = "";
  const loop = () => {
    if (!me.alive) return;
    if (spin) { angle += 0.003; dirty = true; }
    if (dirty) { aim(angle, el, dist); renderer.render(scene, camera); dirty = false; }
    me.raf = requestAnimationFrame(loop);
  };
  loop();
}
