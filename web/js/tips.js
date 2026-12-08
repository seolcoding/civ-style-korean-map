// The map's tooltip: where it sits, and the markup for a badge, a metro banner and a tile's detail (Shift).
import { fmt, fmtKo } from "./numbers.js";
import { shieldTip } from "./roadsigns.js";
import { POWER, FAC } from "./overlays.js";

// the tip sits diagonally off the pointer and flips at the edges, so it never covers the tile it describes;
// size() gives the map's [width, height], the default right and bottom edge (a panel may leave less free)
export function makeTip(tip, size) {
  return {
    place(x, y, right = size()[0], bottom = size()[1]) {
      tip.hidden = false;
      const w = tip.offsetWidth, h = tip.offsetHeight, gap = 18;
      let left = x + gap, top = y + gap;
      if (left + w > right - 8) left = x - gap - w;
      if (top + h > bottom - 8) top = y - gap - h;
      tip.style.left = Math.max(8, left) + "px";
      tip.style.top = Math.max(8, top) + "px";
    },
    hide() { tip.hidden = true; },
  };
}

// a badge on the map: a group of universities, something logos.js knows (parks, heritage, logos), a wonder, a facility
export function iconTipHtml(h, LG) {
  if (h.unis) return `<div class="t-head">대학 ${h.unis.length}곳</div><div class="t-sub">${h.unis.slice(0, 8).map((f) => f.name).join(" · ")}${h.unis.length > 8 ? " 외" : ""}</div><div class="t-sub">확대하면 하나씩 보인다</div>`;
  if (h.shield) return shieldTip(h.shield);
  const lgTip = LG.tip(h);
  if (lgTip) return lgTip;
  if (h.wonder) {
    const w = h.wonder;
    return `<div class="t-head">${w.name}</div><div class="t-sub">유네스코 세계유산 ${w.year}</div><div style="margin-top:4px">${w.blurb}</div><div class="t-sub" style="margin-top:4px">표시 위치: ${w.anchor}</div><div class="t-sub" style="margin-top:4px">눌러서 3D 모형 보기</div>`;
  }
  const f = h.f;
  const [, , label] = f.kind === "power" ? POWER[f.source] || POWER.other : FAC[f.kind];
  const extra = f.kind === "power" ? `<div class="row"><span>${label} 발전소</span><b>${f.mw ? fmt(f.mw) + " MW" : "용량 미상"}</b></div>` : f.iata ? `<div class="t-sub">${f.iata}</div>` : "";
  return `${f.kind === "university" ? LG.univTipLogo(f.name) : ""}<div class="t-head">${f.name}</div><div class="t-sub">${f.kind === "power" ? "발전소" : label}</div>${extra}`;
}

// a metro's banner when zoomed out ("서울": its 자치구 share one banner)
export const metroTipHtml = (m, act = "눌러서 확대") => `<div class="t-head">${m.name}</div><div class="row"><span>인구</span><b>${fmt(m.population)}명</b></div><div class="t-sub">자치구 ${m.members.length}곳 · ${act}</div>`;

// Shift over a tile: its terrain (kind), height, people, river, park, climate, heritage, age and yields. loading: some of
// its arrays are still on their way.
export function cellDetailHtml(i, { W, LY, ICON, kind, loading }) {
  const park = W.park?.[i] >= 0 ? LY.parks[W.park[i]] : null, yl = W.yields || {};
  return `<div class="t-more">
    <div class="row"><span>지형</span><span>${kind}</span></div>
    <div class="row"><span>고도</span><span>${fmt(W.elev[i])} m${W.elev_max ? ` (최고 ${fmt(W.elev_max[i])} m)` : ""}</span></div>
    <div class="row"><span>인구</span><span>${fmt(W.pop[i])}명 · ${fmt(W.pop[i] / W.hex_km2)}/km²</span></div>
    ${W.river?.[i] ? `<div class="row"><span>하천</span><span>${W.river[i] === 2 ? "큰 강" : "강"}이 지난다</span></div>` : ""}
    ${park ? `<div class="row"><span>보호구역</span><span>${park.name}${park.visitors ? ` · 연 ${fmtKo(park.visitors)}명` : ""}</span></div>` : ""}
    ${W.temp && W.temp[i] != null ? `<div class="row"><span>기후</span><span>${W.temp[i].toFixed(1)}℃${W.precip ? ` · ${fmt(W.precip[i])} mm` : ""}</span></div>` : ""}
    ${W.heritage?.[i] ? `<div class="row"><span>국가유산</span><span>${W.heritage[i]}건${W.national_treasure?.[i] ? ` (국보 ${W.national_treasure[i]})` : ""}</span></div>` : ""}
    ${W.median_age && W.median_age[i] != null ? `<div class="row"><span>중위연령</span><span>${W.median_age[i].toFixed(1)}세</span></div>` : ""}
    ${["food", "production", "gold", "science", "culture"].every((k) => yl[k]) ? `<div class="row yl">${["food", "production", "gold", "science", "culture"].map((k) => `<span>${ICON[k]} ${fmtKo(yl[k][i])}</span>`).join("")}</div>` : ""}
    ${loading ? `<div class="t-sub" role="status">칸 정보를 더 불러오는 중…</div>` : ""}</div>`;
}
