// 지도 도우미: a small chat about what is on the map, answered at the chosen grade's level by Grok (or Claude) through
// /api/chat (functions/api/chat.js). The page sends the question, the last few turns and a short description of the
// screen (the lens, the open city, the grade's units); nothing is stored on the server. Until the site owner turns
// it on (site.json chat_endpoint), the sheet still opens with questions to explore on the map by hand.
import { lucide } from "./icons.js";
import { gradeName } from "./grade.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const MAX_Q = 300;

// site: site.json (chat_endpoint); getContext(): the screen in words; getGrade(): "1"–"6", "m" (중학교), "h" (고등학교) or null; suggestions(): questions
export function initChat({ button, site, getContext, getGrade, suggestions }) {
  const turns = []; // { role, content }
  let busy = false;
  const dlg = document.createElement("dialog");
  dlg.id = "chat-dialog"; dlg.className = "sheet chat"; dlg.setAttribute("aria-labelledby", "dlg-chat-t");
  dlg.innerHTML = `<header class="dlg-head"><h2 id="dlg-chat-t" tabindex="-1">지도 도우미</h2><form method="dialog"><button class="icon-btn" aria-label="닫기">${lucide("x", "currentColor", 18)}</button></form></header>
    <div class="dlg-body"><p class="ch-who muted"></p><ol class="ch-log" aria-live="polite"></ol><div class="ch-sugg"></div>
    <form class="ch-form"><label class="sr-only" for="ch-input">질문</label><textarea id="ch-input" rows="2" maxlength="${MAX_Q}" placeholder="지도에 대해 물어보세요. 예: 우리나라에서 산이 많은 곳은 어디예요?"></textarea>
    <button type="submit" class="ch-send" aria-label="보내기">${lucide("arrow-right", "currentColor", 18)}</button></form>
    <p class="ch-note muted">AI가 만든 답이라 틀릴 수 있어요. 이름·학교·주소 같은 개인정보는 적지 마세요.</p></div>`;
  document.body.append(dlg);
  const log = dlg.querySelector(".ch-log"), form = dlg.querySelector(".ch-form"), input = dlg.querySelector("#ch-input"), sugg = dlg.querySelector(".ch-sugg");
  // live: null until GET /api/chat answers; false when the server has no API key (then the sheet acts as if off)
  let live = null, provider = null;
  const endpoint = () => (live === false ? "" : site.chat_endpoint || "");
  async function probe() {
    if (!site.chat_endpoint || live !== null) return;
    try {
      const r = await fetch(site.chat_endpoint, { headers: { accept: "application/json" } });
      const j = r.ok ? await r.json() : {};
      live = !!j.ready; provider = j.provider || null;
    } catch { live = false; }
  }

  function add(role, text, cls = "") {
    const li = document.createElement("li");
    li.className = `ch-msg ${role}${cls ? " " + cls : ""}`;
    li.innerHTML = esc(text).replace(/\n/g, "<br>");
    log.append(li); li.scrollIntoView({ block: "nearest" });
    return li;
  }
  function header() {
    const g = getGrade();
    dlg.querySelector(".ch-who").textContent = (g ? `${gradeName(g)} 눈높이로 답해요. ` : "") + (endpoint() ? "지금 보고 있는 지도를 바탕으로 답해요." : "도우미는 아직 준비 중이에요. 아래 질문을 지도에서 직접 찾아보세요.");
    const qs = (suggestions?.() || []).slice(0, 4);
    sugg.innerHTML = qs.map((q) => `<button type="button" class="unit-ask" data-q="${esc(q)}">${lucide("messages-square", "currentColor", 13)}${esc(q)}</button>`).join("");
    form.hidden = !endpoint();
    const note = dlg.querySelector(".ch-note");
    note.textContent = (provider === "grok" ? "xAI Grok이 만든 답이라 틀릴 수 있어요." : "AI가 만든 답이라 틀릴 수 있어요.") + " 이름·학교·주소 같은 개인정보는 적지 마세요.";
  }
  sugg.onclick = (e) => { const b = e.target.closest("[data-q]"); if (b) ask(b.dataset.q); };

  async function ask(q) {
    q = String(q || "").trim().slice(0, MAX_Q);
    if (!q || busy) return;
    if (!dlg.open) await open();
    add("user", q);
    if (!endpoint()) { add("bot", "도우미가 아직 켜져 있지 않아요. 왼쪽 주제 목록에서 이 질문과 이어지는 주제를 눌러 지도에서 찾아보세요.", "off"); return; }
    turns.push({ role: "user", content: q });
    busy = true; form.querySelector(".ch-send").disabled = true;
    const wait = add("bot", "생각하는 중…", "wait");
    try {
      const r = await fetch(endpoint(), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ grade: getGrade(), context: getContext(), messages: turns.slice(-6) }) });
      const j = await r.json().catch(() => ({}));
      const msg = r.ok && j.answer ? j.answer : r.status === 429 ? "질문이 너무 많이 몰렸어요. 조금 있다가 다시 물어봐 주세요." : r.status === 503 ? "도우미가 아직 준비 중이에요." : "답을 받아 오지 못했어요. 다시 물어봐 주세요.";
      wait.remove(); add("bot", msg, r.ok ? "" : "off");
      if (r.ok && j.answer) turns.push({ role: "assistant", content: j.answer }); else turns.pop();
    } catch {
      wait.remove(); add("bot", "인터넷 연결을 확인하고 다시 물어봐 주세요.", "off"); turns.pop();
    } finally { busy = false; form.querySelector(".ch-send").disabled = false; }
  }
  form.onsubmit = (e) => { e.preventDefault(); const q = input.value; input.value = ""; ask(q); };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });

  async function open() { await probe(); header(); if (!dlg.open) dlg.showModal(); (endpoint() ? input : dlg.querySelector("h2")).focus(); }
  button.innerHTML = `${lucide("messages-square", "currentColor", 16)}<span class="lbl">도우미</span>`;
  button.onclick = open;
  return { open, ask };
}
