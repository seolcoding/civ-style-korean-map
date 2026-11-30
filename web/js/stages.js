// The loading line (#loading in index.html): says honestly what the map is doing while it comes up in stages —
// 지형 그리는 중 → 시군구 배치 중 → 지표 불러오는 중 → 준비 완료 — and goes away once the map answers. It is a polite
// status region; its marks are still with reduced motion. Also the hand-over between the first paint and the app.
const STEPS = ["지형 그리는 중", "시군구 배치 중", "지표 불러오는 중", "준비 완료"];
let step = -1;
const el = () => document.querySelector(".stages");

export function stage(k) {
  const e = el();
  if (!e || k <= step) return;
  step = k;
  e.dataset.step = String(k);
  const t = e.querySelector(".st-text"); if (t) t.textContent = STEPS[k];
  e.querySelectorAll(".st-pips i").forEach((p, j) => { p.className = j < k || k === STEPS.length - 1 ? "done" : j === k ? "now" : ""; });
}
// the map answers: the line says so for a moment and leaves (its id goes at once: "#loading gone" is what tests and
// scripts wait for)
// Resolves once the line has left (the first-visit hint takes the same place at the top of the map).
export function stagesDone() {
  const e = el();
  if (!e) return Promise.resolve();
  stage(3);
  e.removeAttribute("id");
  e.classList.add("done");
  return new Promise((r) => setTimeout(() => { e.remove(); r(); }, 900));
}
export function stageFail(msg) {
  const e = el();
  if (!e) return;
  e.classList.add("failed");
  e.textContent = msg;
}

// What the first paint (boot.js) has built and the app takes over: the grid, its geometry and the canvas.
export const handoff = { W: null, G: null, app: false };
