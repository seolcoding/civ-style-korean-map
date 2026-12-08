// 더 높을까: a two-city guessing game in the manner of "The Higher Lower Game" and daily geography games (Worldle,
// GeoGuessr's duels). Each round names a figure and two 시군구; the player picks the one with the larger value. A
// right answer keeps the streak going and the next pair is a little closer; a wrong one ends the run, which can be
// shared as a line of text with a link. Everything comes from cities.json, so it works before the deferred data.
import { lucide } from "./icons.js";
import { fmt } from "./numbers.js";
import { toast } from "./toast.js";

const pct = (v) => (v * 100).toFixed(1) + "%";
// [id, the question's subject, value of a city, format]
export const METRICS = [
  ["population", "인구", (c) => c.population, (v) => fmt(v) + "명"],
  ["density", "인구밀도", (c) => c.density, (v) => fmt(v) + "명/km²"],
  ["median_age", "중위연령", (c) => c.median_age, (v) => v.toFixed(1) + "세"],
  ["old_share", "65세 이상 비율", (c) => c.old_share, pct],
  ["tfr", "합계출산율", (c) => c.tfr, (v) => v.toFixed(2) + "명"],
  ["pop_change", "10년 인구 증가율", (c) => c.pop_change_10y, (v) => (v > 0 ? "+" : "") + pct(v)],
  ["grdp_pc", "1인당 GRDP", (c) => c.grdp_per_capita_manwon, (v) => fmt(v) + "만원"],
  ["wage", "평균 급여", (c) => c.wage_avg_manwon, (v) => fmt(v) + "만원"],
  ["apt", "아파트 ㎡당 가격", (c) => c.apt_price_per_m2_manwon, (v) => fmt(v) + "만원"],
  ["foreign", "외국인 주민 비율", (c) => c.foreign_share, pct],
  ["doctors", "주민 천 명당 의사 수", (c) => c.doctors_per_1000, (v) => v.toFixed(2) + "명"],
  ["single_hh", "1인가구 비율", (c) => c.single_hh_share, pct],
];
const ok = (v) => v != null && Number.isFinite(v);
const MORE = new Set(["population", "doctors"]); // counted things are 많다, the rest 높다
const word = (m) => (MORE.has(m[0]) ? "많" : "높");
// 이/가, 은/는 after a Korean word: by whether its last syllable has a final consonant
const josa = (w, withCoda, without) => { const ch = String(w).trim().slice(-1).charCodeAt(0); return w + (ch >= 0xac00 && ch <= 0xd7a3 && (ch - 0xac00) % 28 ? withCoda : without); };
const BEST_KEY = "kankan.quiz.best";
const readBest = () => { try { return +localStorage.getItem(BEST_KEY) || 0; } catch { return 0; } };
const saveBest = (n) => { try { localStorage.setItem(BEST_KEY, String(n)); } catch { /* private window */ } };

// a round: a figure and two cities whose values differ by at least `gap` standard deviations (wide at first, then
// narrower as the streak grows). rnd is injectable so tests can fix the draw.
export function makeRound(cities, streak = 0, rnd = Math.random) {
  const usable = METRICS.map((m) => ({ m, have: cities.filter((c) => ok(m[2](c))) })).filter((x) => x.have.length >= 20);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const gap = Math.max(0.15, 1 - streak * 0.08);
  for (let tries = 0; tries < 200; tries++) {
    const { m, have } = pick(usable);
    const vs = have.map(m[2]), mean = vs.reduce((s, v) => s + v, 0) / vs.length;
    const sd = Math.sqrt(vs.reduce((s, v) => s + (v - mean) ** 2, 0) / vs.length) || 1;
    // the spread of a skewed figure (인구, 집값) is dominated by a few cities: compare ranks instead there
    const sorted = [...vs].sort((x, y) => x - y), rank = (v) => sorted.indexOf(v) / sorted.length;
    const a = pick(have), b = pick(have);
    const va = m[2](a), vb = m[2](b);
    if (a === b || va === vb) continue;
    if (Math.abs(va - vb) / sd < gap && Math.abs(rank(va) - rank(vb)) < gap / 2) continue;
    return { metric: m, a, b, answer: va > vb ? a : b };
  }
  return null;
}

