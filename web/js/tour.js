// 틀어 두기: the map plays by itself. Two programmes share one player:
//   드라이브 — the camera drives from place to place (a 세계유산, a landmark, a town that stands out in some way) and
//              stops at each for a few seconds with "이런 곳 어떠세요?" and one line about it.
//   이야기   — one topic told in five or six steps (전국 → 1위 → 2·3위 → 몰린 곳 → 가장 적은 곳 → 우리 동네는?), then the
//              next topic, and so on.
// Everything is picked by fixed rules from the data already loaded (no model, no network), so the same data tells
// the same stories. A hand on the map pauses the player; Esc or ✕ stops it and leaves the map where it is.
// A link can start it: ?play=drive, ?play=story, ?play=story:chicken
import { fmt } from "./numbers.js";
import { neutral } from "./words.js";

// topics for 이야기 (and the facts 드라이브 tells about a town): the city field, a title, and how to say the figure
export const TOPICS = [
  { key: "chicken_per10k", id: "chicken", title: "치킨집이 많은 동네", what: "인구 1만 명당 치킨집", unit: "곳", dp: 1 },
  { key: "cafe_per10k", id: "cafe", title: "카페가 많은 동네", what: "인구 1만 명당 카페", unit: "곳", dp: 1 },
  { key: "karaoke_per10k", id: "karaoke", title: "노래방이 많은 동네", what: "인구 1만 명당 노래방", unit: "곳", dp: 1 },
  { key: "pc_room_per10k", id: "pcroom", title: "PC방이 많은 동네", what: "인구 1만 명당 PC방", unit: "곳", dp: 1 },
  { key: "hagwon_per10k", id: "hagwon", title: "학원이 많은 동네", what: "인구 1만 명당 학원", unit: "곳", dp: 1 },
  { key: "pub_per10k", id: "pub", title: "술집이 많은 동네", what: "인구 1만 명당 술집", unit: "곳", dp: 1 },
  { key: "convenience_per10k", id: "convenience", title: "편의점이 많은 동네", what: "인구 1만 명당 편의점", unit: "곳", dp: 1 },
  { key: "tfr", id: "tfr", title: "아이가 많이 태어나는 곳", what: "합계출산율", unit: "명", dp: 2 },
  { key: "single_hh_share", id: "single", title: "혼자 사는 사람이 많은 곳", what: "1인가구 비율", pct: true },
  { key: "apt_price_per_m2_manwon", id: "apt", title: "아파트가 비싼 곳", what: "아파트 ㎡당 중위 실거래가", unit: "만원" },
  { key: "foreign_share", id: "foreign", title: "외국인 주민이 많은 곳", what: "외국인 주민 비율", pct: true },
  { key: "fishery_hh_share", id: "fishery", title: "바다로 먹고사는 마을", what: "어가 비율", pct: true },
  { key: "grdp_per_capita_manwon", id: "gdp", title: "1인당 GRDP가 높은 곳", what: "1인당 지역내총생산", unit: "만원" },
];
const WONDERS_ID = "wonders";
const STEP_MS = { intro: 7000, stop: 9000, short: 7000, outro: 6500 };

