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
