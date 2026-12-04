// 스튜디오: the owner's own maker for SNS posts. It turns the map into card news (a carousel of 4:5 or 9:16 PNGs, saved
// one by one or as a zip) and into short videos (9:16 or 4:5, the camera flying from place to place with a caption on
// each stop, recorded as MP4 where the browser can, WebM otherwise).
// It is linked from nowhere: app.js fetches this module only for #studio=<key> (or #studio on a browser unlocked
// once), and the key's SHA-256 sits in site.json (studio_lock). It is a convenience lock, not security: the
// tool only reads the public data and writes files on this computer.
//
// A deck is a list of slides; the same deck makes the cards and the video.
// slide = { lens, unit ("p"|"c"|"h"|null), frame: [city ids] | null (the whole country), select: city id | null,
//           kicker, title, big, body, credit }
import { SITE, siteReady } from "./site.js";
import { UI as C, YIELD_COLORS } from "./palettes.js";
import { downloadCanvas } from "./share.js";
import { lucide } from "./icons.js";

const UIF = '"Pretendard Variable", Pretendard, system-ui, sans-serif', TITLE = '"Gowun Batang", "Nanum Myeongjo", serif';
const KEY_STORE = "kk.studio";
export const FORMATS = { "4:5": { w: 1080, h: 1350, label: "4:5 카드뉴스 (인스타 피드)" }, "9:16": { w: 1080, h: 1920, label: "9:16 릴스·쇼츠·스토리" }, "1:1": { w: 1080, h: 1080, label: "1:1 정사각" } };
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => requestAnimationFrame(r));

