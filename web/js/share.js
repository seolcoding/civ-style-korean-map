// "이미지 저장": the map canvas and the trade-route layer with the legend drawn on top and a caption band underneath,
// downloaded as a PNG. Optionally cropped to a social format (4:5 feed, 9:16 story, 16:9) around the view's centre.
// caption = { lens, year, city, credit, file }   legend = { ramp: { stops, ticks } } | { cats: [{ color, name, detail }] } | { bivar: { colors, labels } } | {}
import { SHARE_FORMATS } from "./formats.js";
import { UI as C } from "./palettes.js";
import { SITE } from "./site.js";
export { SHARE_FORMATS }; // (the sizes live in formats.js, so the menu can list them before this module is loaded)
const UI = '"Pretendard Variable", Pretendard, system-ui, sans-serif';

export async function saveMapPng({ map, overlay, caption, legend = {}, format = null, centreX = 0.5, centreY = 0.5 }) {
  try { await Promise.all([document.fonts.load('700 22px "Gowun Batang"'), document.fonts.load('600 14px "Pretendard Variable"')]); } catch { /* fall back to system fonts */ }
  const F = format && SHARE_FORMATS[format];
  const W = F ? F.w : map.width;
  const u = F ? F.w / F.ref : Math.max(1, map.width / Math.max(1, map.clientWidth)); // output pixels per layout unit
  const sc = caption.scene; // a scene adds its title and one-line caption to the band
  const pad = Math.round(16 * u);
  // the caption wraps onto a second line when the picture is narrow
  let capLines = [];
  if (sc) {
    const m = document.createElement("canvas").getContext("2d"); m.font = `500 ${Math.round(13 * u)}px ${UI}`;
    const maxW = W - 2 * pad - 28 * u, words = sc.caption.split(" ");
    let line = "";
    for (const w of words) { const t = line ? line + " " + w : w; if (line && m.measureText(t).width > maxW && capLines.length < 2) { capLines.push(line); line = w; } else line = t; }
    capLines.push(line); capLines = capLines.slice(0, 3);
  }
  const band = Math.round((sc ? 78 + 19 * capLines.length : 72) * u);
  const H = F ? F.h - band : map.height; // height of the map part
  // source rectangle on the map canvas: the largest one of the wanted shape around the centre of the visible map
  let sw = map.width, sh = map.height, sx = 0, sy = 0;
  if (F) {
    const r = W / H;
    if (map.width / map.height > r) { sw = Math.round(map.height * r); sx = Math.round(Math.min(map.width - sw, Math.max(0, map.width * centreX - sw / 2))); }
    else { sh = Math.round(map.width / r); sy = Math.round(Math.min(map.height - sh, Math.max(0, map.height * centreY - sh / 2))); }
  }
  const out = document.createElement("canvas");
  out.width = W; out.height = H + band;
  const g = out.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.fillStyle = C.seaDeep; g.fillRect(0, 0, W, H);
  g.drawImage(map, sx, sy, sw, sh, 0, 0, W, H);
  if (overlay && overlay.width === map.width && overlay.height === map.height) g.drawImage(overlay, sx, sy, sw, sh, 0, 0, W, H);

  // ---- legend card on the map ----
  const font = (wt, px) => `${wt} ${Math.round(px * u)}px ${UI}`;
  const lw = Math.min(W - 2 * pad, Math.round(236 * u)), lp = Math.round(11 * u);
  const rows = legend.cats ? legend.cats.length : legend.bivar ? 4 : 0;
  const segs = []; // named bands of the ramp: [from, to, label] in 0–1
  { let prev = 0; for (const [t, label] of legend.ramp?.bands || []) { if (t - prev > 0.004) segs.push([prev, t, label]); prev = Math.max(prev, t); } }
  const lh = Math.round((legend.ramp ? 62 + (segs.length > 1 ? 15 : 0) : legend.bivar ? 96 : legend.cats ? 30 + rows * 19 : 34) * u);
  const lx = pad, ly = F ? pad : H - pad - lh; // crops keep the bottom (Jeju, the south coast) clear
  g.fillStyle = "rgba(23,34,44,.93)"; g.beginPath(); g.roundRect(lx, ly, lw, lh, 8 * u); g.fill();
  g.strokeStyle = C.lacquer3; g.lineWidth = Math.max(1, u); g.stroke();
  g.textBaseline = "alphabetic"; g.textAlign = "left";
  g.font = font(600, 13.5); g.fillStyle = C.pearl;
  const ty = ly + lp + 12 * u;
  g.fillText(caption.lens, lx + lp, ty, lw - 2 * lp - (caption.year ? 70 * u : 0));
  if (caption.year) { g.textAlign = "right"; g.fillStyle = C.nacre; g.font = font(600, 12.5); g.fillText(caption.year, lx + lw - lp, ty); g.textAlign = "left"; }
  if (legend.ramp) {
    const rx = lx + lp, rw = lw - 2 * lp, by0 = ty + 7 * u, ry = ty + (segs.length > 1 ? 24 : 9) * u, rh = Math.round(9 * u);
    if (segs.length > 1) { // band names above the ramp, a hairline at each boundary
      g.font = font(500, 10); g.textAlign = "center";
      segs.forEach(([a, b, label], k) => {
        const x0 = rx + a * rw, x1 = rx + b * rw;
        if (k) { g.fillStyle = C.pearlDim; g.fillRect(Math.round(x0), by0, Math.max(1, Math.round(u)), 14 * u); }
        g.fillStyle = C.pearlDim;
        if (g.measureText(label).width < x1 - x0 - 4 * u) g.fillText(label, (x0 + x1) / 2, by0 + 11 * u);
      });
      g.textAlign = "left";
    }
    const grad = g.createLinearGradient(rx, 0, rx + rw, 0);
    legend.ramp.stops.forEach((c, i, a) => grad.addColorStop(i / (a.length - 1), c));
    g.fillStyle = grad; g.fillRect(rx, ry, rw, rh);
    g.font = font(500, 11); g.fillStyle = C.pearlDim;
    const [lo, mid, hi] = legend.ramp.ticks, yy = ry + rh + 13 * u;
    g.fillText(lo, rx, yy); g.textAlign = "center"; g.fillText(mid, rx + rw / 2, yy); g.textAlign = "right"; g.fillText(hi, rx + rw, yy); g.textAlign = "left";
  } else if (legend.cats) {
    legend.cats.forEach((c, k) => {
      const yy = ty + (16 + k * 19) * u;
      g.fillStyle = c.color; g.fillRect(lx + lp, yy - 10 * u, 11 * u, 11 * u);
      g.font = font(600, 12); g.fillStyle = C.pearl; g.fillText(c.name, lx + lp + 18 * u, yy);
      g.font = font(400, 11); g.fillStyle = C.pearlDim; g.textAlign = "right"; g.fillText(c.detail || "", lx + lw - lp, yy); g.textAlign = "left";
    });
  } else if (legend.bivar) {
    const { colors, labels } = legend.bivar, cell = 19 * u, gx = lx + lp, gy = ty + 9 * u;
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { g.fillStyle = colors[2 - a][b]; g.fillRect(gx + b * cell, gy + a * cell, cell - u, cell - u); }
    const key = [[2, 0, `${labels[0]}만 높음`], [2, 2, "둘 다 높음"], [0, 2, `${labels[1]}만 높음`], [0, 0, "둘 다 낮음"]];
    key.forEach(([a, b, t], k) => {
      const yy = gy + (11 + k * 15.5) * u, kx = gx + 3 * cell + 14 * u;
      g.fillStyle = colors[a][b]; g.fillRect(kx, yy - 9 * u, 10 * u, 10 * u);
      g.font = font(500, 11.5); g.fillStyle = C.pearl; g.fillText(t, kx + 16 * u, yy);
    });
  }

  // ---- caption band ----
  g.fillStyle = C.lacquer; g.fillRect(0, H, W, band);
  g.fillStyle = C.lacquer3; g.fillRect(0, H, W, Math.max(1, Math.round(u)));
  const hex = (cx, cy, r, fill) => { g.beginPath(); for (let i = 0; i < 6; i++) { const a = (Math.PI / 3) * i + Math.PI / 6; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } g.closePath(); g.fillStyle = fill; g.fill(); };
  const y1 = H + Math.round(30 * u), x0 = pad + 28 * u, maxW = Math.max(10, W - pad - x0);
  hex(pad + 10 * u, y1 - 7 * u, 11 * u, C.sealRing); hex(pad + 10 * u, y1 - 7 * u, 6.5 * u, C.seal);
  let x = x0;
  g.font = `700 ${Math.round(21 * u)}px "Gowun Batang", serif`; g.fillStyle = C.pearl;
  const what = [caption.lens, caption.year, caption.city].filter(Boolean).join(" · ");
  const d = new Date(), date = `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
  const creditLine = [caption.credit ? `자료: ${caption.credit}` : "자료: 공공데이터 (알마낙 참고)", date].join("  ·  ");
  g.fillText(SITE.name, x, y1); x += g.measureText(SITE.name).width + 12 * u;
  if (sc) { // brand and scene title, then the caption, then lens · source · date
    g.font = `700 ${Math.round(17 * u)}px "Gowun Batang", serif`; g.fillStyle = C.nacre;
    g.fillText(sc.title, x, y1, Math.max(10, W - pad - x));
    g.font = font(500, 13); g.fillStyle = C.pearl;
    capLines.forEach((t, k) => g.fillText(t, x0, H + Math.round((53 + 19 * k) * u), maxW));
    g.font = font(400, 11.5); g.fillStyle = C.pearlDim;
    g.fillText(`${what}  ·  ${creditLine}`, x0, H + Math.round((57 + 19 * capLines.length) * u), maxW);
  } else {
    g.font = font(600, 14); g.fillStyle = C.nacre;
    g.fillText(what, x, y1, Math.max(10, W - pad - x));
    g.font = font(400, 11.5); g.fillStyle = C.pearlDim;
    g.fillText(creditLine, x0, H + Math.round(54 * u), maxW);
  }

  return downloadCanvas(out, caption.file);
}

export async function downloadCanvas(out, file) {
  const blob = await new Promise((res) => out.toBlob(res, "image/png"));
  if (!blob) throw new Error("PNG를 만들지 못했다");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = file;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return { width: out.width, height: out.height, bytes: blob.size, file };
}

// "링크 복사": the share sheet on touch devices that have one (KakaoTalk, Instagram in-app browsers), else the clipboard.
// Resolves to "shared", "copied" or "failed".
export async function shareLink({ url, title, text }) {
  if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
    try { await navigator.share({ url, title, text }); return "shared"; }
    catch (err) { if (err?.name === "AbortError") return "shared"; /* otherwise fall through to copying */ }
  }
  try { await navigator.clipboard.writeText(url); return "copied"; } catch { /* no permission or no API */ }
  try {
    const t = document.createElement("textarea");
    t.value = url; t.setAttribute("readonly", ""); t.style.cssText = "position:fixed;left:-99px;top:0;opacity:0";
    document.body.append(t); t.select();
    const ok = document.execCommand("copy"); t.remove();
    return ok ? "copied" : "failed";
  } catch { return "failed"; }
}
