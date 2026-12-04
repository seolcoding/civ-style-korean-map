// 새 소식 · 이달 바뀐 것: data/changes.json (tools/data_changes.mjs, written by the monthly data refresh) as a top-bar
// button with a dot until it has been opened once on this device, and a dialog that lists what was updated: the
// figures whose source period moved, the national totals, and the 시군구 that moved most in the ranking.
import { lucide } from "./icons.js";

const SEEN_KEY = "kan.changes.seen";
const fmtNum = (v) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString("ko-KR") : String(+v.toFixed(2)));
const signed = (v) => (v > 0 ? "+" : "") + fmtNum(v);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);

export function changesHtml(ch) {
  const ups = (m) => m.up.map((x) => `<li><b>${esc(x.name)}</b> ${x.from}위 → ${x.to}위</li>`).join("");
  const downs = (m) => m.down.map((x) => `<li><b>${esc(x.name)}</b> ${x.from}위 → ${x.to}위</li>`).join("");
  return `${ch.updated.length ? `<h3>새로 반영한 자료</h3><ul class="chg-list">${ch.updated.map((u) => `<li><b>${esc(u.label)}</b> ${u.from ? `${esc(u.from)} → ` : ""}${esc(u.to)}</li>`).join("")}</ul>` : ""}
${ch.nation.length ? `<h3>전국</h3><ul class="chg-list">${ch.nation.map((n) => `<li><b>${esc(n.label)}</b> ${fmtNum(n.from)} → ${fmtNum(n.to)} <small>(${signed(n.delta)})</small></li>`).join("")}</ul>` : ""}
${ch.movers.map((m) => `<h3>${esc(m.label)} 순위가 크게 바뀐 곳</h3><div class="chg-cols">${m.up.length ? `<div><p class="muted">오른 곳</p><ul class="chg-list">${ups(m)}</ul></div>` : ""}${m.down.length ? `<div><p class="muted">내린 곳</p><ul class="chg-list">${downs(m)}</ul></div>` : ""}</div>`).join("")}`;
}

export function initChanges({ ch, button, onCity }) {
  if (!ch || ch.empty || !(ch.updated?.length || ch.nation?.length)) return null;
  let seen = null; try { seen = localStorage.getItem(SEEN_KEY); } catch { /* private mode */ }
  button.hidden = false;
  button.classList.toggle("has-news", seen !== ch.generated);
  const dlg = document.createElement("dialog");
  dlg.id = "changes-dialog"; dlg.className = "sheet"; dlg.setAttribute("aria-labelledby", "dlg-chg-t");
  const [y, m] = String(ch.generated || "").split("-");
  dlg.innerHTML = `<header class="dlg-head"><h2 id="dlg-chg-t" tabindex="-1" autofocus>이달 바뀐 것${y ? ` <small>${+y}년 ${+m}월</small>` : ""}</h2><form method="dialog"><button class="icon-btn" aria-label="닫기">${lucide("x", "currentColor", 18)}</button></form></header>
    <div class="dlg-body"><p class="dlg-lede">매달 공공데이터를 다시 받아 지도에 반영한다. 지난 반영 뒤로 바뀐 것만 모았다.</p>${changesHtml(ch)}</div>`;
  document.body.append(dlg);
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); const b = e.target.closest("[data-city]"); if (b) { dlg.close(); onCity?.(b.dataset.city); } });
  const open = () => {
    if (!dlg.open) dlg.showModal();
    button.classList.remove("has-news");
    try { localStorage.setItem(SEEN_KEY, ch.generated); } catch { /* ignore */ }
  };
  button.addEventListener("click", open);
  return { open };
}
