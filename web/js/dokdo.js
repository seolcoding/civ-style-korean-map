// 독도 특집: clicking 독도 on the map (or the button in 울릉군's panel) opens a full-screen page about the island, built
// like an encyclopedia entry: an illustrated scene of 동도·서도, the government's position, an infobox, a table of
// contents, numbered sections (geography, names, history timeline, documentary evidence, nature, people, visiting,
// the song), a photo gallery with credits, and the sources. Text and photo credits live in data/dokdo.json.
//
// Music starts with the click that opened it (the AudioContext is made in that gesture by app.js): the original
// instrumental in dokdosong.js, or a licensed recording when site.json sets dokdo_song_url. The 음악 button mutes it
// and the choice is remembered. Nothing here loads until the island is clicked.
import { lucide } from "./icons.js";

const DATA_URL = new URL("../data/dokdo.json", import.meta.url).href;
const IMG = (f) => new URL(`../media/dokdo/${f}.webp`, import.meta.url).href;
const PREF = "kan.dokdo.music";
let dataP = null, siteP = null, dlg = null, song = null, audio = null, ctx = null;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const musicOn = () => { try { return localStorage.getItem(PREF) !== "off"; } catch { return true; } };
const setMusicPref = (on) => { try { localStorage.setItem(PREF, on ? "on" : "off"); } catch { /* private mode */ } };
const loadData = () => (dataP ||= fetch(DATA_URL).then((r) => r.json()));
const loadSite = () => (siteP ||= fetch(new URL("../site.json", import.meta.url)).then((r) => (r.ok ? r.json() : {})).catch(() => ({})));

