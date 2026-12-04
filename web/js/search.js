import { fmtKo } from "./numbers.js";
// City name matching: plain substrings and Korean initial consonants (초성), e.g. "ㅈㄹㄱ" → 종로구,
// "ㅅㅇㄱㄴ" → 서울 강남구, and mixes such as "강ㄴ". Spaces are ignored on both sides.
const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
export const chosung = (s) => [...s].map((ch) => { const c = ch.charCodeAt(0) - 0xac00; return c >= 0 && c <= 11171 ? CHO[Math.floor(c / 588)] : ch; }).join("");

// Returns a function name → position of the first match (0 = the name starts with the query), or -1.
export function matcher(query) {
  const q = [...String(query || "").replace(/\s+/g, "").toLowerCase()];
  if (!q.length) return () => 0;
  const jamo = q.map((ch) => CHO.includes(ch));
  return (name) => {
    const n = [...String(name || "").replace(/\s+/g, "").toLowerCase()];
    const nc = jamo.some(Boolean) ? n.map((ch) => chosung(ch)) : n;
    outer: for (let s = 0; s + q.length <= n.length; s++) {
      for (let k = 0; k < q.length; k++) if ((jamo[k] ? nc[s + k] : n[s + k]) !== q[k]) continue outer;
      return s;
    }
    return -1;
  };
}

// Cities matching the query, best first: names (or 구 names) that start with it, then by population.
export function searchCities(cities, query, limit = 10) {
  const m = matcher(query);
  const out = [];
  for (const c of cities) {
    let best = -1;
    for (const name of [c.short, c.name, ...(c.districts || []).map((d) => d.name)]) {
      const p = name ? m(name) : -1;
      if (p >= 0 && (best < 0 || p < best)) best = p;
    }
    if (best >= 0) out.push([best === 0 ? 0 : 1, c]);
  }
  return out.sort((a, b) => a[0] - b[0] || b[1].population - a[1].population).slice(0, limit).map((x) => x[1]);
}

// 행정동 by name (two characters or more), names that start with the query first, then by population
export function searchDongs(dongs, query, limit = 6) {
  if ([...String(query || "").replace(/\s+/g, "")].length < 2) return [];
  const m = matcher(query), out = [];
  for (let k = 0; k < dongs.length; k++) { const p = m(dongs[k].name); if (p >= 0) out.push([p === 0 ? 0 : 1, k]); }
  return out.sort((a, b) => a[0] - b[0] || (dongs[b[1]].pop || 0) - (dongs[a[1]].pop || 0)).slice(0, limit).map((x) => x[1]);
}

