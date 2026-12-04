// Nation totals in the top bar (people, the five yields, median age), the way a Civ game shows the empire's yields.
// Each chip names what it counts and where the number comes from, and opens the matching lens when pressed.
import { fmtKo, fmtWon } from "./numbers.js";

// source line per chip: [organisation · table, key in nation.vintage]
const SRC = {
  people: ["행정안전부 주민등록인구", "population"],
  food: ["통계청 농업면적조사", "farmland"],
  production: ["통계청 기업생멸행정통계 종사자 수", "jobs"],
  gold: ["통계청 지역내총생산(GRDP)", "grdp"],
  science: ["통계청 기업생멸행정통계 종사자 수", "jobs"],
  culture: ["통계청 기업생멸행정통계 종사자 수", "jobs"],
  age: ["행정안전부 주민등록인구", "population"],
};
const LENS = { people: "density", age: "median_age" }; // the yields' lenses share their key

const vint = (v) => (/^\d{6}$/.test(v || "") ? `${v.slice(0, 4)}.${v.slice(4)}` : v || "");

// el: the #nation-yields box; lenses: the lens list; setLens(id) switches. Returns { sync(id) } to mark the open lens.
export function initYieldBar({ el, nation, YIELDS, ICON, lenses, setLens }) {
  const has = (id) => lenses.some((l) => l.id === id);
  const lensName = (id) => lenses.find((l) => l.id === id)?.name || "";
  const chip = (key, icon, label, value, unit, what, cls = "", color = "") => {
    const [src, vk] = SRC[key], lens = LENS[key] || key, on = has(lens);
    const tip = `${label} ${value}${unit} — ${what}\n출처: ${src}${nation.vintage?.[vk] ? ` (${vint(nation.vintage[vk])})` : ""}${on ? `\n누르면 ‘${lensName(lens)}’ 주제` : ""}`;
    return `<button type="button" class="yield${cls}" data-k="${key}"${color ? ` style="--yc:${color}"` : ""}${on ? ` data-lens="${lens}" aria-pressed="false"` : " disabled"} title="${tip}" aria-label="${label} ${value}${unit}${on ? `, ${lensName(lens)} 주제 열기` : ""}">${icon}<b>${value}</b><small>${unit}</small></button>`;
  };
  el.setAttribute("role", "group");
  el.setAttribute("aria-label", "전국 산출");
  el.innerHTML = chip("people", ICON.people, "인구", fmtKo(nation.population), "명", "주민등록인구") +
    Object.entries(YIELDS).map(([k, Y]) => chip(k, ICON[k], Y.name, k === "gold" ? fmtWon(nation[k]) : fmtKo(nation[k]), k === "gold" ? "" : Y.unit, Y.what, "", Y.color)).join("") +
    chip("age", "", "중위연령", `중위 ${Math.round(nation.median_age)}`, "세", "주민등록인구의 중위연령", " muted");
  el.addEventListener("click", (e) => { const b = e.target.closest("button[data-lens]"); if (b) setLens(b.dataset.lens); });
  // when the strip is narrower than its chips it scrolls sideways: fade the edge that hides more
  const edges = () => {
    const l = el.scrollLeft, r = el.scrollWidth - el.clientWidth - l;
    el.style.setProperty("--fade-l", l > 1 ? "16px" : "0px");
    el.style.setProperty("--fade-r", r > 1 ? "16px" : "0px");
  };
  el.addEventListener("scroll", edges, { passive: true });
  new ResizeObserver(edges).observe(el);
  const sync = (id) => {
    let on = null;
    for (const b of el.querySelectorAll("button[data-lens]")) { const p = b.dataset.lens === id; b.setAttribute("aria-pressed", String(p)); if (p) on = b; }
    if (!on || el.scrollWidth <= el.clientWidth) return;
    const x = on.offsetLeft - el.offsetLeft, w = on.offsetWidth; // keep the open chip in view without scrolling the page
    if (x < el.scrollLeft) el.scrollLeft = x - 16; else if (x + w > el.scrollLeft + el.clientWidth) el.scrollLeft = x + w - el.clientWidth + 16;
  };
  return { sync };
}
