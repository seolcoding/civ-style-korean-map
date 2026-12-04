// 해양수도 부산 (data/busan.json, built by scripts/busan.py): Busan as the port, the gateway and the seat of the maritime
// institutions. The 시도 panel of 부산 gets a section of its own (the headline figures, the three gateways, the
// institutions, a timeline and what each 자치구 does), each 자치구 panel a strip with its part and a way back to the
// whole, and the city view the harbours: quay cranes, box ships, ferries and fishing boats (drawn by life.js).
import { lucide } from "./icons.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const host = (u) => { try { return new URL(u).hostname.replace(/^(www|m)\./, ""); } catch { return ""; } };
const SEA = "#5fb4d9", GOLD = "#e6b85c";

export function makeBusan(doc, { cityName = () => "", lmByName = () => null } = {}) {
  const S = doc?.sources || {};
  const prov = doc?.province || "26";
  const link = (k, text) => { const s = S[k]; return s ? `<a class="bsn-ref" href="${esc(s.url)}" target="_blank" rel="noopener" title="${esc(`${s.name} · ${s.org}`)}">${esc(text || host(s.url))}</a>` : ""; };
  const refs = (ks) => (Array.isArray(ks) ? ks : [ks]).map((k) => link(k, "출처")).filter(Boolean).slice(0, 1).join("");
  const lmBtn = (name) => { const lm = lmByName(name); return lm ? `<button type="button" class="bsn-lm" data-lm="${esc(lm.id)}" title="지도에서 보기">${esc(name)}</button>` : `<span class="bsn-lm">${esc(name)}</span>`; };
  const GATE_ICON = { sea: "ship", air: "plane", rail: "train-front" };

  // the 시도 panel's section
  function provinceSection() {
    if (!doc) return "";
    const stats = doc.stats.map((s) => `<div class="bsn-stat"><span class="bsn-i">${lucide(s.icon, SEA, 16)}</span><b>${esc(s.value)}</b><span class="bsn-k">${esc(s.label)}</span><small>${esc(s.sub)} · ${link(s.src, "출처")}</small></div>`).join("");
    const gates = doc.gates.map((g) => `<li class="bsn-gate" data-kind="${esc(g.kind)}"><span class="bsn-i">${lucide(GATE_ICON[g.kind] || "route", GOLD, 16)}</span><div><b>${esc(g.label)} <small>${esc(g.name)}</small></b><p>${esc(g.text)} ${refs(g.src)}</p>${g.lm ? lmBtn(g.lm) : ""}</div></li>`).join("");
    const inst = doc.institutions.map((x) => `<li><b>${esc(x.name)}</b> <small>${esc(cityName(x.city))}</small><p>${esc(x.text)} ${refs(x.src)}</p></li>`).join("");
    const now = new Date().getFullYear();
    const tl = doc.timeline.map((t) => `<li class="${t.year > now ? "future" : ""}"><b>${t.year}</b><span>${esc(t.text)}${t.year > now ? " (목표)" : ""} ${link(t.src, "출처")}</span></li>`).join("");
    const dist = Object.entries(doc.districts).map(([id, d]) => `<button type="button" class="bsn-chip" data-city="${esc(id)}" title="${esc(d.text)}"><b>${esc(cityName(id).replace(/^부산 /, ""))}</b><small>${esc(d.role)}</small></button>`).join("");
    return `<section class="cp-section bsn" id="sec-busan">
      <div class="bsn-hero"><span class="bsn-anchor">${lucide("anchor", GOLD, 22)}</span><div><b>${esc(doc.title)}</b><small>${esc(doc.tagline)}</small></div></div>
      <div class="bsn-stats">${stats}</div>
      <h4>세 갈래 관문</h4><ul class="bsn-gates">${gates}</ul>
      <h4>바다를 맡은 기관</h4><ul class="bsn-inst">${inst}</ul>
      <h4>걸어온 길</h4><ol class="bsn-tl">${tl}</ol>
      <h4>자치구가 맡은 몫</h4><div class="bsn-chips">${dist}</div>
      <p class="bsn-note muted">부산항만공사·해양수산부·부산광역시 발표와 그 보도에서 모았다. 값마다 출처를 달았다.</p>
    </section>`;
  }

  // a 자치구 panel's strip (every 부산 자치구 gets one; those with a part of their own say what it is)
  function citySection(c) {
    if (!doc || c?.province !== prov) return "";
    const d = doc.districts[c.id];
    const head = doc.stats[0], rank = doc.stats[1];
    return `<section class="cp-section bsn bsn-city" id="sec-busan">
      <div class="bsn-hero"><span class="bsn-anchor">${lucide("anchor", GOLD, 18)}</span><div><b>${esc(doc.title)}${d ? ` · <span class="bsn-role">${esc(d.role)}</span>` : ""}</b>
        <small>${d ? esc(d.text) : `${esc(doc.tagline)}. 부산항은 ${esc(head.value)}(${esc(head.sub.split(" · ")[0])})로 ${esc(rank.label)} ${esc(rank.value)}다.`}</small></div></div>
      ${d?.lm?.length ? `<div class="bsn-lms">${d.lm.map(lmBtn).join("")}</div>` : ""}
      <button type="button" class="bsn-more" data-prov="${esc(prov)}">${lucide("ship", "currentColor", 14)} 해양수도 부산 전체 보기</button>
    </section>`;
  }

  // the harbours of one city, for the city view (life.js): [{ kind, x, y, quays: [[x, y, heading]], lane: [x0, y0, x1, y1] }]
  const harbors = new Map();
  for (const h of doc?.harbors || []) { if (!harbors.has(h.city)) harbors.set(h.city, []); harbors.get(h.city).push(h); }
  const harbor = (id) => harbors.get(id) || [];

  return { doc, prov, provinceSection, citySection, harbor, isBusan: (c) => c?.province === prov };
}
