// 행정동: the table (data/dongs.json) and, when the grid's per-tile index agrees with it, the tiles of each 동.
// Fetched on first use (load()); until then list, of and cells are null.
import { lucide } from "./icons.js";
import { fmtKo } from "./numbers.js";
import { UI } from "./palettes.js";

export function makeDongs({ W, landIdx, cityIds, fetchTable, fetchTiles }) {
  const D = { list: null, of: null, cells: null, tiles: false };
  let loading = null;
  D.load = () => (loading ||= Promise.all([fetchTable(), fetchTiles().catch(() => null)]).then(([d]) => {
    if (!Array.isArray(d) || !W.dong) return null;
    const cells = d.map(() => []), of = {};
    // the per-tile index must agree with the table: a tile's 동 belongs to the tile's city. If it does not (a stale
    // grid file), tile-level 동 features are switched off rather than shown wrong; the list and the search still work.
    let ok = 0, n = 0;
    for (let j = 0; j < landIdx.length; j += 7) { const i = landIdx[j], x = d[W.dong[i]]; n++; if (x && x.city === cityIds[W.owner[i]]) ok++; }
    const tiles = ok / n > 0.9;
    if (!tiles) console.warn(`dong index of the grid does not match dongs.json (${ok}/${n} sampled tiles agree): tile-level 동 features are off`);
    else for (const i of landIdx) { const k = W.dong[i]; if (k >= 0 && cells[k]) cells[k].push(i); }
    d.forEach((x, k) => (of[x.city] ||= []).push(k));
    Object.assign(D, { list: d, of, cells, tiles });
    return d;
  }));
  D.at = (i) => (D.list && D.tiles && W.dong[i] >= 0 ? D.list[W.dong[i]] : null);
  return D;
}

// the city panel's 동네 table: its 행정동 (ids), sorted by sort = [column, ±1], the open one (current) marked
export function dongTableHtml(ids, DONGS, { sort, current, tiles, band }) {
  const COLS = [["name", "동"], ["pop", "인구"], ["median_age", "중위연령"], ["old_share", "고령"], ["extinction_risk", "재생산 지표"], ["jobs", "일자리"]];
  const cell = (d, k) => { const v = d[k]; if (k === "name") return d.name; if (v == null || Number.isNaN(v)) return "–";
    return k === "old_share" ? (v * 100).toFixed(0) + "%" : k === "median_age" ? v.toFixed(1) : k === "extinction_risk" ? `${v.toFixed(2)} <small>${band(v)}</small>` : fmtKo(v); };
  const [sk, dir] = sort;
  const rows = [...ids].sort((a, b) => { const x = DONGS[a][sk], y = DONGS[b][sk]; return sk === "name" ? dir * String(x).localeCompare(String(y), "ko") : (x == null) - (y == null) || dir * ((x ?? 0) - (y ?? 0)); });
  return `<h3>${lucide("house", UI.nacre)} 동네 <small>행정동 ${ids.length}곳${tiles ? " · 줄을 누르면 그 동으로" : ""}</small></h3>
    <div class="dong-scroll"><table class="dongs"><thead><tr>${COLS.map(([k, t]) => `<th${k === sk ? ` aria-sort="${dir < 0 ? "descending" : "ascending"}"` : ""}><button type="button" data-sort="${k}">${t}</button></th>`).join("")}</tr></thead>
    <tbody>${rows.map((k) => `<tr data-dong="${k}"${current === k ? ' class="on"' : ""} tabindex="0">${COLS.map(([f]) => `<td>${cell(DONGS[k], f)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
    <p class="trs-note muted">일자리는 그 동에 있는 사업체 종사자 (SGIS 2024). 인구가 적은 동은 지표가 크게 움직인다.</p>`;
}
