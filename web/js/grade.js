// 학년별 지도 (프로필): who is looking (학생 / 선생님 / 학부모 / 그냥 둘러보기), which grade (초1~6, 중학교, 고등학교), and what they
// care about. A grade narrows the lens dock to the map content of that grade's 교과 units (data/curriculum.json, made
// by scripts/curriculum.py from the 2022 개정 교육과정 성취기준) and adds a 교과서 group with the units; interests move
// their groups to the top. The profile lives in this browser only (localStorage); a link can carry a grade (#g=4).
import { lucide } from "./icons.js";
import { toast } from "./toast.js";

const KEY = "kankan.profile";
export const ROLES = [["student", "학생"], ["teacher", "선생님"], ["parent", "학부모"], ["general", "그냥 둘러보기"]];
// interest → the dock groups it pulls up
export const INTERESTS = [
  ["nature", "자연과 땅", ["땅", "지도"]],
  ["people", "사람과 인구", ["사람"]],
  ["heritage", "역사와 문화유산", ["문화와 신앙", "시간 여행"]],
  ["economy", "일자리와 경제", ["산출"]],
  ["life", "생활과 동네", ["생활", "주택"]],
];
// 초1~6 은 학년마다, 중학교(m)·고등학교(h)는 학년을 나누지 않고 하나로 묶었다
export const GRADES = ["1", "2", "3", "4", "5", "6", "m", "h"];
export const gradeName = (g) => ({ m: "중학교", h: "고등학교" })[g] || (g ? `${g}학년` : "");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function readProfile() {
  let p = {};
  try { p = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch { /* private window */ }
  const g = /(?:^#|&)g=([1-6mh])(?:&|$)/.exec(location.hash); // a grade link (#g=5, #g=m) wins over what is stored
  if (g) p.grade = g[1];
  return { role: ROLES.some(([k]) => k === p.role) ? p.role : "general", grade: GRADES.includes(String(p.grade)) ? String(p.grade) : null,
    interests: Array.isArray(p.interests) ? p.interests.filter((k) => INTERESTS.some(([i]) => i === k)) : [] };
}
function saveProfile(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* ignore */ } }

// what a grade allows: its units' lenses and routes, with the plain map always there
export function scopeOf(C, grade) {
  const G = grade && C?.grades?.[grade];
  if (!G) return null;
  const allow = new Set(["terrain", "political"]), flows = new Set();
  for (const u of G.units) for (const id of u.lenses || []) (id.startsWith("flow:") ? flows : allow).add(id.replace(/^flow:/, ""));
  return { G, allow, flows };
}

// lenses(): the app's lens list; onLens(id), onFlow(mode): what a press does; onAsk(question): open the 도우미 with a
// question; dock: the lens dock (setScope); button: the top-bar button that opens the profile sheet
export function initGrade({ button, dock, lenses, onLens, onFlow, onAsk, onChange }) {
  let C = null, profile = readProfile(), openUnit = null;
  const dlg = document.createElement("dialog");
  dlg.id = "profile-dialog"; dlg.className = "sheet profile"; dlg.setAttribute("aria-labelledby", "dlg-profile-t");
  document.body.append(dlg);
  const teacherish = () => profile.role === "teacher" || profile.role === "parent";
  const FLOWS = { commute: "통근·통학", migration: "인구 이동", freight: "철도 화물", rail: "철도 여객", bus: "고속버스" };
  const lensName = (id) => (id.startsWith("flow:") ? FLOWS[id.slice(5)] : lenses().find((l) => l.id === id)?.name);

  function label() {
    const g = profile.grade;
    button.innerHTML = `${lucide("graduation-cap", "currentColor", 16)}<span class="lbl">${g ? `${gradeName(g)} 지도` : "학년"}</span>`;
    button.setAttribute("aria-pressed", String(!!g));
    button.title = g ? `${gradeName(g)} 교과서에 나오는 지도만 보는 중 (바꾸려면 누르기)` : "학년을 고르면 그 학년 교과서에 나오는 지도만 보여 준다";
  }

  function unitsHtml(G) {
    return G.units.map((u) => {
      const on = openUnit === u.id;
      const chips = (u.lenses || []).filter((id) => lensName(id)).map((id) => `<button type="button" class="unit-lens" data-lens="${esc(id)}">${esc(lensName(id))}</button>`).join("");
      const std = teacherish() && u.standards?.length ? `<p class="unit-std">${u.standards.map((c) => `<span title="${esc(C.standards[c]?.text || "")}">${esc(c)}</span>`).join(" ")}</p>` : "";
      const ask = (u.ask || []).map((q) => `<button type="button" class="unit-ask" data-ask="${esc(q)}">${lucide("messages-square", "currentColor", 13)}${esc(q)}</button>`).join("");
      return `<div class="unit${on ? " open" : ""}" data-unit="${esc(u.id)}"><button type="button" class="unit-btn" aria-expanded="${on}"><span class="unit-sub">${esc(u.subject || G.subject)}</span>${esc(u.title)}</button>
        <div class="unit-body"${on ? "" : " hidden"}><p>${esc(u.summary)}</p><div class="unit-lenses">${chips}</div>${std}${ask ? `<div class="unit-asks">${ask}</div>` : ""}</div></div>`;
    }).join("");
  }

  function apply(quiet = true) {
    label();
    const S = scopeOf(C, profile.grade);
    const order = INTERESTS.filter(([k]) => profile.interests.includes(k)).flatMap(([, , g]) => g);
    dock.setScope(S ? { allow: S.allow, flows: S.flows, units: unitsHtml(S.G), unitsTitle: `${gradeName(profile.grade)} 교과서`, order } : { order });
    onChange?.(profile, S);
    if (!quiet && S) toast(`${gradeName(profile.grade)} 교과서에 나오는 지도만 보여 준다`);
  }

  // the 교과서 group: a unit opens to show its words, its lenses and questions to ask the 도우미
  dock.el.addEventListener("click", (e) => {
    const u = e.target.closest(".unit");
    if (!u) return;
    const unit = scopeOf(C, profile.grade)?.G.units.find((x) => x.id === u.dataset.unit);
    if (!unit) return;
    const lens = e.target.closest(".unit-lens"), ask = e.target.closest(".unit-ask");
    if (lens) { const id = lens.dataset.lens; if (id.startsWith("flow:")) onFlow?.(id.slice(5)); else onLens(id); return; }
    if (ask) { onAsk?.(ask.dataset.ask, unit); return; }
    if (e.target.closest(".unit-btn")) {
      openUnit = openUnit === unit.id ? null : unit.id;
      for (const el of dock.el.querySelectorAll(".unit")) {
        const on = el.dataset.unit === openUnit;
        el.classList.toggle("open", on); el.querySelector(".unit-btn").setAttribute("aria-expanded", String(on)); el.querySelector(".unit-body").hidden = !on;
      }
      const first = (unit.lenses || []).find((id) => !id.startsWith("flow:") && lensName(id));
      if (openUnit && first) onLens(first);
    }
  });

  function render() {
    const radio = (name, list, cur) => list.map(([k, t]) => `<label class="chip"><input type="radio" name="${name}" value="${k}"${String(cur) === String(k) ? " checked" : ""}><span>${t}</span></label>`).join("");
    const grades = [["", "전체 지도"], ...GRADES.map((g) => [g, gradeName(g)])];
    const sub = (g) => C?.grades?.[g]?.subject || "";
    dlg.innerHTML = `<header class="dlg-head"><h2 id="dlg-profile-t" tabindex="-1" autofocus>내 지도 설정</h2><form method="dialog"><button class="icon-btn" aria-label="닫기">${lucide("x", "currentColor", 18)}</button></form></header>
      <form class="dlg-body pf-form">
        <fieldset><legend>누가 보나요</legend><div class="chips">${radio("role", ROLES, profile.role)}</div></fieldset>
        <fieldset><legend>학년</legend><p class="muted pf-note">학년을 고르면 그 학년 교과서(교육과정)에 나오는 지도만 남긴다.</p>
          <div class="chips">${radio("grade", grades, profile.grade ?? "")}</div><p class="muted pf-sub" aria-live="polite">${profile.grade ? esc(sub(profile.grade)) : ""}</p></fieldset>
        <fieldset><legend>관심 있는 것 <span class="muted">(여러 개 골라도 된다)</span></legend><div class="chips">${INTERESTS.map(([k, t]) => `<label class="chip"><input type="checkbox" name="interest" value="${k}"${profile.interests.includes(k) ? " checked" : ""}><span>${t}</span></label>`).join("")}</div></fieldset>
        <p class="muted pf-note">설정은 이 브라우저에만 저장된다. 이름이나 학교 같은 개인정보는 묻지 않는다.</p>
        <div class="pf-actions"><button type="submit" class="pf-save">저장</button></div>
        ${C?.source ? `<p class="muted pf-src">학년별 내용: ${esc(C.source.name)}. 교과서 본문이 아니라 공개된 교육과정 성취기준을 바탕으로 이 지도의 주제를 골라 이었다.</p>` : ""}
      </form>`;
    const f = dlg.querySelector("form.pf-form");
    f.addEventListener("change", (e) => { if (e.target.name === "grade") f.querySelector(".pf-sub").textContent = sub(e.target.value); });
    f.onsubmit = (e) => {
      e.preventDefault();
      const fd = new FormData(f);
      profile = { role: fd.get("role") || "general", grade: fd.get("grade") || null, interests: fd.getAll("interest") };
      saveProfile(profile); openUnit = null; dlg.close(); apply(false);
      const S = scopeOf(C, profile.grade), first = S?.G.units[0]?.lenses?.find((id) => S.allow.has(id) && id !== "terrain");
      if (first) onLens(first);
    };
  }

  button.onclick = () => { render(); dlg.showModal(); };
  label();
  const ready = fetch("data/curriculum.json").then((r) => (r.ok ? r.json() : null)).then((j) => { C = j; }).catch(() => {});
  return {
    get profile() { return profile; },
    get data() { return C; },
    ready,
    // call when the lens list changes (the deferred lenses arrived)
    refresh: () => ready.then(() => apply()),
    allowed: (id) => { const S = scopeOf(C, profile.grade); return !S || S.allow.has(id); },
    // the units of the current grade that use a lens (for the 도우미's context)
    unitsFor: (id) => scopeOf(C, profile.grade)?.G.units.filter((u) => (u.lenses || []).includes(id)) || [],
    open: () => button.click(),
  };
}
