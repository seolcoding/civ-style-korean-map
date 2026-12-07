// 손맛: small physical answers from the map when a gesture runs into something. At the end of the zoom (the map's
// closest or the 도시 뷰's, or the whole country on screen) the map gives a little shake, a push in or a step back, so a
// wheel or a pinch that does nothing more still says why; on a phone a short buzz goes with it. CSS animates the map's
// canvases (style.css .bump-in / .bump-out): nothing is redrawn, and nothing runs between bumps. Dragged past the edge
// of the map, it gives like a rubber band and springs back (.rubber).
export function makeFeel({ stage, reducedMotion }) {
  let lastAt = 0, lastPush = 0, lastDir = "", timer = 0;
  // dir: "in" (the closest zoom) or "out" (the farthest); touch: the gesture was a finger (a buzz goes with it)
  function limit(dir, touch = false) {
    const now = performance.now(), again = dir === lastDir && now - lastPush < 450;
    lastPush = now; lastDir = dir;
    if (again) return false; // one bump per push against the end, not one per wheel tick: a pause lets it bump again
    lastAt = now;
    if (!reducedMotion()) {
      stage.classList.remove("bump-in", "bump-out");
      void stage.offsetWidth; // (restart the animation)
      stage.classList.add(`bump-${dir}`);
      clearTimeout(timer); timer = setTimeout(() => stage.classList.remove(`bump-${dir}`), 420);
    }
    if (touch) try { navigator.vibrate?.(dir === "in" ? 12 : [8, 50, 8]); } catch { /* not allowed here */ }
    stage.dispatchEvent(new CustomEvent("zoomlimit", { detail: { dir, touch } }));
    return true;
  }
  // 고무줄: a drag past the edge of the drawn world. The camera stays at the edge (clampCamera); the canvases follow the
  // finger a little way further, less the further it goes (at most MAX px), and spring back when it lets go.
  const MAX = 70;
  let rx = 0, ry = 0, back = 0;
  const give = (o) => Math.sign(o) * MAX * (1 - 1 / (1 + Math.abs(o) / (MAX * 1.6)));
  function rubber(ox, oy) { // ox, oy: screen px the drag asked for beyond the edge (+ = the map pulled right / down)
    if (reducedMotion()) return;
    const x = give(ox), y = give(oy);
    if (!x && !y && !rx && !ry) return;
    rx = x; ry = y; clearTimeout(back);
    stage.classList.remove("rubber-back");
    stage.classList.toggle("rubber", !!(x || y));
    stage.style.setProperty("--rb-x", `${x.toFixed(1)}px`); stage.style.setProperty("--rb-y", `${y.toFixed(1)}px`);
  }
  function release() {
    if (!rx && !ry) return;
    rx = ry = 0;
    stage.classList.add("rubber-back");
    stage.style.setProperty("--rb-x", "0px"); stage.style.setProperty("--rb-y", "0px");
    clearTimeout(back); back = setTimeout(() => stage.classList.remove("rubber", "rubber-back"), 380);
  }
  return { limit, rubber, release, get stretch() { return [rx, ry]; }, get last() { return lastAt; } };
}
