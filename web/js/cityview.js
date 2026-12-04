// 도시 뷰: one 시군구 framed on its own. The camera flies to the city's tiles (a jump when motion is reduced), the rest
// of the map sinks under a dark veil with the city cut out of it, and a gold-green glow runs round the city's border.
// The city panel gets a "도시 뷰" button and, while the mode is on, a "도시 뷰 · 시군구" eyebrow. Leaving the mode puts
// the camera back where it was. app.js keeps the city selection; this module keeps the mode, the camera and the paint.
import { lucide } from "./icons.js";

const VEIL = "rgba(7,11,16,.64)";
const GLOW = "rgba(214,236,112,", LINE = "#f6f1a6", TINT = "rgba(255,222,120,.07)";

export function makeCityView({ cam, G, canvas, panel, metrics, reducedMotion, draw, onChange }) {
  let city = null, prev = null, anim = 0;
  const edges = new WeakMap(); // city → its outline segments, worked out once
  const outlineOf = (c) => { let e = edges.get(c); if (!e) edges.set(c, (e = new Float32Array(G.outline(c.cells)))); return e; };

  // the camera that puts the city in the part of the map the panel leaves free, filling about two thirds of it
  function frameOf(c) {
    const { vw, vh, panelW, left = 0 } = metrics();
    // the extent of the city's tiles less the outer 2% each way, so a far island (제주시's 추자도) does not shrink the city
    const xs = c.cells.map((i) => G.cx[i]).sort((a, b) => a - b), ys = c.cells.map((i) => G.cy[i]).sort((a, b) => a - b);
    const q = (a, f) => a[Math.min(a.length - 1, Math.max(0, Math.round((a.length - 1) * f)))];
    const x0 = q(xs, 0.02), x1 = q(xs, 0.98), y0 = q(ys, 0.02), y1 = q(ys, 0.98);
    const w = Math.max(120, vw - panelW - left), h = vw > 760 ? vh : vh * 0.46; // (the free part: between the lens dock and the panel, above a phone's sheet)
    const s = Math.min(60, Math.max(2, Math.min((w * 0.72) / (x1 - x0 + 2), (h * 0.72) / (y1 - y0 + 2))));
    return { s, x: (x0 + x1) / 2 - (left + w / 2) / s, y: (y0 + y1) / 2 - h / 2 / s };
  }
  const stop = () => { if (anim) cancelAnimationFrame(anim); anim = 0; };
  // eased flight: the world point at the view's centre moves in a straight line while the scale changes geometrically
  function flyCam(to) {
    stop();
    if (reducedMotion()) { Object.assign(cam, to); draw(); return; }
    const { vw, vh } = metrics(), from = { ...cam };
    const mid = (c) => [c.x + vw / 2 / c.s, c.y + vh / 2 / c.s], a = mid(from), b = mid(to);
    const t0 = performance.now(), T = 650;
    const step = (now) => {
      const t = Math.min(1, (now - t0) / T), e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      const s = from.s * (to.s / from.s) ** e;
      cam.s = s; cam.x = a[0] + (b[0] - a[0]) * e - vw / 2 / s; cam.y = a[1] + (b[1] - a[1]) * e - vh / 2 / s;
      draw();
      anim = t < 1 ? requestAnimationFrame(step) : 0;
    };
    anim = requestAnimationFrame(step);
  }
  // a hand on the map takes over from a flight
  canvas.addEventListener("pointerdown", stop);
  canvas.addEventListener("wheel", stop, { passive: true });

  function mark() {
    panel.classList.toggle("city-view", !!city);
    const b = panel.querySelector("[data-cityview]");
    if (b) { b.setAttribute("aria-pressed", String(!!city)); b.title = city ? "도시 뷰에서 나가기 (Esc)" : "이 시군구만 크게 보기"; }
  }
  // enter(c, { move }): move = "fly" to the city, "jump" there (a restored link), or "keep" the camera (a link with its own)
  function enter(c, { move = "fly" } = {}) {
    if (!c) return;
    if (!city) prev = { ...cam };
    city = c;
    if (move === "fly") flyCam(frameOf(c)); else { stop(); if (move === "jump") Object.assign(cam, frameOf(c)); draw(); }
    mark(); onChange?.();
  }
  // exit({ restore, quiet }): restore = fly back to the camera from before the mode (false when something else sets the
  // camera); quiet = the caller records the change itself (closing the panel)
  function exit({ restore = true, quiet = false } = {}) {
    if (!city) return false;
    city = null;
    if (restore && prev) flyCam(prev); else { stop(); draw(); }
    prev = null;
    mark(); if (!quiet) onChange?.();
    return true;
  }

  // the panel's button and eyebrow; called each time the city panel is (re)built
  function decorate(c) {
    const acts = panel.querySelector(".cp-actions"), ban = panel.querySelector(".cp-banner");
    if (acts && !acts.querySelector("[data-cityview]")) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "ghost cv-btn"; b.dataset.cityview = "";
      b.innerHTML = `${lucide("building")}도시 뷰`;
      b.onclick = () => (city === c ? exit() : enter(c));
      acts.prepend(b);
    }
    if (ban && !ban.querySelector(".cv-eyebrow")) {
      ban.insertAdjacentHTML("afterbegin", `<div class="cv-eyebrow"><span>도시 뷰 · 시군구</span><button type="button" class="cv-exit">${lucide("x", "currentColor", 12)}나가기</button></div>`);
      ban.querySelector(".cv-exit").onclick = () => exit();
    }
    mark();
  }

  // over the map, under the banners: the veil with the city cut out, a faint gold wash on the city, then the glow
  function paint(ctx) {
    if (!city) return false;
    const { vw, vh, dpr } = metrics(), s = cam.s, k = G.corners;
    ctx.save();
    ctx.setTransform(dpr * s, 0, 0, dpr * s, -cam.x * s * dpr, -cam.y * s * dpr);
    const x0 = cam.x, y0 = cam.y, x1 = cam.x + vw / s, y1 = cam.y + vh / s;
    const hexes = new Path2D();
    for (const i of city.cells) {
      const x = G.cx[i], y = G.cy[i];
      if (x < x0 - 1 || x > x1 + 1 || y < y0 - 1 || y > y1 + 1) continue;
      hexes.moveTo(x + k[0][0], y + k[0][1]); for (let j = 1; j < 6; j++) hexes.lineTo(x + k[j][0], y + k[j][1]); hexes.closePath();
    }
    const veil = new Path2D(); veil.rect(x0 - 1, y0 - 1, x1 - x0 + 2, y1 - y0 + 2); veil.addPath(hexes);
    ctx.fillStyle = VEIL; ctx.fill(veil, "evenodd"); // (the hexes do not overlap, so even-odd cuts each one out)
    ctx.fillStyle = TINT; ctx.fill(hexes);
    const e = outlineOf(city), line = new Path2D();
    for (let j = 0; j < e.length; j += 4) { line.moveTo(e[j], e[j + 1]); line.lineTo(e[j + 2], e[j + 3]); }
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    const z = Math.min(1.4, Math.max(0.7, s / 20)); // the glow grows a little with the zoom
    for (const [w, a] of [[16, 0.1], [10, 0.18], [6, 0.32]]) { ctx.strokeStyle = GLOW + a + ")"; ctx.lineWidth = (w * z) / s; ctx.stroke(line); }
    ctx.shadowColor = "rgba(236,246,140,.9)"; ctx.shadowBlur = 8 * dpr;
    ctx.strokeStyle = "rgba(20,17,12,.55)"; ctx.lineWidth = 4.2 / s; ctx.stroke(line);
    ctx.strokeStyle = LINE; ctx.lineWidth = 2.2 / s; ctx.stroke(line);
    ctx.restore();
    return true;
  }

  return {
    get on() { return !!city; }, get city() { return city; },
    enter, exit, decorate, paint, frameOf,
    // a city opened while the mode is on takes the mode with it; a link's state (applyState) sets the mode outright
    follow(c) { if (city && c && c !== city) enter(c); },
    sync(c, { move = "jump" } = {}) { if (c) { if (c !== city) enter(c, { move }); } else if (city) exit({ restore: false }); },
  };
}
