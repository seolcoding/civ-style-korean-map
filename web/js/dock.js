// The lens dock: lens buttons in collapsible groups (<details>) under a filter box, the trade-route buttons and the
// map toggles. Closed groups are remembered in this browser. On phones it is a rail of lens chips along the bottom
// whose handle opens the full grouped list as a sheet.
// A 학년 profile (grade.js) narrows it through setScope(): only the lenses that grade's textbook units use stay, a
// 교과서 group with those units comes first, and the groups the viewer marked as interests are moved up.
import { lucide } from "./icons.js";
import { matcher } from "./search.js";
import { lensIcon, GROUP_ICONS } from "./lenses.js";
import { UI } from "./palettes.js";

const DOCK_KEY = "civ.dock.closed";
const MIN_KEY = "civ.dock.min"; // on wider screens the list can fold to one bar that names the lens on screen

// lenses(), flows(): the current lists (both grow when the deferred data arrives); state: the app state (lens,
// showRoads); onLens(id), onFlow(mode), onRoads(on), onLandmarks(on): what a press does; onOpen(): the sheet opened or closed
export function initDock(dock, { isPhone, lenses, flows, state, onLens, onFlow, onRoads, onLandmarks, onOpen }) {
  let closedGroups = [];
  // scope: { allow: Set of lens ids | null, flows: Set | null, units: html for the 교과서 group | "", order: [group] }
  let scope = { allow: null, flows: null, units: "", order: [] };
  const inScope = (id) => !scope.allow || scope.allow.has(id);
  try { closedGroups = JSON.parse(localStorage.getItem(DOCK_KEY) || "[]"); } catch { /* private mode */ }
  dock.innerHTML = `<button type="button" class="dock-handle" aria-expanded="false" title="주제 목록 펼치기">${lucide("layers", "currentColor", 16)}<span>주제</span><span class="dh-cur"></span><span class="dh-x">${lucide("x", "currentColor", 18)}</span></button><div class="dock-filter">${lucide("search", "currentColor", 14)}<input type="search" id="lens-filter" placeholder="주제 거르기" aria-label="주제 이름으로 거르기" autocomplete="off" spellcheck="false"><button type="button" class="dock-min" title="주제 목록 접기" aria-label="주제 목록 접기">${lucide("chevron-up", "currentColor", 16)}</button></div><p class="dock-empty muted" hidden>맞는 주제가 없다</p>`;
  const handle = dock.querySelector(".dock-handle"), lensFilter = dock.querySelector("#lens-filter");
  const group = (title, key = title) => {
    const d = document.createElement("details");
    d.className = "dock-group"; d.dataset.group = key; d.open = !closedGroups.includes(key);
    d.innerHTML = `<summary>${lucide(GROUP_ICONS[key] || "layers", "currentColor", 13)}<h3>${title}</h3>${lucide("chevron-down", "currentColor", 13).replace('class="ico"', 'class="ico chev"')}</summary>`;
    dock.append(d);
    return d;
  };
  // (re)built when the deferred lenses and trade routes arrive
  function build() {
    dock.querySelectorAll(".dock-group").forEach((d) => d.remove());
    const all = lenses(), F = flows();
    if (scope.units) group(scope.unitsTitle || "교과서", "교과서").insertAdjacentHTML("beforeend", scope.units);
    const groups = [...new Set(all.map((l) => l.group))];
    const rank = (g) => { const k = scope.order.indexOf(g); return k < 0 ? scope.order.length : k; };
    groups.sort((a, b) => rank(a) - rank(b)); // stable: interest groups first, the rest in their usual order
    for (const g of groups) {
      const d = group(g);
      for (const l of all.filter((x) => x.group === g)) {
        const b = document.createElement("button");
        b.className = "lens-btn"; b.type = "button"; b.dataset.id = l.id; b.hidden = !inScope(l.id);
        b.setAttribute("aria-pressed", String(l.id === state.lens));
        b.innerHTML = `${lucide(lensIcon(l), l.accent || UI.pearlDim, 16)}<span class="nm">${l.name}</span>`;
        b.onclick = () => onLens(l.id);
        d.append(b);
      }
    }
    if (Object.keys(F.MODES).length) {
      group("오가는 길").insertAdjacentHTML("beforeend", Object.entries(F.MODES).map(([k, m]) =>
        `<button class="lens-btn flow-btn" type="button" data-flow="${k}" aria-pressed="${F.mode === k}"${scope.flows && !scope.flows.has(k) ? " hidden" : ""}>${lucide(m.icon || "route", m.color || UI.pearl, 16)}<span class="nm">${m.name}</span></button>`).join(""));
      dock.querySelectorAll(".flow-btn").forEach((b) => (b.onclick = () => onFlow(b.dataset.flow)));
    }
    const shown = group("지도 표시");
    shown.insertAdjacentHTML("beforeend", `<label class="toggle"><input type="checkbox" id="tg-roads"${state.showRoads ? " checked" : ""}><span>고속도로·철도</span></label>`);
    dock.querySelector("#tg-roads").onchange = (e) => onRoads(e.target.checked);
    shown.insertAdjacentHTML("beforeend", `<label class="toggle"><input type="checkbox" id="tg-landmarks"${state.showLandmarks !== false ? " checked" : ""}><span>랜드마크 (다리·한옥·산업·특산·지역 명소)</span></label>`);
    dock.querySelector("#tg-landmarks").onchange = (e) => onLandmarks?.(e.target.checked);
    pressCur(state.lens);
  }
  const isOpen = () => dock.classList.contains("open");
  const railMode = () => isPhone() && !isOpen();
  function sync() { for (const d of dock.querySelectorAll(".dock-group")) d.open = railMode() || lensFilter.value ? true : !closedGroups.includes(d.dataset.group); }
  function setOpen(on) {
    dock.classList.toggle("open", on); handle.setAttribute("aria-expanded", String(on)); sync(); onOpen?.();
    if (on) dock.scrollTop = 0; else { dock.scrollTop = 0; dock.querySelector('.lens-btn[aria-pressed="true"]')?.scrollIntoView({ inline: "center", block: "nearest" }); }
  }
  // folded (wider screens only): the handle shows as a bar with the lens on screen; pressing it unfolds the list
  const isMin = () => dock.classList.contains("min") && !isPhone();
  function setMin(on, focus = true) {
    dock.classList.toggle("min", on);
    handle.setAttribute("aria-expanded", String(!on)); handle.title = "주제 목록 펼치기";
    try { localStorage.setItem(MIN_KEY, on ? "1" : ""); } catch { /* ignore */ }
    if (focus) (on ? handle : lensFilter).focus({ preventScroll: true });
  }
  try { if (localStorage.getItem(MIN_KEY)) { dock.classList.add("min"); if (!isPhone()) handle.setAttribute("aria-expanded", "false"); } } catch { /* private mode */ }
  dock.querySelector(".dock-min").onclick = () => setMin(true);
  handle.onclick = () => (isMin() ? setMin(false) : setOpen(!isOpen()));
  window.matchMedia("(max-width: 760px)").addEventListener("change", () => setOpen(false));
  dock.addEventListener("toggle", (e) => {
    if (!e.target.classList?.contains("dock-group") || lensFilter.value || railMode()) return;
    closedGroups = [...dock.querySelectorAll(".dock-group:not([open])")].map((d) => d.dataset.group);
    try { localStorage.setItem(DOCK_KEY, JSON.stringify(closedGroups)); } catch { /* ignore */ }
  }, true);
  function filter() {
    const q = lensFilter.value.trim(), m = matcher(q);
    let shown = 0;
    for (const d of dock.querySelectorAll(".dock-group")) {
      const btns = [...d.querySelectorAll(".lens-btn[data-id]")];
      if (!btns.length) { // trade routes and map toggles hide while filtering, the 교과서 group too; routes outside a grade stay hidden
        const fl = [...d.querySelectorAll(".flow-btn")];
        d.hidden = !!q || (fl.length > 0 && fl.every((b) => b.hidden));
        continue;
      }
      let n = 0;
      for (const b of btns) { const ok = inScope(b.dataset.id) && (!q || m(b.textContent) >= 0); b.hidden = !ok; if (ok) n++; }
      d.hidden = n === 0; shown += n;
      d.open = q || railMode() ? true : !closedGroups.includes(d.dataset.group);
    }
    dock.querySelector(".dock-empty").hidden = shown > 0;
  }
  lensFilter.addEventListener("input", filter);
  lensFilter.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { const b = dock.querySelector(".lens-btn[data-id]:not([hidden])"); if (b && lensFilter.value.trim()) onLens(b.dataset.id); }
    else if (e.key === "Escape") { lensFilter.value = ""; filter(); lensFilter.blur(); }
  });
  // the lens on screen (busy: its tiles are still on their way)
  const press = (id, busy = false) => { pressCur(id); dock.querySelectorAll(".lens-btn[data-id]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.id === id));
    if (busy && b.dataset.id === id) b.setAttribute("aria-busy", "true"); else b.removeAttribute("aria-busy");
  }); };
  function pressCur(id) { const l = lenses().find((x) => x.id === id); dock.querySelector(".dh-cur").textContent = l ? l.name : ""; }
  // a lens picked by key or link must be visible in the dock; on a phone the open sheet closes on a pick
  function reveal(id) {
    const btn = dock.querySelector(`.lens-btn[data-id="${CSS.escape(id)}"]`), grp = btn?.closest("details");
    if (grp && !grp.open) grp.open = true;
    if (isOpen() && isPhone()) setOpen(false);
    else if (railMode()) btn?.scrollIntoView({ inline: "center", block: "nearest" });
  }
  const pressFlow = (m) => dock.querySelectorAll(".flow-btn").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.flow === m)));
  // a new scope rebuilds the list (the open/closed state of each group is kept)
  function setScope(next) { scope = { allow: null, flows: null, units: "", order: [], ...next }; build(); filter(); }
  build();
  return { el: dock, build, filter, setOpen, isOpen, setMin, isMin, press, reveal, pressFlow, setScope, inScope };
}