// 독도 seen from the south at dawn: 서도 (tall, pointed) on the left, 동도 (lower, flat top) with the lighthouse,
// the 경비대 building, antennas, the helipad and the flag; 촛대바위 and 삼형제굴바위 between; gulls and waves moving
const wave = (y, w, h) => `<path d="M-480 ${y} q${w / 2} ${-h} ${w} 0${` t${w} 0`.repeat(Math.ceil(1760 / w))}"/>`;
const WAVES = `<g class="dk-waves" stroke="#bfe0ef" stroke-width="1.4" fill="none" opacity=".55">${wave(256, 40, 5)}${wave(280, 50, 6)}${wave(308, 60, 7)}</g>`;
export const SCENE = `<svg class="dk-scene" viewBox="-400 0 1600 340" role="img" aria-label="독도 그림: 왼쪽 서도, 오른쪽 동도와 등대, 경비대, 태극기" preserveAspectRatio="xMidYMax slice">
  <defs>
    <linearGradient id="dk-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#14304f"/><stop offset=".55" stop-color="#3f6f99"/><stop offset=".82" stop-color="#e9b980"/><stop offset="1" stop-color="#f6d59c"/></linearGradient>
    <linearGradient id="dk-sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2d6a8e"/><stop offset="1" stop-color="#0d2a40"/></linearGradient>
    <linearGradient id="dk-rockW" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7a6a55"/><stop offset=".6" stop-color="#4a3f34"/><stop offset="1" stop-color="#2c2620"/></linearGradient>
    <linearGradient id="dk-rockE" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9a7f5c"/><stop offset=".55" stop-color="#5c4b3a"/><stop offset="1" stop-color="#30281f"/></linearGradient>
    <radialGradient id="dk-sun" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff4cf"/><stop offset=".4" stop-color="#ffd27a" stop-opacity=".9"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient>
    <linearGradient id="dk-beam" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff6c8" stop-opacity=".55"/><stop offset="1" stop-color="#fff6c8" stop-opacity="0"/></linearGradient>
  </defs>
  <rect x="-400" width="1600" height="340" fill="url(#dk-sky)"/>
  <circle class="dk-sunglow" cx="690" cy="236" r="90" fill="url(#dk-sun)"/>
  <circle cx="690" cy="236" r="22" fill="#fff1c4"/>
  <g class="dk-clouds" fill="#f4dcc0" opacity=".35"><ellipse cx="-220" cy="84" rx="90" ry="8"/><ellipse cx="960" cy="60" rx="70" ry="8"/><ellipse cx="160" cy="70" rx="70" ry="9"/><ellipse cx="210" cy="62" rx="40" ry="7"/><ellipse cx="560" cy="96" rx="80" ry="8"/></g>
  <rect x="-400" y="236" width="1600" height="104" fill="url(#dk-sea)"/>
  <path d="M-330 237 q30 -10 70 -12 q40 -1 60 8 l20 4z" fill="#4d6a80" opacity=".55"/><text x="-265" y="214" class="dk-far">울릉도 · 87.4km</text>
  <path d="M600 238 h180 l-40 4 h-110z" fill="#ffe3a0" opacity=".5"/>
  <!-- 서도 -->
  <g class="dk-west">
    <path d="M110 238 L130 214 L148 190 L160 158 L176 132 L190 96 L203 70 L214 58 L224 74 L236 92 L246 84 L258 110 L272 136 L288 158 L300 186 L318 206 L334 222 L350 238 Z" fill="url(#dk-rockW)"/>
    <path d="M203 70 L214 58 L224 74 L236 92 L246 84 L258 110 L240 118 L222 100 L206 106 Z" fill="#5f7a4a" opacity=".55"/>
    <path d="M160 158 L176 132 L190 140 L182 170 Z M272 136 L288 158 L276 168 L262 150 Z" fill="#6e8a52" opacity=".45"/>
    <path d="M150 238 L170 200 L178 238 Z M268 238 L290 198 L304 238 Z" fill="#2a231c" opacity=".55"/>
    <g class="dk-house"><rect x="300" y="222" width="22" height="13" fill="#e9e2d0"/><path d="M297 223 L311 214 L325 223Z" fill="#3b6fa0"/><rect x="306" y="227" width="5" height="8" fill="#6c5b45"/></g>
    <text x="214" y="48" class="dk-lbl">서도</text>
  </g>
  <!-- 촛대바위, 삼형제굴바위 -->
  <path d="M372 238 L376 196 L382 190 L386 204 L390 238Z" fill="#3a3129"/>
  <path d="M398 238 L404 214 L414 206 L426 212 L432 226 L440 238 Z" fill="#43382d"/><ellipse cx="416" cy="232" rx="5" ry="6" fill="#0d2a40"/>
  <path d="M86 238 L94 222 L102 228 L106 238Z" fill="#3a3129"/>
  <!-- 동도 -->
  <g class="dk-east">
    <path d="M452 238 L466 222 L480 200 L496 180 L516 160 L540 150 L566 146 L592 150 L612 158 L628 172 L642 190 L656 210 L672 228 L686 238 Z" fill="url(#dk-rockE)"/>
    <path d="M516 160 L540 150 L566 146 L592 150 L612 158 L600 170 L560 166 L528 172Z" fill="#6e8a52" opacity=".6"/>
    <path d="M480 238 L500 204 L510 238Z M626 238 L640 206 L652 238Z" fill="#2a231c" opacity=".5"/>
    <text x="560" y="236" class="dk-carve">韓國領</text>
    <!-- 경비대 building and antennas -->
    <rect x="530" y="130" width="40" height="20" fill="#d9d3c4"/><rect x="530" y="128" width="40" height="4" fill="#5a6b77"/>
    <g fill="#3a4650"><rect x="534" y="136" width="5" height="5"/><rect x="543" y="136" width="5" height="5"/><rect x="552" y="136" width="5" height="5"/><rect x="561" y="136" width="5" height="5"/></g>
    <path d="M582 148 L588 96 L594 148 M584 132 h8 M585 118 h6 M586 106 h4" stroke="#c94a3c" stroke-width="2" fill="none"/>
    <path d="M512 150 L516 112 L520 150" stroke="#9aa5ad" stroke-width="1.6" fill="none"/><circle cx="516" cy="110" r="3" fill="#9aa5ad"/>
    <!-- lighthouse -->
    <g class="dk-light"><rect x="600" y="124" width="22" height="28" fill="#f4f1ea"/><rect x="604" y="112" width="14" height="14" fill="#f4f1ea"/><rect x="603" y="106" width="16" height="7" fill="#2d3a44"/><circle cx="611" cy="109.5" r="2.6" fill="#fff3a0" class="dk-lamp"/><path d="M600 124 h22" stroke="#c94a3c" stroke-width="2"/>
      <path class="dk-beam" d="M613 109 L780 92 L780 128 Z" fill="url(#dk-beam)"/></g>
    <!-- helipad -->
    <ellipse cx="482" cy="200" rx="15" ry="4" fill="#5d6a5d"/><text x="482" y="202.5" class="dk-h">H</text>
    <!-- 태극기 -->
    <g class="dk-flag" transform="translate(548 84) scale(.8)">
      <line x1="0" y1="0" x2="0" y2="60" stroke="#ddd" stroke-width="1.6"/>
      <g class="dk-cloth"><rect x="1" y="1" width="36" height="24" fill="#fff"/>
        <path d="M13 13 a6 6 0 0 1 12 0 a3 3 0 0 1 -6 0 a3 3 0 0 0 -6 0Z" fill="#cd2e3a"/><path d="M13 13 a6 6 0 0 0 12 0 a3 3 0 0 0 -6 0 a3 3 0 0 1 -6 0Z" fill="#0047a0"/>
        <g stroke="#111" stroke-width="1.1"><path d="M5 5 l4 -2.5 M5.8 6.3 l4 -2.5 M6.6 7.6 l4 -2.5"/><path d="M28 3 l4 2.5 M27.2 4.3 l4 2.5 M26.4 5.6 l4 2.5"/><path d="M5 21 l4 2.5 M5.8 19.7 l4 2.5 M6.6 18.4 l4 2.5"/><path d="M28 23 l4 -2.5 M27.2 21.7 l4 -2.5 M26.4 20.4 l4 -2.5"/></g></g>
    </g>
    <!-- 접안시설 -->
    <rect x="448" y="234" width="46" height="5" fill="#cfc8b8"/><rect x="452" y="239" width="3" height="6" fill="#8c8678"/><rect x="486" y="239" width="3" height="6" fill="#8c8678"/>
    <text x="566" y="118" class="dk-lbl">동도</text>
  </g>
  <!-- reflections and waves -->
  <g opacity=".22"><path d="M110 240 L230 300 L350 240Z" fill="#1d1813"/><path d="M452 240 L566 286 L686 240Z" fill="#1d1813"/></g>
  ${WAVES}
  <g class="dk-gulls" stroke="#f7f3ea" stroke-width="2" fill="none" stroke-linecap="round">
    <path class="dk-gull g1" d="M0 0 q6 -6 12 0 q6 -6 12 0"/><path class="dk-gull g2" d="M0 0 q5 -5 10 0 q5 -5 10 0"/><path class="dk-gull g3" d="M0 0 q4 -4 8 0 q4 -4 8 0"/>
  </g>
</svg>`;