export function makeTour(api) {
  // api: { cities, lenses(), scenes(), landmarks(), wonders(), G, cam, metrics(), draw, setLens(id, unit), showLandmarks(),
  //        openCity(c), closeCity(), cityView, frameTarget(ids, pad), fitTarget(), cityAt(cell), provName(id),
  //        openWonder(w), quietly(fn), afterStep(), highlight(ids|null), lucide, reducedMotion(), onState(on) }
  const { cities, G, cam } = api;
  const byId = Object.fromEntries(cities.map((c) => [c.id, c]));
  const short = (c) => String(c.short || c.name).trim(), full = (c) => String(c.name).trim();
  let on = false, mode = null, steps = [], k = -1, more = null, paused = false, timer = 0, left = 0, t0 = 0, anim = 0, el = null;

  // ---- numbers ----
  const say = (T, v) => (T.pct ? `${(v * (v > 1.5 ? 1 : 100)).toFixed(1)}%` : `${fmt(v, T.dp ?? (Math.abs(v) < 10 ? 1 : 0))}${T.unit || ""}`);
  const ranked = (key) => cities.filter((c) => c[key] != null && Number.isFinite(c[key])).sort((a, b) => b[key] - a[key]);
  const median = (a) => { const s = a.map((x) => x).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
  const topics = () => TOPICS.filter((T) => ranked(T.key).length > 20 && api.lenses().some((l) => l.city === T.key));
  const lensOf = (T) => api.lenses().find((l) => l.city === T.key);
  // a town's strongest fact: the topic in which it ranks highest (top 3 only)
  const factCache = new Map();
  function factOf(c) {
    if (factCache.has(c.id)) return factCache.get(c.id);
    let best = null;
    for (const T of topics()) { if (T.id === "apt" || T.id === "gdp") continue; const r = ranked(T.key), i = r.indexOf(c); if (i >= 0 && i < 3 && (!best || i < best.i)) best = { T, i, v: c[T.key], n: r.length }; }
    factCache.set(c.id, best);
    return best;
  }

  // ---- camera: a drive between two views. The middle of the view moves in a straight line; the scale dips on long
  // hops so the way between shows, then comes in again ----
  const stopAnim = () => { if (anim) cancelAnimationFrame(anim); anim = 0; };
  function glide(to, ms = 2200) {
    stopAnim();
    return new Promise((done) => {
      if (api.reducedMotion()) { Object.assign(cam, to); api.draw(); done(); return; }
      const { vw, vh } = api.metrics(), from = { ...cam };
      const mid = (c) => [c.x + vw / 2 / c.s, c.y + vh / 2 / c.s], a = mid(from), b = mid(to);
      const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const low = Math.min(from.s, to.s, Math.max(0.5, Math.min(vw, vh) / (dist * 1.6 || 1))); // the hop fits the screen at the lowest point
      const T = Math.min(ms * 1.4, Math.max(900, ms * Math.min(1, 0.45 + dist / 120)));
      const start = performance.now();
      const step = (now) => {
        if (!on) { anim = 0; done(); return; }
        const t = Math.min(1, (now - start) / T), e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
        const s = t < 0.5 ? from.s * (low / from.s) ** Math.min(1, e * 2) : low * (to.s / low) ** Math.max(0, e * 2 - 1);
        cam.s = s; cam.x = a[0] + (b[0] - a[0]) * e - vw / 2 / s; cam.y = a[1] + (b[1] - a[1]) * e - vh / 2 / s;
        api.draw();
        if (t < 1) anim = requestAnimationFrame(step); else { anim = 0; done(); }
      };
      anim = requestAnimationFrame(step);
    });
  }
  const pointCam = (x, y, s) => { const { vw, vh, panelW, phone } = api.metrics(); return { s, x: x - (vw - panelW) / 2 / s, y: y - (phone ? vh * 0.34 : vh / 2) / s }; };
  const here = () => { const { vw, vh } = api.metrics(); return [cam.x + vw / 2 / cam.s, cam.y + vh / 2 / cam.s]; };

  // ---- what a step does on the map ----
  const leaveCity = () => api.quietly(() => { if (api.cityView.on) api.cityView.exit({ restore: false, quiet: true }); api.closeCity(); });
  async function visitCity(c, { view = true } = {}) {
    leaveCity();
    await glide(api.frameTarget([c.id], 2.2));
    if (!on || cur()?.city !== c) return;
    api.quietly(() => { api.openCity(c); if (view) api.cityView.enter(c); });
  }
  async function visitPoint(x, y, zoom = 34) {
    leaveCity();
    api.showLandmarks();
    await glide(pointCam(x, y, zoom * api.K));
  }
  async function showCities(ids) { leaveCity(); await glide(api.frameTarget(ids, 1.25)); }
  async function showAll() { leaveCity(); await glide(api.fitTarget()); }

  // ---- 이야기: one topic, six steps ----
  function story(T) {
    const L = lensOf(T), r = ranked(T.key);
    if (!L || r.length < 10) return [];
    const kick = `이야기 · ${T.title}`, a = r[0], b = r[1], c = r[2], z = r.at(-1), med = median(r.map((x) => x[T.key]));
    const sc = api.scenes().find((s) => s.state?.l === L.id);
    const top10 = r.slice(0, 10), byProv = {};
    for (const x of top10) byProv[x.province] = (byProv[x.province] || 0) + 1;
    const [pid, pn] = Object.entries(byProv).sort((x, y) => y[1] - x[1])[0];
    const lens = () => api.setLens(L.id, "c");
    const times = med > 0 ? a[T.key] / med : 0;
    const out = [
      { kicker: kick, title: T.title, text: sc ? sc.caption : `${T.what}로 ${r.length}개 시군구를 칠했다. 밝을수록 높다.`, dur: STEP_MS.intro, go: () => { lens(); return showAll(); } },
      { kicker: `${kick} · 1위`, title: full(a), city: a, text: `${T.what} ${say(T, a[T.key])}. ${times >= 1.3 ? `전국 중간값(${say(T, med)})의 ${times.toFixed(1)}배다.` : `전국 중간값은 ${say(T, med)}.`}${landmarkLine(a)}`, dur: STEP_MS.stop, go: () => { lens(); return visitCity(a); } },
      { kicker: `${kick} · 2위와 3위`, title: `${short(b)}, ${short(c)}`, text: `2위 ${full(b)} ${say(T, b[T.key])}, 3위 ${full(c)} ${say(T, c[T.key])}.`, dur: STEP_MS.short, go: () => { lens(); return showCities([b.id, c.id]); } },
    ];
    if (pn >= 3) out.push({ kicker: `${kick} · 몰린 곳`, title: `상위 10곳 중 ${pn}곳이 ${api.provName(pid)}`, text: `상위 10곳: ${top10.map(short).join(", ")}.`, dur: STEP_MS.short, go: () => { lens(); api.highlight(ids(top10)); return showCities(ids(top10)); } });
    out.push(
      { kicker: `${kick} · 가장 적은 곳`, title: full(z), city: z, text: `${T.what} ${say(T, z[T.key])}. 1위 ${short(a)}와 ${z[T.key] > 0 ? `${(a[T.key] / z[T.key]).toFixed(1)}배` : "큰"} 차이.`, dur: STEP_MS.stop, go: () => { lens(); return visitCity(z, { view: false }); } },
      { kicker: kick, title: "우리 동네는 몇 위일까?", text: "지도에서 동네를 누르면 순위가 나온다. 잠시 뒤 다음 이야기로 넘어간다.", dur: STEP_MS.outro, go: () => { lens(); return showAll(); } },
    );
    return out.map((s) => ({ ...s, title: neutral(s.title), text: neutral(s.text) }));
  }
  const ids = (list) => list.map((c) => c.id);
  function landmarkLine(c) {
    const lm = api.landmarks().filter((x) => x.city === c.id && x.tier <= 2).sort((x, y) => x.tier - y.tier)[0];
    return lm ? ` 들러 볼 곳: ${lm.name}.` : "";
  }
  function wonderStory() {
    const ws = [...api.wonders()].filter((w) => w.cell != null).sort((a, b) => a.year - b.year);
    if (ws.length < 3) return [];
    const kick = "이야기 · 세계유산 한 바퀴";
    return [
      { kicker: kick, title: `세계유산 ${ws.length}곳`, text: `${ws[0].year}년 ${ws[0].name}부터 ${ws.at(-1).year}년 ${ws.at(-1).name}까지, 등재된 순서대로 들른다.`, dur: STEP_MS.intro, go: () => { api.setLens("terrain"); return showAll(); } },
      ...ws.map((w, i) => ({ kicker: `${kick} · ${i + 1}/${ws.length}`, title: w.name, text: `${w.year}년 등재. ${w.blurb || ""}`, dur: STEP_MS.stop, wonder: w,
        go: () => { api.setLens("terrain"); return visitPoint(G.cx[w.cell], G.cy[w.cell], 30); } })),
    ];
  }
  function stories(first) {
    const list = topics().map((T) => T.id);
    if (api.wonders().length >= 3) list.push(WONDERS_ID);
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    if (first && list.includes(first)) list.splice(list.indexOf(first), 1), list.unshift(first);
    let n = 0;
    return () => { const id = list[n++ % list.length]; return id === WONDERS_ID ? wonderStory() : story(TOPICS.find((T) => T.id === id)); };
  }

  // ---- 드라이브: the next stop is near the last one (one of the closest few not seen yet), changing kind each time ----
  function drivePool() {
    const pool = [];
    for (const w of api.wonders()) if (w.cell != null) pool.push({ kind: "wonder", x: G.cx[w.cell], y: G.cy[w.cell], w });
    for (const lm of api.landmarks()) if (lm.tier <= 2 && lm.blurb) pool.push({ kind: "landmark", x: lm.x, y: lm.y, lm });
    for (const c of cities) { const f = factOf(c); if (f && c.centre != null) pool.push({ kind: "town", x: G.cx[c.centre], y: G.cy[c.centre], c, f }); }
    return pool;
  }
  function drive() {
    const pool = drivePool(), seen = new Set();
    let last = null;
    return () => {
      if (!pool.length) return [];
      if (seen.size >= pool.length) seen.clear();
      const [x0, y0] = last ? [last.x, last.y] : here();
      const near = pool.filter((p) => !seen.has(p) && (!last || p.kind !== last.kind || pool.every((q) => seen.has(q) || q.kind === last.kind)))
        .map((p) => [p, Math.hypot(p.x - x0, p.y - y0)]).filter(([, d]) => d > 3 || !last).sort((a, b) => a[1] - b[1]).slice(0, 4);
      const pick = (near.length ? near[Math.floor(Math.random() * near.length)][0] : pool.find((p) => !seen.has(p)));
      if (!pick) return [];
      seen.add(pick); last = pick;
      return [stopOf(pick)];
    };
  }
  function stopOf(p) {
    const ask = "이런 곳 어떠세요?";
    if (p.kind === "wonder") return { kicker: `${ask} · 세계유산`, title: p.w.name, text: `${p.w.year}년 유네스코 세계유산. ${p.w.blurb || ""}`, dur: STEP_MS.stop, wonder: p.w,
      go: () => { api.setLens("terrain"); return visitPoint(p.x, p.y, 30); } };
    if (p.kind === "landmark") {
      const c = byId[p.lm.city];
      return { kicker: `${ask} · ${c ? short(c) : "명소"}`, title: p.lm.name, text: neutral(p.lm.blurb), dur: STEP_MS.stop, go: () => { api.setLens("terrain"); return visitPoint(p.x, p.y, api.fxNear?.(p.x, p.y) ? 80 : 34); } }; // (closer where fx.js plays: 생선·꽃잎·불꽃)
    }
    const { c, f } = p;
    return { kicker: `${ask} · ${f.T.title}`, title: full(c), city: c, dur: STEP_MS.stop,
      text: neutral(`${f.T.what} ${say(f.T, f.v)}, 전국 ${f.n}곳 가운데 ${f.i + 1}위.${landmarkLine(c)}`), go: () => { api.setLens("terrain"); return visitCity(c); } };
  }

  // ---- the player ----
  const cur = () => steps[k];
  function build() {
    el = document.createElement("section");
    el.id = "tour"; el.hidden = true; el.setAttribute("aria-label", "틀어 두기");
    const L = api.lucide, b = (act, ico, label) => `<button type="button" class="icon-btn" data-tr="${act}" aria-label="${label}" title="${label}">${L(ico, "currentColor", 18)}</button>`;
    el.innerHTML = `<div class="tr-body" aria-live="polite"><div class="tr-kicker"></div><h3 class="tr-title"></h3><p class="tr-text"></p></div>
      <div class="tr-nav"><button type="button" class="tr-act" data-tr="act" hidden></button>${b("prev", "skip-back", "이전")}${b("pause", "pause", "잠시 멈춤")}${b("next", "skip-forward", "다음")}${b("stop", "x", "그만 보기 (Esc)")}</div>
      <div class="tr-bar" aria-hidden="true"><i></i></div>`;
    el.addEventListener("click", (e) => {
      const t = e.target.closest("[data-tr]")?.dataset.tr;
      if (t === "prev") go(k - 1); else if (t === "next") go(k + 1); else if (t === "stop") stop();
      else if (t === "pause") (paused ? resume() : pause());
      else if (t === "act") { const s = cur(); if (s?.wonder) { pause(); api.openWonder(s.wonder); } }
    });
    document.getElementById("stage").append(el);
  }
  function render() {
    const s = cur();
    if (!el || !s) return;
    el.querySelector(".tr-kicker").textContent = s.kicker;
    el.querySelector(".tr-title").textContent = s.title;
    el.querySelector(".tr-text").textContent = s.text;
    const act = el.querySelector(".tr-act");
    act.hidden = !s.wonder; if (s.wonder) act.innerHTML = `${api.lucide("box", "currentColor", 15)}3D로 보기`;
    el.querySelector('[data-tr="prev"]').disabled = k <= 0;
    renderPause();
  }
  function renderPause() {
    const p = el.querySelector('[data-tr="pause"]'), label = paused ? "계속 보기" : "잠시 멈춤";
    p.innerHTML = api.lucide(paused ? "play" : "pause", "currentColor", 18); p.setAttribute("aria-label", label); p.title = label;
    el.classList.toggle("paused", paused);
  }
  function bar(frac, ms) {
    const i = el.querySelector(".tr-bar i");
    i.style.transition = "none"; i.style.transform = `scaleX(${frac})`;
    if (ms > 0) { void i.offsetWidth; i.style.transition = `transform ${ms}ms linear`; i.style.transform = "scaleX(1)"; }
  }
  function arm(ms) { clearTimeout(timer); left = ms; t0 = performance.now(); const s = cur(); bar(1 - ms / (s?.dur || ms), ms); timer = setTimeout(() => go(k + 1), ms); }
  async function go(i) {
    if (!on) return;
    clearTimeout(timer);
    if (i < 0) return;
    while (i >= steps.length) { const add = more(); if (!add.length) { stop(); return; } steps.push(...add); if (steps.length > 200) { steps.splice(0, 100); i -= 100; } }
    k = i; paused = false;
    const s = cur();
    render(); bar(0, 0); api.highlight(null);
    try { await s.go(); } catch (err) { console.warn(err); }
    if (!on || cur() !== s) return;
    api.afterStep();
    if (!paused) arm(s.dur);
  }
  function pause() {
    if (!on || paused) return;
    paused = true; stopAnim(); clearTimeout(timer);
    left = Math.max(1500, left - (performance.now() - t0));
    const s = cur(); bar(1 - left / (s?.dur || left), 0);
    renderPause();
  }
  function resume() { if (!on || !paused) return; paused = false; renderPause(); arm(left || 4000); }
  function start(m, first) {
    if (!el) build();
    if (on) stop({ quiet: true });
    on = true; mode = m; steps = []; k = -1; paused = false;
    more = m === "drive" ? drive() : stories(first);
    el.hidden = false; el.dataset.mode = m;
    document.body.classList.add("touring");
    api.onState(true);
    go(0);
    el.querySelector('[data-tr="pause"]').focus({ preventScroll: true });
  }
  function stop({ quiet = false } = {}) {
    if (!on) return false;
    on = false; clearTimeout(timer); stopAnim();
    if (el) el.hidden = true;
    api.highlight(null);
    document.body.classList.remove("touring");
    if (!quiet) api.onState(false);
    return true;
  }
  // a hand on the map, a dialog or a hidden tab pauses; the player waits for 계속 보기
  api.canvas.addEventListener("pointerdown", () => pause());
  api.canvas.addEventListener("wheel", () => pause(), { passive: true });
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });

  return {
    start, stop, pause, resume,
    get on() { return on; }, get mode() { return mode; }, get paused() { return paused; }, get step() { return cur(); }, get index() { return k; },
    next: () => go(k + 1), prev: () => go(k - 1),
    stories: () => [...topics().map((T) => ({ id: T.id, title: T.title })), ...(api.wonders().length >= 3 ? [{ id: WONDERS_ID, title: "세계유산 한 바퀴" }] : [])],
  };
}
