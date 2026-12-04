// Real photos and source-backed descriptions for places on the map (data/media.json, built by scripts/media/ingest.py).
// Each entry: p photo path, w/h its size, c credit (작성자 · 라이선스 · 출처), u the photo's source page, d a short official
// description, ds/dl/du its source name, licence and page (du only when it differs from u), f a few [label, value] facts.
// Landmarks and 지역 명소 are keyed by name (as in landmarks.json), 국가지정 유산 by "h:" + name (as in layers.json sites).
// The file is loaded once, on first use; until it arrives the tooltips simply show no photo.
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);

let DOC = null, loading = null;
const listeners = new Set();
export function loadMedia() {
  loading ??= fetch("data/media.json").then((r) => (r.ok ? r.json() : null)).then((d) => {
    DOC = d?.items || {};
    for (const f of listeners) f();
    return DOC;
  }).catch(() => (DOC = {}));
  return loading;
}
export const onMedia = (f) => { listeners.add(f); if (DOC) f(); };
export const mediaOf = (key) => { if (!DOC) loadMedia(); return DOC?.[key] || null; };

// photo + credit + official description, for a tooltip (no links: tooltips do not take the pointer)
export function mediaTip(m, { facts = true } = {}) {
  if (!m) return "";
  const img = m.p ? `<img class="md-photo" src="${esc(m.p)}" alt="" width="${m.w}" height="${m.h}" loading="lazy" decoding="async"><div class="md-credit">사진 ${esc(m.c)}</div>` : "";
  const desc = m.d ? `<div class="md-desc">${esc(m.d)}<span class="md-credit"> — ${esc(m.ds)}</span></div>` : "";
  const fx = facts && m.f ? `<div class="md-facts">${m.f.map(([k, v]) => `<span><b>${esc(k)}</b> ${esc(v)}</span>`).join("")}</div>` : "";
  return img + desc + fx;
}

// the same for a panel, where the sources are links
export function mediaCredit(m) {
  if (!m) return "";
  const a = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;
  const out = [];
  if (m.p) out.push(`사진: ${a(m.u, m.c)}`);
  if (m.d) out.push(`설명: ${a(m.du || m.u, `${m.ds}${m.dl ? " · " + m.dl : ""}`)}`);
  return out.join(" / ");
}