function render(D) {
  const toc = D.sections.map((s, i) => `<li><a href="#dk-${s.id}"><b>${i + 1}.</b> ${esc(s.title)}</a></li>`).join("")
    + `<li><a href="#dk-photos"><b>${D.sections.length + 1}.</b> 사진</a></li><li><a href="#dk-sources"><b>${D.sections.length + 2}.</b> 출처</a></li>`;
  const info = D.infobox.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${v}</td></tr>`).join("");
  const photoOf = Object.fromEntries(D.photos.map((p) => [p.f, p]));
  const body = (s) => {
    if (s.timeline) return `<ol class="dk-timeline">${s.timeline.map(([y, t]) => `<li><span class="dk-year">${esc(y)}</span><span>${esc(t)}</span></li>`).join("")}</ol>`;
    if (s.cards) return `<div class="dk-cards">${s.cards.map((c) => `<article class="dk-card">${c.img && photoOf[c.img] ? `<img src="${IMG(c.img)}" alt="${esc(photoOf[c.img].cap)}" loading="lazy" decoding="async">` : ""}
      <p class="dk-card-k">${esc(c.k)}</p><h4>${esc(c.t)}</h4><p>${esc(c.d)}</p><a href="${c.url}" target="_blank" rel="noopener">${esc(c.src)}</a></article>`).join("")}</div>`;
    return s.html;
  };
  const sec = D.sections.map((s, i) => `<section class="dk-sec" id="dk-${s.id}"><h3><span class="dk-num">${i + 1}.</span> ${esc(s.title)}</h3>${s.id === "position" ? `<blockquote class="dk-quote"><p>${esc(D.position.quote)}</p><cite><a href="${D.position.url}" target="_blank" rel="noopener">${esc(D.position.by)}</a></cite></blockquote>` : ""}${body(s)}${s.id === "position" ? `<p>${esc(D.position.more)}</p>` : ""}</section>`).join("");
  const n = D.sections.length;
  const gallery = D.photos.filter((p) => p.f !== "scapin").map((p) => `<figure class="dk-fig"><button type="button" class="dk-zoom" data-f="${p.f}" aria-label="크게 보기: ${esc(p.cap)}"><img src="${IMG(p.f)}" alt="${esc(p.cap)}" loading="lazy" decoding="async"></button>
    <figcaption>${esc(p.cap)}<small>© ${esc(p.by)} · ${p.lic_url ? `<a href="${p.lic_url}" target="_blank" rel="noopener">${esc(p.lic)}</a>` : esc(p.lic)} · <a href="${p.src}" target="_blank" rel="noopener">원본</a></small></figcaption></figure>`).join("");
  const srcs = D.sources.map((s) => `<li><a href="${s.url}" target="_blank" rel="noopener">${esc(s.t)}</a></li>`).join("");
  const hero = photoOf.hero;
  return `
  <header class="dk-hero">
    ${SCENE}
    <div class="dk-title">
      <p class="dk-eyebrow">대한민국 고유 영토 · 경상북도 울릉군 울릉읍 독도리</p>
      <h2 id="dk-name" tabindex="-1">${esc(D.title)} <small>${esc(D.hanja)} · ${esc(D.en)}</small></h2>
      <p class="dk-lead">${esc(D.lead)}</p>
    </div>
    <div class="dk-bar">
      <button type="button" class="dk-music" aria-pressed="false">${lucide("music", "currentColor")}<span class="dk-music-t">음악 켜기</span><i class="dk-eq" aria-hidden="true"><b></b><b></b><b></b></i></button>
      <form method="dialog"><button class="dk-close" aria-label="닫기">${lucide("x", "currentColor")}<span>닫기</span></button></form>
    </div>
    <p class="dk-songline" role="status"></p>
  </header>
  <div class="dk-body">
    <nav class="dk-toc" aria-label="목차"><details open><summary>목차</summary><ol>${toc}</ol></details></nav>
    <article class="dk-article">
      <aside class="dk-info">
        <figure><img src="${IMG("hero")}" alt="${esc(hero.cap)}" decoding="async"><figcaption>${esc(hero.cap)}<small>© ${esc(hero.by)} · ${esc(hero.lic)}</small></figcaption></figure>
        <table><caption>독도 <span>獨島</span></caption><tbody>${info}</tbody></table>
      </aside>
      ${sec}
      <section class="dk-sec" id="dk-photos"><h3><span class="dk-num">${n + 1}.</span> 사진</h3><div class="dk-gallery">${gallery}</div></section>
      <section class="dk-sec" id="dk-sources"><h3><span class="dk-num">${n + 2}.</span> 출처</h3><ul class="dk-srcs">${srcs}</ul>
        <p class="dk-note">본문은 위 공공기관 자료를 바탕으로 칸칸대한민국이 새로 정리한 글입니다. 사진은 각 저작자의 라이선스(CC BY-SA, 공공누리 제1유형, 퍼블릭 도메인)에 따라 이용했으며, 그림은 실제 모습을 단순하게 그린 것입니다. 잘못된 내용은 오류 신고로 알려 주세요.</p></section>
    </article>
  </div>
  <div class="dk-lightbox" hidden><figure><img alt=""><figcaption></figcaption></figure><button type="button" class="dk-lb-close" aria-label="사진 닫기">${lucide("x", "currentColor")}</button></div>`;
}

function build(D) {
  dlg = document.createElement("dialog");
  dlg.id = "dokdo-dialog"; dlg.className = "dokdo"; dlg.setAttribute("aria-labelledby", "dk-name");
  dlg.innerHTML = render(D);
  document.body.append(dlg);
  dlg.addEventListener("close", () => { stopMusic(); document.body.classList.remove("dokdo-open"); });
  dlg.querySelector(".dk-music").onclick = () => { const on = !(song?.playing || (audio && !audio.paused)); setMusicPref(on); on ? playMusic() : stopMusic(); };
  // the table of contents scrolls inside the dialog
  dlg.querySelector(".dk-toc").addEventListener("click", (e) => {
    const a = e.target.closest("a[href^='#dk-']"); if (!a) return;
    e.preventDefault(); dlg.querySelector(a.getAttribute("href"))?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  });
  const lb = dlg.querySelector(".dk-lightbox");
  dlg.querySelector(".dk-gallery").addEventListener("click", (e) => {
    const b = e.target.closest(".dk-zoom"); if (!b) return;
    const p = D.photos.find((x) => x.f === b.dataset.f);
    lb.querySelector("img").src = IMG(p.f); lb.querySelector("img").alt = p.cap;
    lb.querySelector("figcaption").textContent = `${p.cap} — © ${p.by} · ${p.lic}`;
    lb.hidden = false; lb.querySelector(".dk-lb-close").focus();
  });
  lb.addEventListener("click", (e) => { if (e.target === lb || e.target.closest(".dk-lb-close")) lb.hidden = true; });
  dlg.addEventListener("cancel", (e) => { if (!lb.hidden) { e.preventDefault(); lb.hidden = true; } });
}

function setMusicUi(on, line) {
  if (!dlg) return;
  const b = dlg.querySelector(".dk-music");
  b.setAttribute("aria-pressed", String(on)); b.classList.toggle("is-on", on);
  b.querySelector(".dk-music-t").textContent = on ? "음악 끄기" : "음악 켜기";
  if (line != null) dlg.querySelector(".dk-songline").textContent = line;
}

async function playMusic() {
  const site = await loadSite();
  if (site.dokdo_song_url) { // a licensed recording, when the site has one
    audio ||= Object.assign(new Audio(site.dokdo_song_url), { loop: true, preload: "none" });
    audio.volume = 0.8;
    try { await audio.play(); setMusicUi(true, `♪ ${site.dokdo_song_credit || "독도는 우리땅"}`); return; } catch { /* fall through to the instrumental */ }
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) { setMusicUi(false, "이 브라우저는 음악을 재생할 수 없습니다."); return; }
  ctx ||= new AC();
  if (!song) song = (await import("./dokdosong.js")).createSong(ctx);
  song.start();
  setMusicUi(true, "♪ 동쪽 끝 바다 — 칸칸대한민국이 독도를 위해 만든 연주곡");
}
function stopMusic() {
  song?.stop(); audio?.pause();
  setMusicUi(false);
}

// ac: an AudioContext made (and resumed) inside the click that opened this, so Safari lets it sound
export async function openDokdo({ ac } = {}) {
  if (ac && !ctx) ctx = ac;
  const D = await loadData();
  if (!dlg) build(D);
  if (!dlg.open) dlg.showModal();
  document.body.classList.add("dokdo-open");
  dlg.querySelector(".dk-body").scrollTop = 0; dlg.scrollTop = 0;
  dlg.querySelector("#dk-name").focus({ preventScroll: true });
  if (musicOn()) playMusic(); else setMusicUi(false, "음악은 꺼져 있습니다. 위 음악 버튼으로 켤 수 있어요.");
}

export const state = () => ({ open: !!dlg?.open, playing: !!(song?.playing || (audio && !audio.paused)) });
