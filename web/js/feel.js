// 손맛: small physical answers from the map when a gesture runs into something. At the end of the zoom (the map's
// closest or the 도시 뷰's, or the whole country on screen) the map gives a little shake, a push in or a step back, so a
// wheel or a pinch that does nothing more still says why; on a phone a short buzz goes with it. CSS animates the map's
// canvases (style.css .bump-in / .bump-out): nothing is redrawn, and nothing runs between bumps.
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
  return { limit, get last() { return lastAt; } };
}