async function sha256(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// ---- entry --------------------------------------------------------------------------------------------------------
export async function openStudio(hash) {
  await siteReady;
  const want = SITE.studio_lock;
  if (!want || !crypto?.subtle) return;
  const given = decodeURIComponent(String(hash).replace(/^#studio=?/, ""));
  let ok = false;
  if (given) { ok = (await sha256(given)) === want; if (ok) try { localStorage.setItem(KEY_STORE, want); } catch { /* private mode */ } }
  else try { ok = localStorage.getItem(KEY_STORE) === want; } catch { /* private mode */ }
  if (!ok) return; // a wrong or missing key: the page stays the ordinary map, with no sign of the studio
  while (!window.__app?.cam || !document.body.classList.contains("live")) await sleep(100);
  while (document.getElementById("loading")) await sleep(100);
  history.replaceState(null, "", location.pathname + location.search); // the key leaves the address bar
  return new Studio(window.__app).mount();
}

// ---- deck presets: built from the loaded data, so every number is the one on the map -------------------------------
const isCityLens = (L) => !!L.stops && !!(L.city || (L.series && !L.series.hex));
const host = () => (SITE.base_url || location.origin).replace(/^https?:\/\//, "").replace(/\/+$/, "");
const PROV_NAMES = { "11": "서울", "26": "부산", "27": "대구", "28": "인천", "29": "광주", "30": "대전", "31": "울산", "36": "세종", "41": "경기", "42": "강원", "43": "충북", "44": "충남", "45": "전북", "46": "전남", "47": "경북", "48": "경남", "50": "제주", "51": "강원", "52": "전북" };

export function presetRanking(app, { lens, region = "", n = 5, asc = false }) {
  const L = app.lenses.find((l) => l.id === lens);
  const pool = app.cities.filter((c) => (!region || c.province === region)).map((c) => ({ c, v: L.value(c.centre) })).filter((x) => x.v != null && !Number.isNaN(x.v));
  pool.sort((a, b) => (asc ? a.v - b.v : b.v - a.v));
  const where = region ? (app.provinces.find((p) => p.id === region)?.name || PROV_NAMES[region] || "") : "전국";
  const top = pool.slice(0, n), what = `${L.name}${asc ? " (낮은 순)" : ""}`;
  const unit = region ? "c" : null;
  const slides = [{ lens, unit, frame: region ? pool.map((x) => x.c.id) : null, select: null, kicker: `${where} ${pool.length}곳 비교`, title: `${where} ${what}\nTOP ${top.length}`, big: "", body: `${top.length}위부터 1위까지, 지도로 확인해 보세요.` }];
  for (let k = top.length - 1; k >= 0; k--) { // count down to number one
    const { c, v } = top[k];
    slides.push({ lens, unit, frame: [c.id], select: c.id, kicker: `${where} ${what} ${k + 1}위`, title: c.name, big: L.fmt(v), body: `${where} ${pool.length}곳 중 ${k + 1}위${L.note ? `\n${String(L.note).split(/[.。]/)[0]}` : ""}` });
  }
  slides.push(outro(lens, unit));
  return slides;
}

export function presetCity(app, { city }) {
  const c = app.cities.find((x) => String(x.id) === String(city));
  const has = (id) => app.lenses.some((l) => l.id === id);
  const fmt = (v) => Number(v).toLocaleString("ko-KR");
  const rows = [
    { lens: "density", label: "인구", value: `${fmt(c.population)}명`, rank: c.ranks?.population },
    { lens: "gdp_pc", label: "1인당 GRDP", value: c.grdp_per_capita_manwon != null ? `${fmt(c.grdp_per_capita_manwon)}만원` : null, rank: c.ranks?.grdp_per_capita_manwon },
    { lens: "wage", label: "평균 급여", value: c.wage_avg_manwon != null ? `${fmt(c.wage_avg_manwon)}만원` : null, rank: c.ranks?.wage_avg_manwon },
    { lens: "housing", label: "아파트값", value: c.apt_price_per_m2_manwon != null ? `${fmt(c.apt_price_per_m2_manwon)}만원/㎡` : null, rank: c.ranks?.apt_price_per_m2_manwon },
    { lens: "heritage", label: "국가유산", value: c.heritage_total ? `${fmt(c.heritage_total)}건` : null, rank: c.ranks?.heritage_total },
    { lens: "median_age", label: "중위연령", value: c.median_age != null ? `${c.median_age.toFixed(1)}세` : null, rank: c.ranks?.median_age },
    { lens: "tfr", label: "합계출산율", value: c.tfr != null ? `${c.tfr.toFixed(2)}명` : null, rank: c.ranks?.tfr },
  ].filter((r) => r.value && r.rank != null && has(r.lens)).sort((a, b) => a.rank - b.rank).slice(0, 4);
  const total = app.cities.length, title = c.title?.name || "";
  return [
    { lens: "terrain", unit: null, frame: [c.id], select: c.id, kicker: "우리 동네 데이터 카드", title: c.name, big: "", body: title ? `칭호: ${title}` : `전국 ${total}개 시군구 가운데 하나`, wide: true },
    ...rows.map((r) => ({ lens: r.lens, unit: "c", frame: [c.id], select: c.id, kicker: `${c.name} · ${r.label}`, title: `전국 ${r.rank}위`, big: r.value, body: `${total}개 시군구 가운데 ${r.rank}위`, wide: true })),
    outro("terrain", null),
  ];
}

export function presetScenes(app, { ids }) {
  const list = ids.map((id) => app.scenes.find((s) => s.id === id)).filter(Boolean);
  return [
    { lens: list[0]?.state.l || "terrain", unit: null, frame: null, select: null, kicker: SITE.name, title: "지도로 보는\n대한민국", big: "", body: list.map((s) => `· ${s.title}`).join("\n") },
    ...list.map((s) => ({ lens: s.state.l, unit: s.state.u || null, flow: s.state.f || null, frame: s.frame || null, select: null, kicker: "지도로 보는 대한민국", title: s.title, big: "", body: s.caption })),
    outro("terrain", null),
  ];
}

function outro(lens, unit) {
  return { lens, unit, frame: null, select: null, kicker: SITE.name || "", title: "우리 동네는\n몇 위일까?", big: "", body: `${host()}\n검색창에 동네 이름을 넣어 보세요`, outro: true };
}

// ---- the studio --------------------------------------------------------------------------------------------------
class Studio {
  constructor(app) {
    this.app = app;
    this.format = "4:5";
    this.slides = [];
    this.busy = false;
    this.secPerSlide = 3.2;
    this.flySec = 1.3;
  }

  mount() {
    const css = document.createElement("link");
    css.rel = "stylesheet"; css.href = "css/studio.css" + new URL(import.meta.url).search; document.head.append(css);
    document.body.classList.add("studio");
    const el = (this.el = document.createElement("aside"));
    el.id = "studio"; el.setAttribute("aria-label", "스튜디오");
    const A = this.app;
    const regions = A.provinces.slice().sort((a, b) => a.id.localeCompare(b.id));
    const cities = A.cities.slice().sort((a, b) => a.name.localeCompare(b.name, "ko"));
    el.innerHTML = `
      <header class="st-head"><b>스튜디오</b><span class="muted">카드뉴스 · 짧은 영상</span><button type="button" class="st-x" data-close title="스튜디오 닫기">${lucide("x", "currentColor", 16)}</button></header>
      <section class="st-sec"><h3>1. 무엇을 만들까</h3>
        <div class="st-tabs" role="tablist">
          <button type="button" role="tab" data-preset="rank" aria-selected="true">순위 TOP N</button><button type="button" role="tab" data-preset="city" aria-selected="false">우리 동네</button><button type="button" role="tab" data-preset="scenes" aria-selected="false">장면 모음</button>
        </div>
        <div class="st-pre" data-for="rank">
          <label>주제 <select name="lens"></select></label>
          <label>지역 <select name="region"><option value="">전국 시군구</option>${regions.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select></label>
          <div class="st-row"><label>개수 <input name="n" type="number" min="3" max="10" value="5"></label><label class="st-chk"><input name="asc" type="checkbox"> 낮은 순</label></div>
        </div>
        <div class="st-pre" data-for="city" hidden>
          <label>시군구 <select name="city">${cities.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></label>
        </div>
        <div class="st-pre" data-for="scenes" hidden>
          <div class="st-scenes"></div>
        </div>
        <button type="button" class="st-btn primary" data-make>장면 만들기</button>
      </section>
      <section class="st-sec"><h3>2. 문구 다듬기 <span class="muted" data-count></span></h3><ol class="st-slides"></ol></section>
      <section class="st-sec"><h3>3. 내보내기</h3>
        <label>비율 <select name="format">${Object.entries(FORMATS).map(([k, f]) => `<option value="${k}">${f.label}</option>`).join("")}</select></label>
        <div class="st-row"><button type="button" class="st-btn" data-preview>미리보기</button><button type="button" class="st-btn" data-zip>카드 PNG 묶음 (zip)</button></div>
        <div class="st-row"><label>장면당 <input name="sec" type="number" min="1.5" max="8" step="0.1" value="3.2">초</label><button type="button" class="st-btn primary" data-video>영상 녹화</button></div>
        <p class="st-status muted" role="status" aria-live="polite"></p>
        <div class="st-thumbs"></div>
      </section>`;
    document.body.append(el);
    // scenes and the catalog lenses arrive with the deferred data: the pickers are refreshed whenever they are used
    const refill = () => {
      const ls = A.lenses.filter(isCityLens), sel = el.querySelector('[name="lens"]');
      if (sel.options.length !== ls.length) { const v = sel.value; sel.innerHTML = ls.map((l) => `<option value="${l.id}">${esc(l.group)} · ${esc(l.name)}</option>`).join(""); if (ls.some((l) => l.id === v)) sel.value = v; }
      const box = el.querySelector(".st-scenes");
      if (box.children.length !== A.scenes.length) box.innerHTML = A.scenes.map((s, k) => `<label class="st-chk"><input type="checkbox" name="scene" value="${s.id}" ${k < 4 ? "checked" : ""}> ${esc(s.title)}</label>`).join("");
    };
    refill();
    const preset = () => el.querySelector('[role="tab"][aria-selected="true"]').dataset.preset;
    el.querySelectorAll("[data-preset]").forEach((b) => (b.onclick = () => {
      refill();
      el.querySelectorAll("[data-preset]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
      el.querySelectorAll(".st-pre").forEach((p) => (p.hidden = p.dataset.for !== b.dataset.preset));
    }));
    const val = (n) => el.querySelector(`[name="${n}"]`);
    el.querySelector("[data-make]").onclick = () => {
      const p = preset();
      if (p !== "scenes") refill(); // (keeps the ticks of the scene list)
      this.slides = p === "rank" ? presetRanking(A, { lens: val("lens").value, region: val("region").value, n: Math.max(3, Math.min(10, +val("n").value || 5)), asc: val("asc").checked })
        : p === "city" ? presetCity(A, { city: val("city").value })
          : presetScenes(A, { ids: [...el.querySelectorAll('[name="scene"]:checked')].map((x) => x.value) });
      this.renderList(); this.show(0);
    };
    val("format").onchange = () => { this.format = val("format").value; this.layout(); this.show(this.cur || 0); };
    val("sec").onchange = () => { this.secPerSlide = Math.max(1.5, Math.min(8, +val("sec").value || 3.2)); };
    el.querySelector("[data-preview]").onclick = () => this.run(() => this.previewAll());
    el.querySelector("[data-zip]").onclick = () => this.run(() => this.saveZip());
    el.querySelector("[data-video]").onclick = () => this.run(() => this.record());
    el.querySelector("[data-close]").onclick = () => this.unmount();
    this.onResize = () => this.layout();
    addEventListener("resize", this.onResize);
    this.layout();
    el.querySelector("[data-make]").click();
    window.__studio = this; // for the tests and the console
    return this;
  }

  unmount() {
    removeEventListener("resize", this.onResize);
    this.el.remove(); document.body.classList.remove("studio");
    document.documentElement.style.removeProperty("--st-w"); document.documentElement.style.removeProperty("--st-h");
    this.app.setPixelHeight(0);
    delete window.__studio;
  }

  status(t) { this.el.querySelector(".st-status").textContent = t; }
  async run(job) {
    if (this.busy) return;
    this.busy = true; this.el.classList.add("busy");
    try { await job(); } catch (e) { console.error(e); this.status(`실패: ${e.message || e}`); } finally { this.busy = false; this.el.classList.remove("busy"); }
  }

  // the map becomes a box of the output's shape at the left, sized to the window; its canvas is exactly as many
  // pixels tall as the output, so a frame is the picture itself (the map's labels keep their on-screen size: the
  // picture looks like the site on a phone)
  layout() {
    const F = FORMATS[this.format], phone = innerWidth <= 760, panel = Math.min(440, innerWidth * 0.45), pad = 16;
    let h = phone ? innerHeight * 0.55 : innerHeight - 2 * pad, w = (h * F.w) / F.h;
    const maxW = phone ? innerWidth - 16 : innerWidth - panel - 3 * pad;
    if (w > maxW) { w = maxW; h = (w * F.h) / F.w; }
    // labels are drawn in CSS pixels; keep the box near a phone's size so they read at the same weight in the picture
    const s = Math.min(1, 680 / h); h = Math.round(h * s); w = Math.round((h * F.w) / F.h);
    const r = document.documentElement.style;
    r.setProperty("--st-w", `${w}px`); r.setProperty("--st-h", `${h}px`);
    this.app.setPixelHeight(F.h);
  }

  renderList() {
    const ol = this.el.querySelector(".st-slides");
    this.el.querySelector("[data-count]").textContent = `${this.slides.length}장`;
    ol.innerHTML = this.slides.map((s, k) => `<li data-k="${k}">
      <div class="st-li-head"><button type="button" class="st-go" data-show="${k}">${k + 1}</button>
        <span class="muted">${esc(this.app.lenses.find((l) => l.id === s.lens)?.name || s.lens)}</span>
        <span class="st-li-tools"><button type="button" data-up="${k}" title="위로">↑</button><button type="button" data-down="${k}" title="아래로">↓</button><button type="button" data-del="${k}" title="빼기">✕</button></span></div>
      <input data-f="kicker" value="${esc(s.kicker)}" aria-label="머리말">
      <textarea data-f="title" rows="2" aria-label="제목">${esc(s.title)}</textarea>
      <input data-f="big" value="${esc(s.big)}" aria-label="큰 숫자" placeholder="큰 숫자 (없어도 됨)">
      <textarea data-f="body" rows="2" aria-label="본문">${esc(s.body)}</textarea></li>`).join("");
    ol.oninput = (e) => {
      const li = e.target.closest("li"), f = e.target.dataset.f;
      if (!li || !f) return;
      this.slides[+li.dataset.k][f] = e.target.value;
      clearTimeout(this.typing); this.typing = setTimeout(() => this.show(+li.dataset.k), 250);
    };
    ol.onclick = (e) => {
      const b = e.target.closest("button"); if (!b) return;
      const d = b.dataset, S = this.slides;
      if (d.show) return this.show(+d.show);
      const k = +(d.up ?? d.down ?? d.del);
      if (d.up && k > 0) [S[k - 1], S[k]] = [S[k], S[k - 1]];
      else if (d.down && k < S.length - 1) [S[k + 1], S[k]] = [S[k], S[k + 1]];
      else if (d.del && S.length > 1) S.splice(k, 1);
      else return;
      this.renderList();
    };
  }

  // ---- putting a slide on the map ----
  async applyLens(s) {
    const A = this.app;
    if (A.state.lens !== s.lens) {
      A.setLens(s.lens);
      for (let t = 0; A.state.lens !== s.lens && t < 150; t++) await sleep(100); // tiles of a lens arrive on first use
    }
    A.setUnit(s.unit || "auto");
    if (A.setFlow) A.setFlow(s.flow || null);
    A.state.selected = s.select ? A.cities.find((c) => String(c.id) === String(s.select)) : null;
    A.state.province = null; A.state.hover = -1;
    s.credit = A.credit(A.curLens());
  }

  // the camera that frames the slide's cities between the title at the top and the text at the bottom
  camFor(s) {
    const A = this.app, { G } = A, cv = document.getElementById("map"), vw = cv.clientWidth, vh = cv.clientHeight;
    const ids = s.frame && s.frame.length ? s.frame : A.cities.map((c) => c.id);
    const xs = [], ys = [];
    for (const id of ids) for (const i of A.cities.find((c) => String(c.id) === String(id))?.cells || []) { xs.push(G.cx[i]); ys.push(G.cy[i]); }
    xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
    const q = (a, p) => a[Math.min(a.length - 1, Math.max(0, Math.round(p * (a.length - 1))))];
    const one = ids.length === 1, x0 = q(xs, 0.01), x1 = q(xs, 0.99), y0 = q(ys, 0.01), y1 = q(ys, 0.99);
    const whole = !(s.frame && s.frame.length); // the whole country may run under the words a little: it reads at a glance
    const top = vh * (whole ? 0.2 : s.outro ? 0.3 : 0.27), bottom = vh * (this.format === "9:16" ? (whole ? 0.26 : 0.36) : whole ? 0.22 : 0.3), w = vw * (whole ? 0.98 : 0.92), h = Math.max(40, vh - top - bottom);
    const pad = one ? (s.wide ? 2.6 : 2.0) : 1.08;
    const sc = Math.min(one ? 60 : 40, Math.max(0.5, Math.min(w / ((x1 - x0 || 1) * pad), h / ((y1 - y0 || 1) * pad))));
    return { s: sc, x: (x0 + x1) / 2 - vw / 2 / sc, y: (y0 + y1) / 2 - (top + h / 2) / sc, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }
  setCam(c) { Object.assign(this.app.cam, { s: c.s, x: c.x, y: c.y }); }

  async show(k) {
    const s = this.slides[k]; if (!s) return;
    this.cur = k;
    this.el.querySelectorAll(".st-slides li").forEach((li) => li.classList.toggle("on", +li.dataset.k === k));
    await this.applyLens(s);
    this.setCam(this.camFor(s));
    this.app.draw();
    this.drawOverlayLive(k);
  }

  // the text on the map while editing: a canvas over the map box
  drawOverlayLive(k) {
    let ov = document.getElementById("studio-overlay");
    if (!ov) { ov = document.createElement("canvas"); ov.id = "studio-overlay"; document.getElementById("stage").append(ov); }
    const F = FORMATS[this.format];
    ov.width = F.w; ov.height = F.h;
    const g = ov.getContext("2d");
    g.clearRect(0, 0, F.w, F.h);
    this.paint(g, this.slides[k], k, 1);
  }

  // ---- one finished picture: the map, then the words ----
  async snapshot(k) {
    const s = this.slides[k], F = FORMATS[this.format];
    await this.applyLens(s);
    this.setCam(this.camFor(s));
    this.app.bench(); // renders now
    await frame(); this.app.bench();
    const out = document.createElement("canvas"); out.width = F.w; out.height = F.h;
    const g = out.getContext("2d");
    this.paintMap(g, s);
    this.paint(g, s, k, 1);
    return out;
  }
  paintMap(g, s) {
    const F = FORMATS[this.format], cv = document.getElementById("map");
    g.fillStyle = C.seaDeep; g.fillRect(0, 0, F.w, F.h);
    g.drawImage(cv, 0, 0, cv.width, cv.height, 0, 0, F.w, F.h);
    const fl = document.getElementById("flow-layer"); // a scene's trade routes
    if (s?.flow && fl?.width) g.drawImage(fl, 0, 0, fl.width, fl.height, 0, 0, F.w, F.h);
  }

  // the words over the map. a: 0–1, how far the slide's text has come in (the video fades and lifts it)
  paint(g, s, k, a) {
    const F = FORMATS[this.format], u = F.w / 360, HH = F.h / u, U = (v) => v * u;
    const video = this.format === "9:16";
    g.save();
    // shade at the top and the bottom so the words read over any lens
    const top = g.createLinearGradient(0, 0, 0, U(HH * 0.34));
    top.addColorStop(0, "rgba(18,16,11,.94)"); top.addColorStop(0.6, "rgba(18,16,11,.72)"); top.addColorStop(1, "rgba(18,16,11,0)");
    g.fillStyle = top; g.fillRect(0, 0, F.w, U(HH * 0.34));
    const b0 = HH * (video ? 0.56 : 0.6), bot = g.createLinearGradient(0, U(b0), 0, F.h);
    bot.addColorStop(0, "rgba(18,16,11,0)"); bot.addColorStop(0.35, "rgba(18,16,11,.82)"); bot.addColorStop(1, "rgba(18,16,11,.96)");
    g.fillStyle = bot; g.fillRect(0, U(b0), F.w, F.h - U(b0));
    // brand row (always shown, not faded)
    const hex = (cx, cy, r, fill) => { g.beginPath(); for (let i = 0; i < 6; i++) { const t = (Math.PI / 3) * i + Math.PI / 6; g.lineTo(U(cx) + Math.cos(t) * U(r), U(cy) + Math.sin(t) * U(r)); } g.closePath(); g.fillStyle = fill; g.fill(); };
    const text = (str, x, y, font, fill, align = "left", max) => { g.font = font; g.fillStyle = fill; g.textAlign = align; g.fillText(str, U(x), U(y), max ? U(max) : undefined); };
    const font = (wt, px, fam = UIF) => `${wt} ${Math.round(U(px))}px ${fam}`;
    g.textBaseline = "alphabetic";
    // 단청 band along the top edge
    const band = ["#2f8a6c", "#2d5f8f", "#c2402b", "#e0b13a", "#f4ecd8"];
    band.forEach((c, i) => { g.fillStyle = c; g.fillRect((F.w / band.length) * i, 0, F.w / band.length + 1, U(2.2)); });
    hex(28, 30, 8, C.sealRing); hex(28, 30, 5, C.seal);
    text(SITE.name || "", 42, 35, font(700, 13, TITLE), C.pearl);
    text(host(), 336, 35, font(600, 11), C.pearlDim, "right", 150);
    // the slide's words, faded in
    const lift = (1 - a) * 10;
    g.globalAlpha = Math.max(0, Math.min(1, a));
    let y = 66 + lift;
    if (s.kicker) { text(s.kicker, 24, y, font(700, 13.5), C.nacre, "left", 312); y += 8; }
    const lines = this.wrap(g, String(s.title || ""), font(700, 30, TITLE), U(312)).slice(0, 3);
    let size = 30;
    if (lines.length > 2) size = 26;
    for (const ln of this.wrap(g, String(s.title || ""), font(700, size, TITLE), U(312)).slice(0, 3)) { y += size * 1.22; text(ln, 24, y, font(700, size, TITLE), C.pearl, "left", 312); }
    // bottom block, anchored above the platform's own buttons in the 9:16 video (Reels and Shorts cover the last ~18%)
    const foot = video ? HH - 118 : HH - 24;
    const bodyLines = String(s.body || "").split("\n").flatMap((p) => this.wrap(g, p, font(500, 14.5), U(312))).slice(0, 4);
    let by = foot - 30 - bodyLines.length * 21 + lift;
    if (s.big) { by -= 50; text(s.big, 24, by + 40, font(800, 40), YIELD_COLORS.gold, "left", 312); by += 50; }
    bodyLines.forEach((ln, i) => text(ln, 24, by + 16 + i * 21, font(500, 14.5), C.pearl, "left", 312));
    g.globalAlpha = 1;
    g.fillStyle = "rgba(242,234,216,.18)"; g.fillRect(U(24), U(foot - 16), U(312), Math.max(1, Math.round(u * 0.7)));
    text(s.credit ? `자료: ${s.credit}` : "자료: 공공데이터", 24, foot, font(400, 10.5), C.pearlDim, "left", 268);
    text(`${k + 1} / ${this.slides.length}`, 336, foot, font(600, 10.5), C.pearlDim, "right");
    g.restore();
  }
  wrap(g, str, font, maxW) {
    g.font = font;
    const out = [];
    for (const para of str.split("\n")) {
      let line = "";
      for (const ch of para.split(/(\s+)/)) {
        const t = line + ch;
        if (line && g.measureText(t).width > maxW) { out.push(line.trim()); line = ch.trimStart(); } else line = t;
        while (g.measureText(line).width > maxW && line.length > 1) { // a long word without spaces: break by letters
          let k = line.length - 1; while (k > 1 && g.measureText(line.slice(0, k)).width > maxW) k--;
          out.push(line.slice(0, k)); line = line.slice(k);
        }
      }
      out.push(line.trim());
    }
    return out.filter((l, i) => l || i < out.length - 1);
  }

  async fonts() { try { await Promise.all([document.fonts.load(`700 30px ${TITLE}`), document.fonts.load(`700 30px ${UIF}`), document.fonts.load(`800 30px ${UIF}`)]); } catch { /* system fonts */ } }

  async previewAll() {
    await this.fonts();
    const box = this.el.querySelector(".st-thumbs"); box.innerHTML = "";
    for (let k = 0; k < this.slides.length; k++) {
      this.status(`카드 ${k + 1} / ${this.slides.length} 그리는 중`);
      const c = await this.snapshot(k);
      const b = document.createElement("button"); b.type = "button"; b.title = `${k + 1}번 카드 PNG로 저장`;
      const img = new Image(); img.src = c.toDataURL("image/jpeg", 0.8); img.alt = `${k + 1}번 카드`;
      b.append(img); b.onclick = () => downloadCanvas(c, this.fileName(k, "png"));
      box.append(b);
    }
    this.status(`카드 ${this.slides.length}장. 한 장을 누르면 그 카드만 PNG로 저장된다.`);
    this.show(this.cur || 0);
  }
  fileName(k, ext) { const d = new Date(), ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`; return `kankan-${ymd}-${this.format.replace(":", "x")}${k == null ? "" : "-" + String(k + 1).padStart(2, "0")}.${ext}`; }

  async saveZip() {
    await this.fonts();
    const files = [];
    for (let k = 0; k < this.slides.length; k++) {
      this.status(`카드 ${k + 1} / ${this.slides.length} 그리는 중`);
      const c = await this.snapshot(k);
      const blob = await new Promise((r) => c.toBlob(r, "image/png"));
      files.push({ name: this.fileName(k, "png"), data: new Uint8Array(await blob.arrayBuffer()) });
    }
    const caption = this.captionText();
    files.push({ name: "caption.txt", data: new TextEncoder().encode(caption) });
    const zip = new Blob([makeZip(files)], { type: "application/zip" });
    saveBlob(zip, this.fileName(null, "zip"));
    this.status(`카드 ${this.slides.length}장과 게시글 초안(caption.txt)을 zip으로 저장했다.`);
    this.show(this.cur || 0);
    return { files: files.map((f) => f.name), bytes: zip.size };
  }
  // a post text to paste under the carousel or the video
  captionText() {
    const S = this.slides, first = S[0];
    const lines = [String(first.title).replace(/\n/g, " "), "", ...S.slice(1, -1).map((s) => `· ${s.kicker ? s.kicker + " — " : ""}${String(s.title).replace(/\n/g, " ")}${s.big ? ` (${s.big})` : ""}`), "",
      `직접 찾아보기: ${SITE.base_url || location.origin}`, `자료: ${[...new Set(S.map((s) => s.credit).filter(Boolean))].join(", ") || "공공데이터"}`, "", "#칸칸대한민국 #지도 #공공데이터 #우리동네"];
    return lines.join("\n");
  }

  // ---- the video: fly from stop to stop, hold, fade the words in ----
  // Frame by frame where the browser has WebCodecs (Chrome, Edge, Safari 17+): every frame is drawn at its exact time
  // and encoded to H.264 in an MP4, however long the map takes to draw, so the motion is smooth on any computer.
  // Elsewhere it falls back to recording the canvas in real time (MediaRecorder), which drops frames on a slow machine.
  timeline() {
    const hold = this.secPerSlide, fly = this.flySec, segs = [];
    let t = 0;
    this.slides.forEach((s, k) => { const f = k ? fly : fly * 0.8, d = f + hold; segs.push({ k, t0: t, fly: f, dur: d }); t += d; });
    return { segs, total: t };
  }
  async prepare() {
    const S = this.slides;
    for (let k = 0; k < S.length; k++) { this.status(`준비 ${k + 1} / ${S.length}`); await this.applyLens(S[k]); } // every lens's tiles before the take
    this.cams = S.map((s) => this.camFor(s));
    const c0 = this.cams[0];
    this.cam0 = { ...c0, s: c0.s * 0.72, x: c0.cx - (c0.cx - c0.x) / 0.72, y: c0.cy - (c0.cy - c0.y) / 0.72 }; // the opening settles in from a little wider
  }
  // draws the frame at time t (seconds) into g; switches the lens when a new stop begins
  async frameAt(g, t, tl) {
    const S = this.slides, seg = tl.segs.find((x) => t < x.t0 + x.dur) || tl.segs.at(-1), k = seg.k, lt = t - seg.t0;
    if (this.onStop !== k) { this.onStop = k; await this.applyLens(S[k]); }
    this.setCam(flyCam(k ? this.cams[k - 1] : this.cam0, this.cams[k], Math.min(1, lt / seg.fly)));
    this.app.bench();
    this.paintMap(g, S[k]);
    const inT = (lt - seg.fly * 0.55) / 0.45, outT = (seg.dur - lt) / 0.3; // words come in near the end of the flight, leave just before the next
    this.paint(g, S[k], k, Math.max(0, Math.min(1, inT, k === S.length - 1 ? 1 : outT)));
  }
  async record({ save = true, fps = 30 } = {}) {
    await this.fonts();
    const F = FORMATS[this.format];
    await this.prepare();
    const out = document.createElement("canvas"); out.width = F.w; out.height = F.h;
    const g = out.getContext("2d", { willReadFrequently: false });
    const tl = this.timeline(), ov = document.getElementById("studio-overlay");
    if (ov) ov.hidden = true; // the take shows its own words
    this.onStop = -1;
    let res;
    try {
      res = (await this.encodeMp4(out, g, tl, fps)) || (await this.recordRealtime(out, g, tl));
    } finally { if (ov) ov.hidden = false; }
    if (save) saveBlob(res.blob, this.fileName(null, res.ext));
    this.status(`영상 ${tl.total.toFixed(1)}초, ${res.ext.toUpperCase()} ${(res.blob.size / 1e6).toFixed(1)}MB${res.ext === "webm" ? " (인스타·유튜브 업로드는 MP4가 편하다: 크롬 최신판을 권장)" : ""}`);
    this.show(this.cur || 0);
    return { type: res.blob.type, bytes: res.blob.size, ext: res.ext, seconds: tl.total, exact: res.exact };
  }
  async encodeMp4(out, g, tl, fps) {
    if (!window.VideoEncoder || !window.VideoFrame) return null;
    const F = FORMATS[this.format];
    const cfg = { codec: "avc1.640028", width: F.w, height: F.h, bitrate: 12_000_000, framerate: fps, avc: { format: "avc" } };
    let ok = false;
    try { ok = (await VideoEncoder.isConfigSupported(cfg)).supported; } catch { ok = false; }
    if (!ok) { cfg.codec = "avc1.42E028"; try { ok = (await VideoEncoder.isConfigSupported(cfg)).supported; } catch { ok = false; } }
    if (!ok) return null;
    const { Muxer, ArrayBufferTarget } = await import("./vendor/mp4-muxer.mjs");
    const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: "avc", width: F.w, height: F.h, frameRate: fps }, fastStart: "in-memory" });
    let fail = null;
    const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => (fail = e) });
    enc.configure(cfg);
    const n = Math.round(tl.total * fps);
    for (let i = 0; i < n; i++) {
      if (fail) throw fail;
      await this.frameAt(g, i / fps, tl);
      const vf = new VideoFrame(out, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      enc.encode(vf, { keyFrame: i % (fps * 2) === 0 });
      vf.close();
      if (i % 10 === 0) { this.status(`영상 만드는 중 ${Math.round((i / n) * 100)}%`); await frame(); }
      while (enc.encodeQueueSize > 4) await sleep(5);
    }
    await enc.flush(); enc.close();
    if (fail) throw fail;
    muxer.finalize();
    return { blob: new Blob([muxer.target.buffer], { type: "video/mp4" }), ext: "mp4", exact: true };
  }
  async recordRealtime(out, g, tl) {
    if (!window.MediaRecorder) throw new Error("이 브라우저는 영상 만들기를 지원하지 않는다 (크롬 권장)");
    const M = ["video/mp4;codecs=avc1.42E028", "video/mp4", "video/webm;codecs=vp9", "video/webm"];
    const mime = M.find((m) => MediaRecorder.isTypeSupported?.(m)) || "";
    const stream = out.captureStream(30), rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: 10_000_000 });
    const chunks = []; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const done = new Promise((r) => (rec.onstop = r));
    await this.frameAt(g, 0, tl);
    rec.start(250);
    const t0 = performance.now();
    for (let t = 0; t < tl.total; t = (performance.now() - t0) / 1000) { await this.frameAt(g, t, tl); this.status(`녹화 중 ${Math.round((t / tl.total) * 100)}%`); await frame(); }
    rec.stop(); await done;
    stream.getTracks().forEach((t) => t.stop());
    const type = (mime || "video/webm").split(";")[0];
    return { blob: new Blob(chunks, { type }), ext: type.includes("mp4") ? "mp4" : "webm", exact: false };
  }
}

// a camera between two stops: the centre eases across while the zoom dips out and back in (wider for longer hops)
export function flyCam(a, b, f, cur) {
  const e = f < 0.5 ? 4 * f ** 3 : 1 - (-2 * f + 2) ** 3 / 2;
  const cv = document.getElementById("map"), vw = cv.clientWidth, vh = cv.clientHeight;
  const ax = a.x + vw / 2 / a.s, ay = a.y + vh / 2 / a.s, bx = b.x + vw / 2 / b.s, by = b.y + vh / 2 / b.s; // screen centres in world units
  const dist = Math.hypot(bx - ax, by - ay), span = vw / Math.min(a.s, b.s);
  const dip = Math.min(1.2, (dist / span) * 0.9); // in log-zoom units
  const ls = Math.log(a.s) + (Math.log(b.s) - Math.log(a.s)) * e - dip * Math.sin(Math.PI * e);
  const s = Math.exp(ls), x = ax + (bx - ax) * e, y = ay + (by - ay) * e;
  return { s, x: x - vw / 2 / s, y: y - vh / 2 / s };
}

function saveBlob(blob, file) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = file;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// ---- a stored (uncompressed) zip: PNGs are compressed already ----------------------------------------------------
let CRC;
function crc32(d) {
  if (!CRC) { CRC = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
  let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
export function makeZip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let off = 0;
  const d = new Date(), dosT = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosD = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data), n = f.data.length;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, dosT, true); h.setUint16(12, dosD, true); h.setUint32(14, crc, true); h.setUint32(18, n, true); h.setUint32(22, n, true);
    h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), name, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, dosT, true); c.setUint16(14, dosD, true); c.setUint32(16, crc, true); c.setUint32(20, n, true); c.setUint32(24, n, true);
    c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + n;
  }
  const size = central.reduce((s, p) => s + p.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)]);
}
