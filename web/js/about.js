// 정보: who made it and how to reach them, attribution, disclaimer, the error / logo-removal report (filled in with the view on screen), corrections.
import { lucide } from "./icons.js";
import { toast } from "./toast.js";
import { ATTRIBUTION } from "./site.js";

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
// mailto: takes subject=, a GitHub new-issue page takes title=; both take body=
function compose(url, subject, body) {
  const q = `${/^mailto:/.test(url) ? "subject" : "title"}=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return `${url}${url.includes("?") ? "&" : "?"}${q}`;
}

export function initAbout({ dialog: about, SITE, reportText, shareUrl = () => location.href, loadOpt, openSources }) {
  function openAbout() {
    const p = (t, cls = "") => (t ? `<p${cls ? ` class="${cls}"` : ""}>${t}</p>` : "");
    const C = SITE.credits || {}, ext = (href, label) => `<a href="${esc(href)}" target="_blank" rel="noopener">${label}</a>`;
    const maker = C.maker ? `<h3>만든 사람</h3>${p(`<b>${esc(C.maker)}</b>${C.handle ? ` (${C.maker_url ? ext(C.maker_url, "@" + esc(C.handle)) : "@" + esc(C.handle)})` : ""}${C.repo_url ? ` · ${ext(C.repo_url, "소스 코드")}` : ""}`, "credit")}${p(C.note && esc(C.note), "muted")}` : "";
    const hasContact = SITE.contact_url || SITE.contact_email || SITE.donate_url;
    const contact = hasContact ? `<h3>문의</h3>${p([SITE.contact_note && esc(SITE.contact_note), SITE.contact_url && SITE.contact_email && "GitHub 계정이 있으면 이슈로, 없으면 이메일로 보내 주세요."].filter(Boolean).join(" "))}<div class="about-actions">${SITE.contact_url ? `<button type="button" class="ghost" data-about="contact">${lucide("messages-square")}문의 · 제안 보내기</button>` : ""}${SITE.contact_email ? `<button type="button" class="ghost" data-about="mail">${lucide("user-round")}이메일로 문의</button>` : ""}${SITE.donate_url ? `<button type="button" class="ghost" data-about="donate">${lucide("heart")}후원하기</button>` : ""}</div>${SITE.donate_url && SITE.donate_note ? p(esc(SITE.donate_note), "muted") : ""}${SITE.contact_email ? p(`이메일: ${ext("mailto:" + SITE.contact_email, esc(SITE.contact_email))}`, "muted") : ""}` : "";
    about.querySelector(".about").innerHTML = `${p(`<b>${SITE.name}</b>${SITE.tagline ? ` <span class="tag">— ${SITE.tagline}</span>` : ""}`)}${maker}${contact}
      <h3>출처 표기</h3>${p(ATTRIBUTION + ".")}${p(SITE.license_note)}
      <h3>알아 둘 점</h3>${p(SITE.disclaimer)}${p(SITE.logo_note)}${p(SITE.not_affiliated, "muted")}
      <div class="about-actions"><button type="button" class="ghost" data-about="report">${lucide("messages-square")}오류 신고 · 로고 삭제 요청</button>
        <button type="button" class="ghost" data-about="corr">${lucide("clock")}정정 기록</button><button type="button" class="ghost" data-about="alm">${lucide("book-text")}연감 · 출처와 방법</button></div>
      <div class="about-out" aria-live="polite"></div>`;
    if (!about.open) about.showModal();
  }
  about.addEventListener("click", async (e) => {
    if (e.target === about) { about.close(); return; }
    const k = e.target.closest("[data-about]")?.dataset.about, out = about.querySelector(".about-out");
    if (k === "alm") { about.close(); openSources(); }
    else if (k === "contact") window.open(SITE.contact_url, "_blank", "noopener");
    else if (k === "donate") window.open(SITE.donate_url, "_blank", "noopener");
    else if (k === "mail") window.open(compose(`mailto:${SITE.contact_email}`, `[${SITE.name}] 문의`, `보던 화면: ${shareUrl()}\n\n`), "_blank", "noopener");
    else if (k === "report") {
      const body = reportText(), subject = `[${SITE.name}] 오류 신고 · 로고 삭제 요청`, url = SITE.report_url;
      if (url) { // a mail address or a form (a GitHub new-issue page takes title=): open it with the view filled in
        window.open(compose(url, subject, body), "_blank", "noopener");
        out.innerHTML = `<p class="muted">신고 창을 열었다. 열리지 않으면 아래 내용을 복사해 보내 주세요.</p><textarea readonly aria-label="신고 내용">${body}</textarea>`;
      } else out.innerHTML = `<h3>오류 신고 · 로고 삭제 요청</h3><p class="muted">받는 주소를 준비하고 있다. 아래 내용을 복사해 두었다가 보내 주세요. 지금 보던 화면의 주소와 값이 들어 있다.</p>
        <textarea aria-label="신고 내용">${body}</textarea><div class="about-actions"><button type="button" class="ghost" data-about="copy">${lucide("link")}내용 복사</button></div>`;
    } else if (k === "copy") {
      const t = out.querySelector("textarea");
      try { await navigator.clipboard.writeText(t.value); toast("신고 내용을 복사했어요"); } catch { t.select(); toast("내용을 선택해 두었어요. 복사해 주세요"); }
    } else if (k === "corr") {
      out.innerHTML = `<h3>정정 기록</h3><p class="muted" role="status">불러오는 중…</p>`;
      const list = await loadOpt("corrections");
      out.innerHTML = `<h3>정정 기록</h3>` + (Array.isArray(list) && list.length ? `<ul class="corr">${list.map((c) => `<li><b>${c.what || ""}</b><small>${c.date || ""}</small>${c.detail || ""}</li>`).join("")}</ul>` : `<p class="muted">아직 정정한 기록이 없다.</p>`);
    }
  });
  return openAbout;
}