// The search box. Typing finds 시군구 and 행정동 by name. An empty box browses instead, in the same list: the 16 시도,
// then a 시도's 시군구, then a 시군구's 행정동. A row is { prov } / { drill: city } (a level down), { back } (a level
// up), { open: province } / city object / { dong } (go there and close the list).
// dongs() gives { DONGS, dongsOf } once dongs.json is in (loadDongs() asks for it); go({ province | city | dong }).
export function initSearchBox({ input, list, cities, provinces, provById, cityByIdx, dongs, loadDongs, go, extras = () => [] }) {
  let results = [], sel = 0, browse = null; // browse: null (시도) | { prov } | { city }
  const morePeople = (a, b) => b.population - a.population;
  function browseRows() {
    if (browse?.prov) {
      const p = browse.prov;
      return [{ back: null, label: "시도 전체" }, { open: p }, ...cities.filter((c) => c.province === p.id).sort(morePeople).map((c) => ({ drill: c }))];
    }
    if (browse?.city) {
      const c = browse.city, p = provById[c.province];
      const { DONGS, dongsOf } = dongs();
      return [{ back: { prov: p }, label: p.name }, c, ...(dongsOf?.[c.id] || []).map((k) => ({ dong: k })).sort((x, y) => (DONGS[y.dong].pop || 0) - (DONGS[x.dong].pop || 0))];
    }
    return [...extras(), ...[...provinces].sort(morePeople).map((q) => ({ prov: q }))]; // (extras: 우리 동네, 내 위치로)
  }
  const row = (k, name, note, cls = "") => `<li role="option" id="sr-${k}" aria-selected="${k === sel}" data-k="${k}"${cls ? ` class="${cls}"` : ""}><span>${name}</span><span class="muted">${note}</span></li>`;
  function renderResults() {
    input.setAttribute("aria-expanded", String(results.length > 0));
    if (results[sel]) input.setAttribute("aria-activedescendant", "sr-" + sel); else input.removeAttribute("aria-activedescendant");
    const empty = !input.value.trim(), { DONGS } = dongs();
    list.innerHTML = results.map((r, k) => {
      if (r.home) return row(k, `${r.icon || ""}우리 동네 · ${r.home.name}`, "기억해 둔 곳", "sr-home");
      if (r.locate) return row(k, `${r.icon || ""}내 위치로`, "위치 권한 필요", "sr-home");
      if (r.prov) return row(k, r.prov.name, `${r.prov.cities.length}곳 ›`, "sr-drill");
      if (r.back !== undefined) return row(k, `‹ ${r.label}`, "", "sr-back");
      if (r.open) return row(k, `${r.open.name} 전체`, "시도 보기");
      if (r.drill) return row(k, r.drill.name, `${fmtKo(r.drill.population)} ›`, "sr-drill");
      if (r.dong != null) return row(k, empty ? DONGS[r.dong].name : `${DONGS[r.dong].name} · ${cityByIdx[DONGS[r.dong].city]?.name || ""}`, `동 · ${fmtKo(DONGS[r.dong].pop)}`);
      return row(k, empty ? `${r.name} 전체` : r.name, empty ? "시군구 보기" : `${provById[r.province].short} · ${fmtKo(r.population)}`);
    }).join("");
    list.classList.toggle("open", results.length > 0);
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }
  const showBrowse = () => { results = browseRows(); sel = browse ? 1 : 0; renderResults(); };
  // first visit: the search box is marked as the way in until it is used once
  const INVITE_KEY = "kan.search.used";
  try { if (!localStorage.getItem(INVITE_KEY)) input.parentElement.classList.add("invite"); } catch { /* private mode */ }
  input.addEventListener("focus", () => { input.parentElement.classList.remove("invite"); try { localStorage.setItem(INVITE_KEY, "1"); } catch { /* ignore */ } }, { once: true });
  input.addEventListener("focus", () => { if (!input.value.trim()) showBrowse(); });
  let closes = 0; // counts close(), so a late dongs.json does not reopen a list that was closed meanwhile
  input.addEventListener("input", () => {
    const q = input.value.trim();
    if (!q) { showBrowse(); return; }
    // cities first, then 행정동 (once dongs.json is in; it is asked for when the box is first used)
    const find = () => { const { DONGS } = dongs(); const cs = searchCities(cities, q, DONGS ? 7 : 10); return DONGS ? [...cs, ...searchDongs(DONGS, q).filter((k) => cityByIdx[DONGS[k].city]).map((k) => ({ dong: k }))] : cs; };
    results = find();
    sel = 0; renderResults();
    // (not after the list was closed: an Enter, a pick or Esc before dongs.json arrives closes it for good)
    const shut = closes;
    if (!dongs().DONGS) loadDongs().then(() => { if (dongs().DONGS && input.value.trim() === q && closes === shut) { results = find(); sel = Math.min(sel, results.length - 1); renderResults(); } });
  });
  const close = () => { closes++; results = []; renderResults(); };
  // a row that moves within the list keeps it open; one that goes somewhere closes it (and returns true)
  function pickResult(r) {
    if (r.prov || r.drill || r.back !== undefined) {
      browse = r.prov ? { prov: r.prov } : r.drill ? { city: r.drill } : r.back;
      showBrowse();
      if (browse?.city && !dongs().DONGS) { const c = browse.city; loadDongs().then(() => { if (browse?.city === c && !input.value.trim()) showBrowse(); }); }
      input.focus({ preventScroll: true });
      return false;
    }
    go(r.home ? { home: r.home } : r.locate ? { locate: true } : r.open ? { province: r.open } : r.dong != null ? { dong: r.dong } : { city: r });
    browse = null;
    return true;
  }
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { sel = Math.min(results.length - 1, sel + 1); renderResults(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { sel = Math.max(0, sel - 1); renderResults(); e.preventDefault(); }
    else if (e.key === "Enter" && results[sel]) { if (pickResult(results[sel])) { close(); input.blur(); } }
    else if (e.key === "Backspace" && !input.value && browse) { pickResult({ back: browse.city ? { prov: provById[browse.city.province] } : null }); e.preventDefault(); }
    else if (e.key === "Escape") { close(); input.blur(); }
  });
  // (pointerdown keeps the focus in the box while a row is pressed)
  list.addEventListener("pointerdown", (e) => { if (e.target.closest("li")) e.preventDefault(); });
  list.addEventListener("click", (e) => { const li = e.target.closest("li"); if (li && pickResult(results[+li.dataset.k])) close(); });
  document.addEventListener("pointerdown", (e) => { if (results.length && !e.target.closest(".search")) close(); });
}
