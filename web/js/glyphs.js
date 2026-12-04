// Semantic map glyphs: Lucide icons (https://lucide.dev, ISC licence, lucide-static 1.81.0) flattened to one
// SVG path each so the canvas can draw them with Path2D. Which glyph means what is in GLYPH_OF below.
export const GLYPH_PATHS = {
  "anchor": "M12 6v16 M19 13l2-1a9 9 0 0 1-18 0l2 1 M9 11h6 M10.0 4.0a2.0 2.0 0 1 0 4.0 0a2.0 2.0 0 1 0 -4.0 0",
  "atom": "M11.0 12.0a1.0 1.0 0 1 0 2.0 0a1.0 1.0 0 1 0 -2.0 0 M20.2 20.2c2.04-2.03.02-7.36-4.5-11.9-4.54-4.52-9.87-6.54-11.9-4.5-2.04 2.03-.02 7.36 4.5 11.9 4.54 4.52 9.87 6.54 11.9 4.5Z M15.7 15.7c4.52-4.54 6.54-9.87 4.5-11.9-2.03-2.04-7.36-.02-11.9 4.5-4.52 4.54-6.54 9.87-4.5 11.9 2.03 2.04 7.36.02 11.9-4.5Z",
  "building-2": "M10 12h4 M10 8h4 M14 21v-3a2 2 0 0 0-4 0v3 M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2 M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16",
  "castle": "M10 5V3 M14 5V3 M15 21v-3a3 3 0 0 0-6 0v3 M18 3v8 M18 5H6 M22 11H2 M22 9v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9 M6 3v8",
  "crown": "M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z M5 21h14",
  "factory": "M12 16h.01 M16 16h.01 M3 19a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5a.5.5 0 0 0-.769-.422l-4.462 2.844A.5.5 0 0 1 15 10.5v-2a.5.5 0 0 0-.769-.422L9.77 10.922A.5.5 0 0 1 9 10.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2z M8 16h.01",
  "flame": "M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4",
  "fuel": "M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6.998a2 2 0 0 0-.59-1.42L18 5 M14 21V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v16 M2 21h13 M3 9h11",
  "graduation-cap": "M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z M22 10v6 M6 12.5V16a6 3 0 0 0 12 0v-3.5",
  // (this project's own) a 한옥 gate: upturned eaves, two pillars, a lintel — the 문화유산 sign's subject
  "hanok": "M2 9.5c3 0 5.5-1.5 7-4.5h6c1.5 3 4 4.5 7 4.5 M4.5 9.5h15 M7 9.5V20 M17 9.5V20 M7 13.5h10 M3 20h18 M10 20v-3.5h4V20",
  // ---- this project's own: 국가유산 types (heritagetypes.js), white on the brown 관광지 plate ----
  "h-pagoda": "M12 2v2.5 M7.5 6.5 12 4.5l4.5 2 M9 6.5v3 M15 6.5v3 M6 9.5h12 M9.5 9.5v3 M14.5 9.5v3 M5 12.5h14 M9 12.5v4 M15 12.5v4 M4 16.5h16 M6 19.5h12 M3 21.5h18",
  "h-lantern": "M12 2v2 M7.5 7 12 4l4.5 3z M9 7h6v5H9z M11 9h2 M7 12h10 M12 12v6 M9 18h6 M7 21h10",
  "h-buddha": "M12 4.5a2.3 2.3 0 1 0 0.01 0 M5.5 11a6.5 6.5 0 0 1 13 0 M8.5 9.5c0 3-2 5-3 8h13c-1-3-3-5-3-8 M4 20.5h16 M7 17.5h10",
  "h-stele": "M8.5 4.5a3.5 1.6 0 0 1 7 0v11h-7z M10.5 7.5h3 M10.5 10.5h3 M10.5 13.5h3 M4 20.5c0-2.5 2-4.5 4.5-5h7c2.5.5 4.5 2.5 4.5 5z M19 18l2-1",
  "h-vase": "M9 3h6 M10 3v2.5c-4 2-5.5 6.5-3 11 .8 1.5 1.3 3 1.5 4.5h7c.2-1.5.7-3 1.5-4.5 2.5-4.5 1-9-3-11V3 M8 21h8 M9 11.5c2 1.2 4 1.2 6 0",
  "h-book": "M6 3.5h11a2 2 0 0 1 2 2v15H8a2 2 0 0 1-2-2z M6 18.5a2 2 0 0 1 2-2h11 M10 7.5h5 M10 10.5h5",
  "h-fortress": "M2 21.5V13h20v8.5 M2 13v-2h2.5v2 M7 13v-2h2.5v2 M14.5 13v-2H17v2 M19.5 13v-2H22v2 M9.5 21.5v-3.5a2.5 2.5 0 0 1 5 0v3.5 M6.5 8c2 0 3.5-1.5 4.5-3.5h2c1 2 2.5 3.5 4.5 3.5 M8.5 8v3 M15.5 8v3",
  "h-tomb": "M3 18a9 7.5 0 0 1 18 0 M1.5 18h21 M4 21.5h4 M16 21.5h4 M10 21.5h4 M6 14a7 5 0 0 1 3-3.5",
  "h-palace": "M2 11c3 0 5-1.5 6.5-4h7c1.5 2.5 3.5 4 6.5 4 M6 6.5c2 0 3-1.2 4-3h4c1 1.8 2 3 4 3 M4.5 11h15 M6 11v7 M18 11v7 M10 11v7 M14 11v7 M3 18h18 M2 21.5h20",
  "h-school": "M3 21.5V8 M10 21.5V8 M2 8h9 M4.5 5v3 M6.5 5v3 M8.5 5v3 M12.5 13c2 0 3-1.2 4-3h2.5c1 1.8 2 3 4 3 M14 13v8.5 M21 13v8.5 M12 21.5h11",
  "h-house": "M2 11c2.5 0 4.5-1.5 6-4h8c1.5 2.5 3.5 4 6 4 M4.5 11h15 M6 11v7 M18 11v7 M10 14h4v4 M2 18h20 M2 21.5h20 M2 18v3.5 M22 18v3.5",
  "h-temple": "M1.5 13 7 5l4 5 3-3 8.5 8 M5 15c2 0 3.5-1.2 4.5-3h5c1 1.8 2.5 3 4.5 3 M7 15v5.5 M17 15v5.5 M10 17.5h4v3 M4 20.5h16",
  "h-pavilion": "M3 9c3 0 5-2 6.5-5h5C16 7 18 9 21 9 M5 9h14 M7 9v8.5 M17 9v8.5 M5 13h14 M5 17.5h14 M3 21h18 M12 2v2",
  "h-dig": "M4 20.5 13 11.5 M11 9.5l3.5 3.5 M14.5 13l5-5-3.5-3.5-5 5 M3 21.5h18 M15 17.5l2 1.5 2-1",
  "h-modern": "M3 21.5h18 M5 21.5V10h14v11.5 M4 10l8-6 8 6 M9.5 21.5v-5h5v5 M8 13h1 M15 13h1 M12 7v1",
  "h-waterfall": "M3 3h6.5v4 M14.5 3H21 M9.5 7v9 M12 3v13 M14.5 3v13 M4 18.5c2.5 1.5 5 1.5 8 0s5.5-1.5 8 0 M3 21.5h18",
  "h-valley": "M2 4l6 8.5-3.5 9 M22 4l-6 8.5 3.5 9 M12.5 3c-2 3 2 5 0 8s2 5-.5 10.5",
  "h-coast": "M3 21c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0 M3 17.5c2-1.5 4-1.5 6 0 M6 15l3.5-8 3.5-1.5 3 4 2.5 5.5",
  "h-road": "M7 21.5c1.5-4 9-6 8-10.5S8.5 7 11 2.5 M2 21.5h20 M18.5 9.5v6 M17 10.5h3",
  "h-tree": "M12 21.5v-7 M12 15l-3-3 M12 16l3-3 M12 3a7 6 0 0 1 6.8 8.3A4 4 0 0 1 15 15.5H9a4 4 0 0 1-3.8-4.2A7 6 0 0 1 12 3z M7.5 21.5h9",
  "h-cave": "M2 20.5c0-9 5-15.5 10-15.5s10 6.5 10 15.5 M8 20.5c0-4 2-7 4-7s4 3 4 7 M1.5 20.5h21 M10 6.5v2 M14 6.5v1.5",
  "h-bird": "M4 11c3.5-1.2 6.5 0 8.5 2.2l3-6.2 2.5 1-2 7.2c-1 3-4 4.5-7.5 3.5 M10 17.5l-1 4 M13 17.5l1 4 M15.5 7l3.5-1",
  "h-rock": "M4 21.5V9l2-2 2 2v12.5 M8 21.5V7l2-2 2 2v14.5 M12 21.5V9l2-2 2 2v12.5 M16 21.5V11l2-2 2 2v10.5 M3 21.5h18",
  "h-fossil": "M12 20a8 8 0 1 1 8-8 M20 12a5 5 0 1 0-5 5 M15 17a3 3 0 1 1 3-3 M12 20l-1.5 2 M20 12l2-1",
  "landmark": "M10 18v-7 M11.119 2.205a2 2 0 0 1 1.762 0l7.84 3.846A.5.5 0 0 1 20.5 7h-17a.5.5 0 0 1-.22-.949z M14 18v-7 M18 18v-7 M3 22h18 M6 18v-7",
  "mountain-snow": "M8 3l4 8 5-5 5 15H2L8 3z M4.14 15.08c2.62-1.57 5.24-1.43 7.86.42 2.74 1.94 5.49 2 8.23.19",
  "plane": "M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z",
  "sun": "M8.0 12.0a4.0 4.0 0 1 0 8.0 0a4.0 4.0 0 1 0 -8.0 0 M12 2v2 M12 20v2 M4.93 4.93l1.41 1.41 M17.66 17.66l1.41 1.41 M2 12h2 M20 12h2 M6.34 17.66l-1.41 1.41 M19.07 4.93l-1.41 1.41",
  "train-front": "M8 3.1V7a4 4 0 0 0 8 0V3.1 M9 15l-1-1 M15 15l1-1 M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5Z M8 19l-2 3 M16 19l2 3",
  "trees": "M10 10v.2A3 3 0 0 1 8.9 16H5a3 3 0 0 1-1-5.8V10a3 3 0 0 1 6 0Z M7 16v6 M13 19v3 M12 19h8.3a1 1 0 0 0 .7-1.7L18 14h.3a1 1 0 0 0 .7-1.7L16 9h.2a1 1 0 0 0 .8-1.7L13 3l-1.4 1.5",
  "waves": "M2 12q2.5 2 5 0t5 0 5 0 5 0 M2 19q2.5 2 5 0t5 0 5 0 5 0 M2 5q2.5 2 5 0t5 0 5 0 5 0",
  "wind": "M12.8 19.6A2 2 0 1 0 14 16H2 M17.5 8a2.5 2.5 0 1 1 2 4H2 M9.8 4.4A2 2 0 1 1 11 8H2",
  "zap": "M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z",
};
// facility kind / power source / layer → glyph
export const GLYPH_OF = {
  university: "graduation-cap", airport: "plane", port: "anchor", station: "train-front",
  nuclear: "atom", coal: "factory", gas: "flame", hydro: "waves", oil: "fuel", wind: "wind", solar: "sun", other: "zap",
  park: "trees", heritage: "landmark", treasure: "crown", fortress: "castle",
  company: "factory", public: "building-2", mountain: "mountain-snow",
};
const cache = new Map();
export function glyphPath(name) {
  if (typeof Path2D !== "function") return null;
  let p = cache.get(name);
  if (!p && GLYPH_PATHS[name]) cache.set(name, (p = new Path2D(GLYPH_PATHS[name])));
  return p || null;
}
// stroke a 24×24 Lucide glyph centred at (x, y), `size` px across
export function drawGlyph(ctx, name, x, y, size, color, width = 2.2) {
  const p = glyphPath(name);
  if (!p) return false;
  ctx.save(); ctx.translate(x - size / 2, y - size / 2); ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke(p);
  ctx.restore();
  return true;
}
// the same glyph as inline SVG for HTML
export const glyphSvg = (name, color = "currentColor", size = 15) =>
  GLYPH_PATHS[name] ? `<svg class="ico" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${GLYPH_PATHS[name]}"/></svg>` : "";