export function initQuiz({ cities, provName, flyTo, site = {}, button }) { // site: site.json, read when sharing (it may land later)
  const dlg = document.createElement("dialog");
  dlg.id = "quiz-dialog"; dlg.className = "sheet"; dlg.setAttribute("aria-labelledby", "dlg-quiz-t");
  dlg.innerHTML = `<header class="dlg-head"><h2 id="dlg-quiz-t" tabindex="-1" autofocus>어느 쪽이 더 높을까</h2><form method="dialog"><button class="icon-btn" aria-label="닫기">${lucide("x", "currentColor", 18)}</button></form></header>
    <div class="dlg-body"><div class="qz-score" aria-live="polite"></div><div class="qz-stage"></div></div>`;
  document.body.append(dlg);
  const score = dlg.querySelector(".qz-score"), stage = dlg.querySelector(".qz-stage");
  let streak = 0, best = readBest(), round = null, done = false;

  const card = (c, i) => `<button type="button" class="qz-card" data-city="${c.id}" data-k="${i}"><b>${c.short || c.name}</b><small>${provName(c)}</small><span class="qz-val"></span></button>`;
  function paintScore() { score.innerHTML = `<span>연속 <b>${streak}</b></span><span class="muted">최고 ${best}</span>`; }
  function next() {
    round = makeRound(cities, streak);
    done = false;
    if (!round) { stage.innerHTML = `<p class="dlg-lede">문제를 만들 자료가 없다.</p>`; return; }
    const [, label] = round.metric;
    dlg.dataset.metric = round.metric[0];
    stage.innerHTML = `<p class="qz-q"><b>${josa(label, "이", "가").slice(0, label.length)}</b>${josa(label, "이", "가").slice(label.length)} 더 ${word(round.metric)}은 곳은?</p><div class="qz-pair">${card(round.a, 0)}<span class="qz-vs">vs</span>${card(round.b, 1)}</div><div class="qz-after"></div>`;
    paintScore();
    stage.querySelector(".qz-card")?.focus();
  }
  function answer(c) {
    if (done || !round) return;
    done = true;
    const [, label, val, f] = round.metric, right = c === round.answer;
    for (const el of stage.querySelectorAll(".qz-card")) {
      const city = el.dataset.city === String(round.a.id) ? round.a : round.b;
      el.querySelector(".qz-val").textContent = f(val(city));
      el.classList.add(city === round.answer ? "win" : "lose");
      if (city === c) el.classList.add("picked");
      el.setAttribute("aria-disabled", "true");
    }
    const after = stage.querySelector(".qz-after");
    const look = `<button type="button" class="ghost" data-look="${round.answer.id}">${lucide("map")}지도에서 ${round.answer.short || round.answer.name} 보기</button>`;
    if (right) {
      streak++;
      if (streak > best) { best = streak; saveBest(best); }
      after.innerHTML = `<p class="qz-res ok">맞았다! ${josa(label, "은", "는")} ${josa(round.answer.short || round.answer.name, "이", "가")} 더 ${word(round.metric)}다.</p><div class="qz-acts"><button type="button" class="primary" data-next>${lucide("arrow-right")}다음 문제</button>${look}</div>`;
    } else {
      after.innerHTML = `<p class="qz-res no">${streak ? `아쉽다. ${streak}문제 연속으로 맞혔다.` : "아쉽다. 첫 문제부터 다시 해 보자."}</p><div class="qz-acts"><button type="button" class="primary" data-again>${lucide("rotate-ccw")}다시 하기</button>${streak ? `<button type="button" class="ghost" data-share>${lucide("share-2")}기록 공유</button>` : ""}${look}</div>`;
      dlg.dataset.last = String(streak);
      streak = 0;
    }
    paintScore();
    after.querySelector(".primary")?.focus();
  }
  async function share() {
    const n = +(dlg.dataset.last || 0);
    const title = site.name || document.title;
    const text = `${title} 도시 맞히기: ${n}문제 연속 정답! 우리 동네는 얼마나 알고 있을까?`;
    const url = `${site.base_url || location.origin + location.pathname}#quiz`;
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      try { await navigator.share({ title, text, url }); return; } catch (err) { if (err?.name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(`${text} ${url}`); toast("기록과 링크를 복사했어요"); } catch { toast("복사하지 못했어요"); }
  }
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg) { dlg.close(); return; }
    const c = e.target.closest(".qz-card");
    if (c) { answer(c.dataset.city === String(round.a.id) ? round.a : round.b); return; }
    if (e.target.closest("[data-next]")) { next(); return; }
    if (e.target.closest("[data-again]")) { next(); return; }
    if (e.target.closest("[data-share]")) { share(); return; }
    const look = e.target.closest("[data-look]");
    if (look) { dlg.close(); flyTo(cities.find((x) => String(x.id) === look.dataset.look)); }
  });
  dlg.addEventListener("keydown", (e) => { // ← → pick a side, as on a game pad
    if (done || !round || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); answer(e.key === "ArrowLeft" ? round.a : round.b); }
  });
  function open() { if (!dlg.open) { if (!round || done) next(); dlg.showModal(); } }
  button?.addEventListener("click", open);
  return { open, dialog: dlg };
}
