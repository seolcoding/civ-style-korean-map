// 이스터에그: 지도에서 부산 해운대구를 직접 누르면 (한 세션에 한 번) 만든 사람이 문명식 "위인 탄생" 카드로 나타난다.
// 모달이 아니어서 지도와 시·군·구 패널은 그대로 쓸 수 있다. Esc·닫기로 사라지고, 링크로 열린 해운대구에는 나오지 않는다.
import { lucide } from "./icons.js";

export const EGG_CITY = "26350"; // 부산 해운대구
const KEY = "kan.egg";
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export function makeEasterEgg({ SITE, openAbout }) {
  let card = null;
  const seen = () => { try { return sessionStorage.getItem(KEY) === "1"; } catch { return false; } };
  const mark = () => { try { sessionStorage.setItem(KEY, "1"); } catch { /* private mode: it may show again */ } };
  function close() {
    if (!card) return;
    document.removeEventListener("keydown", onKey, true);
    card.remove(); card = null;
  }
  const onKey = (e) => { if (e.key === "Escape" && card) { e.stopPropagation(); close(); } };
  function show() {
    close();
    const C = SITE.credits || {}, name = C.maker || "설코딩", handle = C.handle || "seolcoding";
    card = document.createElement("aside");
    card.id = "great-person";
    card.setAttribute("role", "status");
    card.setAttribute("aria-label", "위인 탄생");
    card.innerHTML = `<button type="button" class="gp-x" aria-label="닫기" data-gp="close">${lucide("x")}</button>
      <div class="gp-kicker">위인 탄생 · 해운대</div>
      <div class="gp-body"><div class="gp-portrait" aria-hidden="true">설</div>
        <div><h3>${esc(name)}</h3><p class="gp-title">위대한 개발자 · 칸칸대한민국 창시자</p></div></div>
      <ul class="gp-yields"><li><b>+4</b> 코드</li><li><b>+3</b> 공공데이터</li><li><b>+2</b> 바다 전망</li></ul>
      <p class="gp-quote">“한 칸 한 칸 들여다보면 나라가 보인다.” 해운대 바닷가에서 지도를 만들다 들켰다.</p>
      <div class="gp-actions">${C.maker_url ? `<a class="ghost" href="${esc(C.maker_url)}" target="_blank" rel="noopener">@${esc(handle)}</a>` : ""}<button type="button" class="ghost" data-gp="about">만든 사람에게 문의</button></div>`;
    card.addEventListener("click", (e) => {
      const k = e.target.closest("[data-gp]")?.dataset.gp;
      if (k === "close") close();
      else if (k === "about") { close(); openAbout?.(); }
    });
    document.addEventListener("keydown", onKey, true);
    document.body.append(card);
    mark();
  }
  // a click on the map opened city c
  function clicked(c) { if (c?.id === EGG_CITY && !seen()) show(); }
  return { clicked, show, close, get open() { return !!card; } };
}
