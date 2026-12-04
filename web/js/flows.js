// Trade routes: origin–destination flows drawn as curved arcs with moving caravans on an overlay canvas.
import { fmt, fmtKo } from "./numbers.js";
import { CARGO_COLORS, CARGO_KEY, FLOW_COLORS, UI } from "./palettes.js";

export function initFlows({ F, T, G, cities, getCam, getSize, getSelected }) {
  const overlay = document.getElementById("flow-layer");
  const ctx = overlay.getContext("2d");
  const byId = Object.fromEntries(cities.map((c) => [c.id, c]));
  const cityXY = (id) => { const c = byId[id]; return c ? [G.cx[c.centre], G.cy[c.centre]] : null; };
  const MODES = {};
  if (F?.commute) MODES.commute = { name: "통근 교역로", icon: "briefcase", color: FLOW_COLORS.commute, unit: "명", year: F.commute.year,
    note: `${F.commute.year} 인구총조사 통근·통학(12세 이상). 시·군 사이를 매일 오가는 사람. 점이 출근 방향으로 움직인다.`,
    flows: F.commute.flows.map(([a, b, v]) => ({ a: cityXY(a), b: cityXY(b), ca: a, cb: b, v })) };
  if (F?.migration) MODES.migration = { name: "인구 이동", icon: "arrow-right-left", color: FLOW_COLORS.migration, unit: "명", year: F.migration.year,
    note: `${F.migration.year}년 한 해 주민등록 전입 신고 기준, 다른 시·군으로 옮겨 간 사람.`,
    flows: F.migration.flows.map(([a, b, v]) => ({ a: cityXY(a), b: cityXY(b), ca: a, cb: b, v })) };
  if (F?.freight) MODES.freight = { name: "철도 화물", icon: "package", key: CARGO_KEY, unit: "t", year: F.freight.year,
    note: `${F.freight.year}년 한국철도공사 기종점별 화물 수송톤. 선의 색은 가장 많이 실은 화물이다.`,
    flows: F.freight.flows.map((f) => ({ a: f.a, b: f.b, ca: f.from_city, cb: f.to_city, v: f.tons, color: CARGO_COLORS[f.cargo] || CARGO_COLORS.일반기타, label: `${f.from}→${f.to}`, cargo: f.cargo, mix: f.mix })) };
  if (T?.flows?.length) {
    for (const mode of ["rail", "bus"]) {
      const fl = T.flows.filter((f) => f.mode === mode && f.x1 != null);
      if (!fl.length) continue;
      MODES[mode] = { name: mode === "rail" ? "철도 여객(SRT)" : "고속버스", icon: mode === "rail" ? "train-front" : "bus", color: FLOW_COLORS[mode], unit: "명", year: fl[0].year,
        note: mode === "rail" ? `SRT 역간 이용 인원(${fl[0].period || fl[0].year}). 원은 역별 연간 승차 인원(코레일+SRT, ${T.stations?.[0]?.year || ""}). KTX 역간 자료와 고속버스 노선 자료는 공개된 것이 없다.` : "터미널 사이 고속버스 이용객.",
        stations: mode === "rail" ? (T.stations || []).filter((st) => st.x != null && st.boardings > 0) : null,
        flows: fl.map((f) => ({ a: [f.x1, f.y1], b: [f.x2, f.y2], ca: f.from_city, cb: f.to_city, v: f.volume, label: `${f.from}→${f.to}` })) };
    }
  }
  for (const m of Object.values(MODES)) {
    m.flows = m.flows.filter((f) => f.a && f.b && (f.a[0] !== f.b[0] || f.a[1] !== f.b[1])).sort((x, y) => y.v - x.v);
    m.max = m.flows[0]?.v || 1;
  }
  let mode = null, raf = 0, t0 = performance.now();
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  const hits = [], stationHits = [];

  function arc(f, cam) {
    const ax = (f.a[0] - cam.x) * cam.s, ay = (f.a[1] - cam.y) * cam.s;
    const bx = (f.b[0] - cam.x) * cam.s, by = (f.b[1] - cam.y) * cam.s;
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    // bend to the right of travel so A→B and B→A separate
    const k = Math.min(0.25, 40 / Math.max(len, 1)) + 0.12;
    return { ax, ay, bx, by, cx: (ax + bx) / 2 + dy * k, cy: (ay + by) / 2 - dx * k, len };
  }
  const at = (q, t) => [(1 - t) ** 2 * q.ax + 2 * (1 - t) * t * q.cx + t * t * q.bx, (1 - t) ** 2 * q.ay + 2 * (1 - t) * t * q.cy + t * t * q.by];

  function frame(now) {
    const [vw, vh, dpr] = getSize();
    if (overlay.width !== Math.round(vw * dpr)) { overlay.width = Math.round(vw * dpr); overlay.height = Math.round(vh * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);
    hits.length = 0; stationHits.length = 0;
    if (!mode) return;
    const M = MODES[mode], cam = getCam(), sel = getSelected();
    let list = sel ? M.flows.filter((f) => f.ca === sel.id || f.cb === sel.id) : M.flows;
    const limit = sel ? 60 : Math.round(Math.min(400, 60 + cam.s * 12));
    list = list.slice(0, limit);
    const vmax = list[0]?.v || M.max;
    const t = still.matches ? 0 : (now - t0) / 1000; // reduced motion: the caravans stand still
    ctx.lineCap = "round";
    if (M.stations) { // station bubbles: area ∝ boardings
      const bmax = Math.max(...M.stations.map((st) => st.boardings));
      for (const st of M.stations) {
        const x = (st.x - cam.x) * cam.s, y = (st.y - cam.y) * cam.s;
        if (x < -30 || y < -30 || x > vw + 30 || y > vh + 30) continue;
        const r = 2 + 16 * Math.sqrt(st.boardings / bmax);
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(242,234,216,.28)"; ctx.fill(); ctx.strokeStyle = "rgba(242,234,216,.9)"; ctx.lineWidth = 1; ctx.stroke();
        stationHits.push({ x, y, r, st });
      }
    }
    for (let k = list.length - 1; k >= 0; k--) {
      const f = list[k], q = arc(f, cam);
      if (Math.max(q.ax, q.bx) < -50 || Math.min(q.ax, q.bx) > vw + 50 || Math.max(q.ay, q.by) < -50 || Math.min(q.ay, q.by) > vh + 50) continue;
      const w = 0.8 + 9 * Math.sqrt(f.v / vmax);
      const col = f.color || M.color;
      ctx.beginPath(); ctx.moveTo(q.ax, q.ay); ctx.quadraticCurveTo(q.cx, q.cy, q.bx, q.by);
      ctx.strokeStyle = "rgba(10,16,22,.55)"; ctx.lineWidth = w + 2; ctx.stroke();
      ctx.strokeStyle = col; ctx.globalAlpha = 0.55; ctx.lineWidth = w; ctx.stroke(); ctx.globalAlpha = 1;
      // caravans: a few dots per arc, faster on bigger flows
      const n = Math.max(1, Math.min(5, Math.round(q.len / 90)));
      const speed = 0.12 + 0.25 * Math.sqrt(f.v / vmax);
      for (let j = 0; j < n; j++) {
        const u = ((t * speed + j / n + (k * 0.137) % 1) % 1);
        const [x, y] = at(q, u);
        ctx.beginPath(); ctx.arc(x, y, Math.max(1.6, w * 0.32), 0, Math.PI * 2); ctx.fillStyle = UI.pearl; ctx.fill();
      }
      // arrow head at destination
      const [px, py] = at(q, 0.94);
      const ang = Math.atan2(q.by - py, q.bx - px), hs = Math.max(4, w * 0.9);
      ctx.beginPath(); ctx.moveTo(q.bx, q.by); ctx.lineTo(q.bx - hs * Math.cos(ang - 0.45), q.by - hs * Math.sin(ang - 0.45)); ctx.lineTo(q.bx - hs * Math.cos(ang + 0.45), q.by - hs * Math.sin(ang + 0.45)); ctx.closePath();
      ctx.fillStyle = col; ctx.fill();
      hits.push({ q, f, w });
    }
    raf = requestAnimationFrame(frame);
  }
  function setMode(m) {
    mode = m && MODES[m] ? m : null;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
  }
  // hit test: distance to the sampled curve
  function flowAt(x, y) {
    const sh = stationHits.find((h) => Math.hypot(h.x - x, h.y - y) <= Math.max(5, h.r));
    if (sh && sh.r < 9 || sh && !hits.length) return { station: sh.st };
    let best = null, bd = 1e9;
    for (const h of hits) for (let s = 0; s <= 1; s += 0.05) {
      const [px, py] = at(h.q, s);
      const d = Math.hypot(px - x, py - y);
      if (d < bd && d < h.w / 2 + 5) { bd = d; best = h; }
    }
    return best ? best.f : sh ? { station: sh.st } : null;
  }
  function describe(f) {
    if (f.station) {
      const st = f.station;
      return `<div class="t-head">${st.name}역</div><div class="t-sub">${byId[st.city_id]?.name || ""} · ${st.year}</div><div class="row"><span>승차</span><b>${fmt(st.boardings)}명</b></div><div class="row"><span>하차</span><span>${fmt(st.alightings)}명</span></div>${st.srt_boardings ? `<div class="t-sub">그중 SRT 승차 ${fmt(st.srt_boardings)}명</div>` : ""}`;
    }
    const M = MODES[mode];
    const nm = (id) => byId[id]?.name || "";
    const title = f.label || `${nm(f.ca)} → ${nm(f.cb)}`;
    const v = M.unit === "t" ? `${fmtKo(f.v)} 톤/년` : mode === "commute" ? `매일 ${fmt(f.v)}명` : `${fmt(f.v)}명/년`;
    const mix = f.mix ? `<div class="t-sub">${Object.entries(f.mix).slice(0, 4).map(([k, x]) => `${k} ${fmtKo(x)}t`).join(" · ")}</div>` : "";
    return `<div class="t-head">${title}</div><div class="t-sub">${M.name} · ${M.year}</div><div class="row"><span>규모</span><b>${v}</b></div>${mix}`;
  }
  return { MODES, setMode, flowAt, describe, get mode() { return mode; } };
}
