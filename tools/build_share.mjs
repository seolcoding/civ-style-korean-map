// Share pages and link-preview cards for every 시군구 and every preset scene.
//
//   node tools/build_share.mjs                 everything (230 cities + scenes, pages, sitemap, robots)
//   node tools/build_share.mjs --only 11680    spot run: one or more ids (city or scene), comma separated or repeated
//   node tools/build_share.mjs --pages         rewrite the HTML pages, sitemap and robots only (after changing base_url)
//   SHARE_BASE_URL=https://… node tools/build_share.mjs --pages     try an address without editing site.json
//
// Static hosting cannot vary og tags by URL hash, so each city and scene gets a tiny page of its own
// (web/c/<id>/index.html, web/s/<id>/index.html) that carries the tags and sends people on to the app, plus a
// pre-rendered 1200×630 card (web/og/c/<id>.png, web/og/s/<id>.png). See docs/SHARE.md.
//
// No dependencies of its own: Playwright comes from tests/node_modules, the PNG palette quantiser is below.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { deflateSync, inflateSync } from "node:zlib";
import { readFile, writeFile, mkdir, readdir, rm, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WEB = path.join(ROOT, "web");
const W = 1200, H = 630, BUDGET = 150 * 1024;
const PLACEHOLDER = "https://REPLACE-WITH-BASE-URL.example"; // sitemap needs absolute URLs; set base_url in site.json
// words that must not appear in anything this tool writes (the service name is a working title; see site.json)
const BANNED = new RegExp(["\ubb38\uba85", "\u0063ivili[sz]ation", "\\b\u0063iv\\b", "소멸", "유령", "몰락", "낙후", "꼴찌", "최악"].join("|"), "i");

// ---- arguments ----
const argv = process.argv.slice(2);
const only = new Set();
let pagesOnly = false;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "--only") for (const id of String(argv[++i] || "").split(",")) { if (id.trim()) only.add(id.trim()); }
  else if (argv[i] === "--pages") pagesOnly = true;
  else if (argv[i] === "--help" || argv[i] === "-h") { console.log("usage: node tools/build_share.mjs [--only <id>[,<id>…]] [--pages]"); process.exit(0); }
  else { console.error(`unknown argument: ${argv[i]}`); process.exit(2); }
}
const want = (id) => !only.size || only.has(id);

// ---- data ----
const json = async (rel) => JSON.parse(await readFile(path.join(WEB, rel), "utf8"));
const [site, cities, provinces, vintages] = await Promise.all([json("site.json"), json("data/cities.json"), json("data/provinces.json"), json("data/vintages.json")]);
if (!site.name || !site.tagline) throw new Error("web/site.json needs name and tagline");
const base = String(process.env.SHARE_BASE_URL ?? site.base_url ?? "").trim().replace(/\/+$/, ""); // "" until the deploy address is known (SHARE_BASE_URL overrides it for a trial run)
const basePath = base ? new URL(base).pathname.replace(/\/+$/, "") : ""; // "/sub" if the site lives under a path
const abs = (p) => (base ? base + p : basePath + p); // absolute when base_url is set, else root-relative
const provById = Object.fromEntries(provinces.map((p) => [p.id, p]));
const sortedCityIds = cities.map((c) => c.id).sort();
const sortedProvIds = provinces.map((p) => p.id).sort();
const ID_OK = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

let palette = { lacquer: "#17222c", lacquer2: "#1f2e3a", lacquer3: "#2a3c4a", ink: "#0f171e", lineStrong: "#2f4353", pearl: "#e8efe9", pearlDim: "#a9b8b4", nacre: "#9fd3c7" };
let PROV_COLORS = {};
try { // the province identities live with the app's palettes; the UI tokens above are DESIGN.md's
  const P = await import(new URL("../web/js/palettes.js", import.meta.url));
  PROV_COLORS = P.PROV_COLORS || {};
  for (const k of ["lacquer", "lacquer2", "lacquer3", "ink", "lineStrong", "pearl", "pearlDim", "nacre"]) if (/^#[0-9a-f]{6}$/i.test(P.UI?.[k] || "")) palette[k] = P.UI[k];
} catch (err) { console.warn(`palettes.js not importable (${err.message.split("\n")[0]}); province badges use the accent colour`); }

// ---- facts on a city card ----
const num = (v) => Math.round(v).toLocaleString("en-US");
const jongseong = (word) => { const ch = String(word).charCodeAt(String(word).length - 1); return ch >= 0xac00 && ch <= 0xd7a3 ? (ch - 0xac00) % 28 : 0; };
const eun = (word) => (jongseong(word) ? "은" : "는");
// two or three sentences from figures already on the city (no new datasets): population, area, density, national rank
function citySummary(c) {
  if ([c.population, c.area_km2, c.density].some((v) => v == null || Number.isNaN(Number(v)))) return "";
  const p = provById[c.province];
  const n = cities.length;
  const popRank = c.ranks?.population;
  const denRank = c.ranks?.density;
  const place = p && p.name !== c.name ? `${c.name}${eun(c.name)} ${p.name}의 시·군·구다.` : "";
  const people = `${num(c.population)}명`;
  const pop = place
    ? (popRank ? `인구는 ${people}으로 전국 시·군·구 ${n}곳 가운데 ${popRank}위다.` : `인구는 ${people}이다.`)
    : (popRank ? `${c.name}${eun(c.name)} 인구가 ${people}으로 전국 시·군·구 ${n}곳 가운데 ${popRank}위다.` : `${c.name}${eun(c.name)} 인구가 ${people}이다.`);
  const area = Number(c.area_km2).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const land = denRank
    ? `면적은 ${area}km², 인구밀도는 1km²당 ${num(c.density)}명이며 전국 ${denRank}위다.`
    : `면적은 ${area}km², 인구밀도는 1km²당 ${num(c.density)}명이다.`;
  return [place, pop, land].filter(Boolean).join(" ");
}
const manwon = (v) => { const n = Math.round(v), eok = Math.floor(n / 10000), rest = n % 10000; return eok ? `${eok}억${rest ? " " + num(rest) : ""}만원`.replace(/억만원$/, "억원") : `${num(n)}만원`; };
const withData = (key) => cities.filter((c) => c[key] != null && !Number.isNaN(c[key])).length;
const FACTS = [ // in order of preference; a card shows the first four that the city has
  { key: "population", label: "인구", fmt: (v) => `${num(v)}명` },
  { key: "grdp_per_capita_manwon", label: "1인당 GRDP", fmt: manwon },
  { key: "median_age", label: "중위연령", fmt: (v) => `${v.toFixed(1)}세` },
  { key: "apt_price_per_m2_manwon", label: "아파트 ㎡당 값", fmt: (v) => `${num(v)}만원` },
  // ranks in the data run from the highest value down; this one is shown from the lowest up and says so
  { key: "extinction_risk", label: "인구 재생산 지표", fmt: (v) => v.toFixed(2), rank: (r, n) => `낮은 순 ${n - r + 1}위` },
].map((f) => ({ ...f, total: withData(f.key) }));
function factsOf(c) {
  const out = [], missing = [];
  for (const f of FACTS) {
    const v = c[f.key];
    if (v == null || Number.isNaN(v)) { if (out.length + missing.length < 4) missing.push(f.label); continue; }
    if (out.length === 4) break;
    const r = c.ranks?.[f.key];
    out.push({ label: f.label, value: f.fmt(v), rank: r ? (f.rank ? f.rank(r, f.total) : `전국 ${r}위`) : "", short: r ? (f.rank ? f.rank(r, f.total) : `${r}위`) : "", period: String(vintages[f.key] ?? "") });
  }
  return { facts: out, missing };
}
const provinceLine = (c) => { const p = provById[c.province]; return p && p.name !== c.name ? p.name : ""; };
const clip = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).trimEnd() + "…");
const ogTitle = (lead) => (`${lead} — ${site.name}`.length <= 40 ? `${lead} — ${site.name}` : clip(lead, 40));

// ---- redirect targets (formats from web/js/hashstate.js: formatHash) ----
const cityHash = (id) => `#l=terrain&c=${encodeURIComponent(id)}`; // the app's default lens with the city panel open
const sceneHash = (id) => `#s=${encodeURIComponent(id)}`;

// ---- pages ----
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
function pageHtml({ kind, id, heading, title, description, paragraphs, alt, hash, linkText, image }) {
  const url = abs(`/${kind}/${id}/`), app = abs("/") + hash, img = abs(image);
  // people go straight on to the app (keeping any ?utm… the link carried); crawlers do not run this and read the tags
  const go = `location.replace(${JSON.stringify(abs("/"))}+location.search+${JSON.stringify(hash)})`;
  const blocks = paragraphs?.length ? paragraphs.filter(Boolean) : [description];
  const paras = blocks.map((t, i) => `<p${blocks.length > 1 && i === 0 ? ' class="lead"' : ""}>${esc(t)}</p>`).join("\n");
  // the lead colour is only on city pages, so scene pages stay byte-for-byte the same
  const leadCss = blocks.length > 1 ? `p.lead{color:${palette.pearl}}` : "";
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(site.name)}">
<meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="${W}">
<meta property="og:image:height" content="${H}">
<meta property="og:image:alt" content="${esc(alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(img)}">
<meta name="twitter:image:alt" content="${esc(alt)}">
<meta name="theme-color" content="${palette.lacquer}">
<script>${go}</script>
<style>html{color-scheme:dark}body{margin:0;min-height:100vh;display:grid;place-items:center;background:${palette.lacquer};color:${palette.pearl};font:16px/1.6 Pretendard,system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif}main{max-width:34em;padding:24px}h1{font-size:24px;margin:0 0 8px}p{margin:0 0 16px;color:${palette.pearlDim}}${leadCss}a{color:${palette.nacre}}</style>
</head>
<body>
<main>
<h1>${esc(heading)}</h1>
${paras}
<p><a href="${esc(app)}">${esc(linkText)}</a></p>
</main>
</body>
</html>
`;
}

// ---- PNG: decode what Chromium wrote, cut to a palette, write an indexed PNG ----
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function decodePng(buf) {
  let p = 8, width = 0, height = 0, type = 0;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), name = buf.toString("latin1", p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (name === "IHDR") { width = data.readUInt32BE(0); height = data.readUInt32BE(4); type = data[9]; if (data[8] !== 8 || (type !== 2 && type !== 6) || data[12]) throw new Error("unexpected PNG format"); }
    else if (name === "IDAT") idat.push(data);
    p += 12 + len;
  }
  const bpp = type === 6 ? 4 : 3, stride = width * bpp, raw = inflateSync(Buffer.concat(idat)), px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride, up = dst - stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[dst + x - bpp] : 0, b = y ? px[up + x] : 0, c = x >= bpp && y ? px[up + x - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[dst + x] = v & 255;
    }
  }
  return { width, height, bpp, px };
}
// median cut over the distinct colours (weighted by how many pixels use each); no dithering, so flat areas stay flat
function quantise({ width, height, bpp, px }, maxColours) {
  const n = width * height, keys = new Int32Array(n), count = new Map();
  for (let i = 0, o = 0; i < n; i++, o += bpp) { const k = (px[o] << 16) | (px[o + 1] << 8) | px[o + 2]; keys[i] = k; count.set(k, (count.get(k) || 0) + 1); }
  const colours = [...count].map(([k, w]) => [k >> 16, (k >> 8) & 255, k & 255, w, k]);
  let boxes = [colours];
  const span = (box) => { let best = 0, axis = 0; for (let a = 0; a < 3; a++) { let lo = 255, hi = 0; for (const c of box) { if (c[a] < lo) lo = c[a]; if (c[a] > hi) hi = c[a]; } if (hi - lo > best) { best = hi - lo; axis = a; } } return [best, axis]; };
  while (boxes.length < maxColours) {
    let pick = -1, score = 0, axis = 0;
    boxes.forEach((box, i) => { if (box.length < 2) return; const [d, a] = span(box); let w = 0; for (const c of box) w += c[3]; const s = d * d * Math.sqrt(w); if (s > score) { score = s; pick = i; axis = a; } });
    if (pick < 0) break;
    const box = boxes[pick].slice().sort((p, q) => p[axis] - q[axis] || p[4] - q[4]);
    let total = 0; for (const c of box) total += c[3];
    let acc = 0, cut = 1;
    for (let i = 0; i < box.length - 1; i++) { acc += box[i][3]; if (acc >= total / 2) { cut = i + 1; break; } cut = i + 1; }
    boxes.splice(pick, 1, box.slice(0, cut), box.slice(cut));
  }
  const pal = Buffer.alloc(boxes.length * 3), index = new Map();
  boxes.forEach((box, i) => { let r = 0, g = 0, b = 0, w = 0; for (const c of box) { r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; w += c[3]; index.set(c[4], i); } pal[i * 3] = Math.round(r / w); pal[i * 3 + 1] = Math.round(g / w); pal[i * 3 + 2] = Math.round(b / w); });
  const rows = Buffer.alloc((width + 1) * height);
  for (let y = 0, i = 0; y < height; y++) { let o = y * (width + 1) + 1; for (let x = 0; x < width; x++) rows[o++] = index.get(keys[i++]); }
  const chunk = (name, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(name, 4, "latin1"); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 3;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("PLTE", pal), chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}
function optimise(shot) {
  const img = decodePng(shot);
  if (img.width !== W || img.height !== H) throw new Error(`card is ${img.width}×${img.height}, expected ${W}×${H}`);
  let out = null;
  for (const k of [256, 128, 64]) { out = quantise(img, k); if (out.length <= BUDGET) break; }
  return out;
}

// ---- card template (one page, reused for every card) ----
const CARD_HTML = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@400;700&display=swap">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<style>
:root { --lacquer:${palette.lacquer}; --lacquer-2:${palette.lacquer2}; --lacquer-3:${palette.lacquer3}; --ink:${palette.ink}; --line-strong:${palette.lineStrong}; --pearl:${palette.pearl}; --pearl-dim:${palette.pearlDim}; --nacre:${palette.nacre}; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: ${W}px; height: ${H}px; overflow: hidden; background: var(--lacquer); }
body { position: relative; color: var(--pearl); font-family: "Pretendard Variable", Pretendard, system-ui, sans-serif; font-variant-numeric: tabular-nums; -webkit-font-smoothing: antialiased; word-break: keep-all; }
.batang { font-family: "Gowun Batang", "Nanum Myeongjo", serif; font-weight: 700; }
#map, #bg { position: absolute; inset: 0; width: ${W}px; height: ${H}px; display: block; }
.brand { position: absolute; left: 200px; top: 44px; display: flex; align-items: center; gap: 12px; white-space: nowrap; }
.brand svg { flex: none; }
.brand b { font-size: 26px; line-height: 1; }
.brand span { font-size: 18px; color: var(--pearl-dim); margin-left: 6px; }
.foot { position: absolute; left: 200px; top: 560px; width: 620px; font-size: 17px; line-height: 1.4; color: var(--pearl-dim); }
/* everything that must survive KakaoTalk's centre 800×400 crop sits inside x 200–1000, y 115–515 */
.city { position: absolute; left: 200px; top: 115px; width: 424px; height: 400px; display: flex; flex-direction: column; justify-content: center; }
.prov { display: flex; align-items: center; gap: 10px; font-size: 22px; font-weight: 500; color: var(--pearl-dim); white-space: nowrap; height: 30px; }
.name { font-size: 68px; line-height: 1.2; white-space: nowrap; margin: 2px 0 22px; }
.facts { display: grid; grid-template-columns: 204px 204px; column-gap: 16px; row-gap: 20px; }
.fact .l { font-size: 19px; color: var(--pearl-dim); line-height: 1.3; }
.fact .v { font-size: 31px; font-weight: 600; line-height: 1.25; white-space: nowrap; }
.fact .r { font-size: 19px; line-height: 1.3; white-space: nowrap; color: var(--pearl-dim); }
.fact .r b { color: var(--nacre); font-weight: 600; margin-right: 8px; }
.inset { position: absolute; left: 1044px; top: 452px; width: 128px; height: 138px; background: var(--ink); border: 1px solid var(--line-strong); border-radius: 8px; overflow: hidden; }
.inset canvas { display: block; }
.scene { position: absolute; left: 200px; top: 115px; width: 372px; height: 400px; padding: 26px 28px; background: color-mix(in srgb, var(--lacquer) 94%, transparent); border: 1px solid var(--line-strong); border-radius: 8px; display: flex; flex-direction: column; }
.scene .sb { display: flex; align-items: center; gap: 9px; font-size: 19px; white-space: nowrap; }
.scene .sb b { line-height: 1; }
.scene .kind { font-size: 17px; font-weight: 600; color: var(--nacre); margin-top: 26px; }
.scene h1 { font-size: 40px; line-height: 1.24; margin: 6px 0 14px; }
.scene p { font-size: 19px; line-height: 1.5; color: var(--pearl-dim); overflow: hidden; flex: 0 1 auto; min-height: 0; }
.scene .src { margin-top: auto; padding-top: 10px; font-size: 15px; color: var(--pearl-dim); white-space: nowrap; }
[hidden] { display: none !important; }
</style></head>
<body>
<canvas id="map" width="${W}" height="${H}"></canvas>
<img id="bg" alt="" hidden>
<div id="city-card" hidden>
  <div class="brand"><svg width="26" height="26" viewBox="0 0 26 26"><polygon points="13,1.5 23,7.25 23,18.75 13,24.5 3,18.75 3,7.25" fill="none" stroke="${palette.nacre}" stroke-width="2.5"/><polygon points="13,8 17.3,10.5 17.3,15.5 13,18 8.7,15.5 8.7,10.5" fill="${palette.nacre}"/></svg><b class="batang" id="c-brand"></b><span id="c-tag"></span></div>
  <div class="city">
    <div class="prov" id="c-prov"></div>
    <div class="name batang" id="c-name"></div>
    <div class="facts" id="c-facts"></div>
  </div>
  <div class="foot" id="c-foot"></div>
  <div class="inset"><canvas id="inset" width="126" height="136"></canvas></div>
</div>
<div id="scene-card" hidden>
  <div class="scene">
    <div class="sb"><svg width="20" height="20" viewBox="0 0 26 26"><polygon points="13,1.5 23,7.25 23,18.75 13,24.5 3,18.75 3,7.25" fill="none" stroke="${palette.nacre}" stroke-width="2.5"/><polygon points="13,8 17.3,10.5 17.3,15.5 13,18 8.7,15.5 8.7,10.5" fill="${palette.nacre}"/></svg><b class="batang" id="s-brand"></b></div>
    <div class="kind">장면</div>
    <h1 class="batang" id="s-title"></h1>
    <p id="s-cap"></p>
    <div class="src" id="s-src"></div>
  </div>
</div>
<script>
const C = ${JSON.stringify(palette)}, CW = ${W}, CH = ${H}, S3 = Math.sqrt(3);
let WD = null, land = null;
const $ = (s) => document.querySelector(s);
const settle = async () => { document.body.offsetHeight; await document.fonts.ready; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); await document.fonts.ready; };
const fit = (el, min) => { el.style.fontSize = ""; let s = parseFloat(getComputedStyle(el).fontSize); while (s > min && el.scrollWidth > el.clientWidth) { s -= 1; el.style.fontSize = s + "px"; } }; // shrink one line until it fits its box

async function loadWorld() {
  const w = await (await fetch("data/world3.json")).json();
  const n = w.cells_delta.length, id = new Int32Array(n), x = new Float32Array(n), y = new Float32Array(n), at = new Int32Array(w.cols * w.rows).fill(-1);
  for (let i = 0, acc = 0; i < n; i++) { acc += w.cells_delta[i]; id[i] = acc; const col = acc % w.cols, row = (acc / w.cols) | 0; x[i] = S3 * (col + 0.5 * (row & 1)); y[i] = 1.5 * row; at[acc] = i; }
  WD = { n, id, x, y, at, cols: w.cols, rows: w.rows, owner: w.owner, province: w.province };
  // the whole country once, for the locator in the corner
  const k = Math.min(118 / (S3 * (w.cols + 0.5)), 128 / (1.5 * w.rows)), ox = (126 - S3 * (w.cols + 0.5) * k) / 2, oy = (136 - 1.5 * w.rows * k) / 2;
  land = { k, ox, oy, cv: new OffscreenCanvas(126, 136) };
  const g = land.cv.getContext("2d"); g.fillStyle = C.lacquer3;
  const d = Math.max(1, S3 * k);
  for (let i = 0; i < n; i++) g.fillRect(ox + x[i] * k - d / 2, oy + y[i] * k - d / 2, d, d);
  return n;
}
function hexPath(g, cx, cy, r) { g.moveTo(cx, cy - r); for (let a = 1; a < 6; a++) { const t = (Math.PI / 3) * a - Math.PI / 2; g.lineTo(cx + Math.cos(t) * r, cy + Math.sin(t) * r); } g.closePath(); }
// the six neighbours of a cell on a pointy-top grid whose odd rows sit half a cell to the right
const NB = [[[-1, 0], [1, 0], [-1, -1], [0, -1], [-1, 1], [0, 1]], [[-1, 0], [1, 0], [0, -1], [1, -1], [0, 1], [1, 1]]];
function drawCityMap(owner, prov) {
  const g = $("#map").getContext("2d"), { n, id, x, y, at, cols, rows } = WD;
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = C.ink; g.fillRect(0, 0, CW, CH);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, mine = 0;
  for (let i = 0; i < n; i++) if (WD.owner[i] === owner) { mine++; if (x[i] < x0) x0 = x[i]; if (x[i] > x1) x1 = x[i]; if (y[i] < y0) y0 = y[i]; if (y[i] > y1) y1 = y[i]; }
  if (!mine) return { tiles: 0 };
  // the city fits a 330 × 330 box centred at (830, 315); a small city is not blown up past 15 px per cell, so its neighbours show
  const s = Math.min(15, 330 / (x1 - x0 + S3), 330 / (y1 - y0 + 2)), tx = 830 - ((x0 + x1) / 2) * s, ty = 315 - ((y0 + y1) / 2) * s;
  const seen = [];
  for (let i = 0; i < n; i++) { const px = x[i] * s + tx, py = y[i] * s + ty; if (px > -s && px < CW + s && py > -s && py < CH + s) seen.push(i); }
  const pass = (test, fill, r) => { g.beginPath(); for (const i of seen) if (test(i)) hexPath(g, x[i] * s + tx, y[i] * s + ty, r); g.fillStyle = fill; g.fill(); };
  pass((i) => WD.owner[i] !== owner && WD.province[i] !== prov, C.lacquer2, s + 0.6);
  pass((i) => WD.owner[i] !== owner && WD.province[i] === prov, C.lacquer3, s + 0.6);
  // hairlines between neighbouring 시군구
  if (s >= 2.5) {
    g.beginPath();
    for (const i of seen) {
      const col = id[i] % cols, row = (id[i] / cols) | 0;
      for (const [dc, dr] of NB[row & 1]) {
        const c2 = col + dc, r2 = row + dr; if (c2 < 0 || c2 >= cols || r2 < 0 || r2 >= rows) continue;
        const j = at[r2 * cols + c2]; if (j <= i || WD.owner[j] === WD.owner[i]) continue;
        const dx = (x[j] - x[i]) / S3, dy = (y[j] - y[i]) / S3, mx = (x[i] + x[j]) / 2 * s + tx, my = (y[i] + y[j]) / 2 * s + ty;
        g.moveTo(mx - dy * s / 2, my + dx * s / 2); g.lineTo(mx + dy * s / 2, my - dx * s / 2);
      }
    }
    g.strokeStyle = C.ink; g.lineWidth = s >= 8 ? 1.5 : 1; g.lineCap = "round"; g.stroke();
  }
  // the city itself, one cell at a time when the cells are large enough to read
  pass((i) => WD.owner[i] === owner, C.nacre, s >= 7 ? s - 1 : s + 0.5);
  // locator
  const q = $("#inset").getContext("2d"); q.clearRect(0, 0, 126, 136); q.drawImage(land.cv, 0, 0);
  const d = Math.max(1.6, S3 * land.k); let mx = 0, my = 0;
  q.fillStyle = C.nacre;
  for (let i = 0; i < n; i++) if (WD.owner[i] === owner) { const px = land.ox + x[i] * land.k, py = land.oy + y[i] * land.k; q.fillRect(px - d / 2, py - d / 2, d, d); mx += px; my += py; }
  q.beginPath(); q.arc(mx / mine, my / mine, 8, 0, Math.PI * 2); q.strokeStyle = C.pearl; q.lineWidth = 1.5; q.stroke();
  return { tiles: mine, scale: +s.toFixed(2) };
}
// only the Hangul is tested: a space or digit may come from a subset face the text never needed loading
const fontsOk = (title, body) => { const ko = (t) => String(t).replace(/[^\uac00-\ud7a3]/g, "") || "\uac00"; return document.fonts.check('700 40px "Gowun Batang"', ko(title)) && document.fonts.check('600 20px "Pretendard Variable"', ko(body)); };
const escH = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
async function renderCity(d) {
  $("#scene-card").hidden = true; $("#bg").hidden = true; $("#city-card").hidden = false; $("#map").hidden = false;
  $("#c-brand").textContent = d.site.name; $("#c-tag").textContent = d.site.tagline;
  const badge = '<svg width="22" height="22" viewBox="0 0 22 22"><polygon points="11,1 19.7,6 19.7,16 11,21 2.3,16 2.3,6" fill="' + d.color + '"/></svg>';
  const line = [d.province, d.title].filter(Boolean).map(escH).join('<span style="opacity:.55">·</span>');
  $("#c-prov").innerHTML = line ? badge + '<span style="display:flex;gap:10px">' + line + "</span>" : ""; $("#c-prov").hidden = !line;
  const name = $("#c-name"); name.textContent = d.name;
  $("#c-facts").innerHTML = d.facts.map((f) => '<div class="fact"><div class="l">' + escH(f.label) + '</div><div class="v">' + escH(f.value) + '</div><div class="r">' + (f.rank ? "<b>" + escH(f.rank) + "</b>" : "") + escH(f.period) + "</div></div>").join("");
  $("#c-foot").textContent = d.foot;
  const info = drawCityMap(d.owner, d.prov);
  await settle();
  fit(name, 40);
  for (const el of document.querySelectorAll(".fact .v, .fact .r")) fit(el, 15);
  fit($("#c-prov"), 16);
  await settle();
  return { ...info, fonts: fontsOk(d.name, d.foot + d.province + d.title) };
}
async function renderScene(d) {
  $("#city-card").hidden = true; $("#map").hidden = true; $("#scene-card").hidden = false;
  const bg = $("#bg"); bg.hidden = false; bg.src = d.image; await bg.decode();
  $("#s-brand").textContent = d.site.name; $("#s-title").textContent = d.title; $("#s-src").textContent = d.foot;
  const cap = $("#s-cap"); cap.style.fontSize = ""; cap.textContent = d.caption;
  await settle();
  // the caption takes what is left of the panel; step its size down until every line shows
  const cut = () => cap.scrollHeight > cap.clientHeight + 1;
  let s = 19; while (s > 15 && cut()) { s -= 1; cap.style.fontSize = s + "px"; }
  await settle();
  return { overflow: cut(), fonts: fontsOk(d.title, d.caption) };
}
</script></body></html>`;

// ---- a static server over web/ (plus the card template), so the build does not depend on a dev server ----
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".xml": "application/xml", ".txt": "text/plain; charset=utf-8", ".webp": "image/webp", ".jpg": "image/jpeg", ".woff2": "font/woff2" };
function serve() {
  const server = createServer(async (req, res) => {
    try {
      const u = new URL(req.url, "http://x");
      if (u.pathname === "/__card") { res.writeHead(200, { "content-type": MIME[".html"] }); return res.end(CARD_HTML); }
      let file = path.normalize(path.join(WEB, decodeURIComponent(u.pathname)));
      if (!file.startsWith(WEB)) { res.writeHead(403); return res.end(); }
      if (existsSync(file) && (await stat(file)).isDirectory()) file = path.join(file, "index.html");
      const body = await readFile(file);
      res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" }); res.end(body);
    } catch { res.writeHead(404); res.end("not found"); }
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok({ server, origin: `http://127.0.0.1:${server.address().port}` })));
}

// ---- writing: only when the bytes differ, so a rerun changes nothing ----
const stats = { written: 0, same: 0, removed: 0 };
async function put(file, data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data, "utf8");
  if (!Buffer.isBuffer(data) && BANNED.test(data)) throw new Error(`${path.relative(ROOT, file)}: a banned word got into the output`);
  try { if ((await readFile(file)).equals(buf)) { stats.same++; return; } } catch { /* new file */ }
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, buf); stats.written++;
}
const version = (buf) => createHash("sha1").update(buf).digest("hex").slice(0, 8);
async function imageRef(kind, id) { // "/og/c/11680.png?v=1a2b3c4d": the query changes when the card does, so previews refresh
  const rel = `/og/${kind}/${id}.png`;
  try { return `${rel}?v=${version(await readFile(path.join(WEB, rel)))}`; } catch { return null; }
}

// ---- build ----
const t0 = Date.now();
const SOURCE = "자료: 통계청 · 행정안전부 · 국토교통부 등 공개 통계";
const cityJobs = cities.filter((c) => ID_OK.test(c.id) && want(c.id)).map((c) => ({ c, ...factsOf(c) }));
const notes = [], over = [], skipped = [];
let scenes = [], scenesKnown = false;
const sizes = { c: [], s: [] };

const { server, origin } = await serve();
const { chromium } = createRequire(path.join(ROOT, "tests", "package.json"))("playwright");
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, reducedMotion: "reduce", locale: "ko-KR" });
  // third-party logos (지자체·기업·대학 CI) are drawn on the app's map; a card must not carry them
  await ctx.route(/\/data\/(logos|institutions)\.json(\?.*)?$/, (r) => r.fulfill({ status: 404, body: "" }));
  await ctx.route(/\/assets\/logos\//, (r) => r.abort());

  // scenes: titles and captions are computed by the app from the loaded data, so ask the app
  const sceneWanted = !only.size || [...only].some((id) => !cities.some((c) => c.id === id));
  let app = null;
  if (sceneWanted) {
    app = await ctx.newPage();
    await app.setViewportSize({ width: 240 + W, height: 48 + H + 40 });
    const errors = []; app.on("pageerror", (e) => errors.push(e.message));
    await app.goto(`${origin}/#terrain`);
    await app.waitForFunction(() => window.__app?.scenes && window.__app.G, null, { timeout: 45000 }).catch(() => { throw new Error(`the app did not start (${errors[0] || "no window.__app"}); scene pages need it`); });
    scenes = (await app.evaluate(() => window.__app.scenes.map((s) => ({ id: s.id, title: s.title, caption: s.caption, framed: !!s.frame })))).filter((s) => ID_OK.test(s.id));
    scenesKnown = true;
    // titles and captions are the app's; one that still carries a banned word gets no card and no page
    for (const s of scenes) if (BANNED.test(`${s.title} ${s.caption}`)) skipped.push(s.id);
    scenes = scenes.filter((s) => !skipped.includes(s.id));
  }
  const sceneJobs = scenes.filter((s) => want(s.id));
  for (const id of only) if (!cities.some((c) => c.id === id) && !scenes.some((s) => s.id === id) && !skipped.includes(id)) notes.push(`--only ${id}: no such city or scene`);

  if (!pagesOnly && (cityJobs.length || sceneJobs.length)) {
    const card = await ctx.newPage();
    await card.goto(`${origin}/__card`);
    await card.evaluate(() => loadWorld());
    const shoot = async (kind, id) => {
      const out = optimise(await card.screenshot({ type: "png", clip: { x: 0, y: 0, width: W, height: H } }));
      if (out.length > BUDGET) over.push(`og/${kind}/${id}.png ${(out.length / 1024).toFixed(0)} KB`);
      sizes[kind].push(out.length);
      await put(path.join(WEB, "og", kind, `${id}.png`), out);
    };
    for (const { c, facts, missing } of cityJobs) {
      const words = [c.name, provinceLine(c), c.title?.name || "", SOURCE, site.name, site.tagline, ...facts.flatMap((f) => [f.label, f.value, f.rank, f.period])].join(" ");
      if (BANNED.test(words)) throw new Error(`${c.id} ${c.name}: a banned word got into the card text`);
      const info = await card.evaluate((d) => renderCity(d), {
        name: c.name, province: provinceLine(c), title: c.title?.name || "", color: PROV_COLORS[c.province] || palette.nacre, facts,
        owner: sortedCityIds.indexOf(c.id), prov: sortedProvIds.indexOf(c.province), site: { name: site.name, tagline: site.tagline },
        foot: `${SOURCE} · 순위는 전국 시·군·구 ${cities.length}곳 기준`,
      });
      if (!info.fonts) throw new Error(`web fonts did not load for ${c.name}; cards need Gowun Batang and Pretendard (network?)`);
      if (!info.tiles) notes.push(`${c.id} ${c.name}: no tiles in world3.json, card has no map`);
      if (missing.length) notes.push(`${c.id} ${c.name}: ${missing.join(", ")} 없음 → 다음 항목으로 대체 (${facts.map((f) => f.label).join(", ")})`);
      await shoot("c", c.id);
    }
    for (const s of sceneJobs) {
      // the real map for this scene, with the subject placed right of the text panel: framed scenes in a 420 × 420
      // box centred at (795, 315), whole-country scenes in 420 × 570. Only the two map canvases are copied, so no
      // interface chrome gets in.
      const image = await app.evaluate(async ({ id, W, H, left }) => {
        const A = window.__app; if (!A.openScene(id)) return null;
        await document.fonts.ready;
        const sc = A.scenes.find((x) => x.id === id), xs = [], ys = [];
        if (sc.frame) { for (const cid of sc.frame) for (const i of A.cities.find((c) => c.id === cid)?.cells || []) { xs.push(A.G.cx[i]); ys.push(A.G.cy[i]); } }
        if (!xs.length) for (let i = 0; i < A.G.cx.length; i++) { xs.push(A.G.cx[i]); ys.push(A.G.cy[i]); }
        xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
        const q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
        const x0 = q(xs, 0.01) - 1, x1 = q(xs, 0.99) + 1, y0 = q(ys, 0.01) - 1, y1 = q(ys, 0.99) + 1, bw = 420, bh = sc.frame ? 420 : 570;
        A.cam.s = Math.min(60, Math.max(0.5, Math.min(bw / (x1 - x0), bh / (y1 - y0))));
        A.cam.x = (x0 + x1) / 2 - (left + 795) / A.cam.s; A.cam.y = (y0 + y1) / 2 - 315 / A.cam.s;
        A.draw();
        const frames = (n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
        await frames(3); await new Promise((r) => setTimeout(r, 350)); await document.fonts.ready; A.draw(); await frames(3);
        const out = document.createElement("canvas"); out.width = W; out.height = H;
        const g = out.getContext("2d");
        for (const sel of ["#map", "#flow-layer"]) { const cv = document.querySelector(sel); if (cv && cv.width) g.drawImage(cv, left, 0, W, H, 0, 0, W, H); }
        return out.toDataURL("image/png");
      }, { id: s.id, W, H, left: 240 });
      if (!image) { notes.push(`${s.id}: the app would not open this scene`); continue; }
      const info = await card.evaluate((d) => renderScene(d), { image, title: s.title, caption: s.caption, site: { name: site.name }, foot: SOURCE.replace(/ · /g, "·") });
      if (!info.fonts) throw new Error(`web fonts did not load for scene ${s.id}`);
      if (info.overflow) notes.push(`${s.id}: caption does not fit the panel even at the smallest size`);
      await shoot("s", s.id);
    }
  }

  // pages
  for (const { c, facts } of cityJobs) {
    const image = await imageRef("c", c.id);
    if (!image) { notes.push(`${c.id} ${c.name}: no card image yet, page skipped (run without --pages)`); continue; }
    const where = provinceLine(c), figures = facts.map((f) => `${f.label} ${f.value}${f.short ? `(${f.short})` : ""}`).join(", ");
    const factLine = `${where && !c.name.startsWith(provById[c.province]?.short || "\0") ? where + " " : ""}${c.name}${c.title?.name ? ` · ${c.title.name}` : ""}. ${figures}. 전국 시·군·구 ${cities.length}곳 가운데 순위.`;
    const summary = citySummary(c);
    await put(path.join(WEB, "c", c.id, "index.html"), pageHtml({
      kind: "c", id: c.id, heading: c.name, title: ogTitle(c.name), image, hash: cityHash(c.id), linkText: `지도에서 ${c.name} 보기`,
      description: summary || factLine, paragraphs: summary ? [summary, factLine] : undefined,
      alt: `${c.name} 카드: 지도 위 위치, ${facts.map((f) => f.label).join(", ")}`,
    }));
  }
  for (const s of scenes.filter((x) => want(x.id))) {
    const image = await imageRef("s", s.id);
    if (!image) { notes.push(`${s.id}: no card image yet, page skipped`); continue; }
    await put(path.join(WEB, "s", s.id, "index.html"), pageHtml({
      kind: "s", id: s.id, heading: s.title, title: ogTitle(s.title), image, hash: sceneHash(s.id), linkText: `지도에서 ‘${s.title}’ 장면 보기`,
      description: clip(s.caption, 150), alt: `‘${s.title}’ 장면 카드: 지도와 설명`,
    }));
  }
} finally { await browser.close(); server.close(); }

// ---- full runs also drop what no longer exists and rewrite the sitemap and robots ----
const ls = async (dir) => { try { return await readdir(path.join(WEB, dir)); } catch { return []; } };
if (!only.size) {
  const keep = { c: new Set(cities.map((c) => c.id)), s: scenesKnown ? new Set(scenes.map((s) => s.id)) : null };
  for (const kind of ["c", "s"]) {
    if (!keep[kind]) continue;
    for (const name of await ls(kind)) if (ID_OK.test(name) && !keep[kind].has(name)) { await rm(path.join(WEB, kind, name), { recursive: true }); stats.removed++; }
    for (const name of await ls(`og/${kind}`)) if (name.endsWith(".png") && !keep[kind].has(name.slice(0, -4))) { await rm(path.join(WEB, "og", kind, name)); stats.removed++; }
  }
}
if (!only.size) {
  const has = async (kind, id) => existsSync(path.join(WEB, kind, id, "index.html"));
  const sceneIds = scenesKnown ? scenes.map((s) => s.id) : (await ls("s")).filter((n) => ID_OK.test(n)).sort();
  const locs = ["/"];
  for (const c of cities) if (await has("c", c.id)) locs.push(`/c/${c.id}/`);
  for (const id of sceneIds) if (await has("s", id)) locs.push(`/s/${id}/`);
  const root = base || PLACEHOLDER;
  await put(path.join(WEB, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n${base ? "" : "<!-- base_url in site.json is empty: the address below is a placeholder. Set base_url and run tools/build_share.mjs --pages -->\n"}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${locs.map((l) => `  <url><loc>${esc(root + l)}</loc></url>`).join("\n")}\n</urlset>\n`);
  await put(path.join(WEB, "robots.txt"), `User-agent: *\nAllow: /\n${base ? `\nSitemap: ${base}/sitemap.xml\nSitemap: ${base}/sitemap-areas.xml\n` : "\n# Sitemap: add once base_url is set in site.json (tools/build_share.mjs --pages writes it)\n"}`);
}

// ---- summary ----
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
const sum = (a) => a.reduce((x, y) => x + y, 0);
let ogBytes = 0, ogFiles = 0;
for (const kind of ["c", "s"]) for (const name of await ls(`og/${kind}`)) { ogBytes += (await stat(path.join(WEB, "og", kind, name))).size; ogFiles++; }
console.log(`\n${site.name} — share build${only.size ? ` (--only ${[...only].join(",")})` : ""}${pagesOnly ? " (--pages)" : ""}`);
console.log(`  cities ${cityJobs.length} / ${cities.length}, scenes ${scenes.filter((s) => want(s.id)).length} / ${scenesKnown ? scenes.length : "?"}`);
for (const kind of ["c", "s"]) if (sizes[kind].length) console.log(`  og/${kind}: ${sizes[kind].length} cards, ${kb(sum(sizes[kind]))} total, mean ${kb(sum(sizes[kind]) / sizes[kind].length)}, largest ${kb(Math.max(...sizes[kind]))}`);
console.log(`  web/og now holds ${ogFiles} files, ${(ogBytes / 1048576).toFixed(1)} MB`);
console.log(`  files written ${stats.written}, unchanged ${stats.same}, removed ${stats.removed}`);
console.log(`  links: ${base ? base : "root-relative (base_url is empty; sitemap uses a placeholder)"}`);
if (skipped.length) console.log(`  scenes skipped (banned word in the app's title or caption; no card, no page): ${skipped.join(", ")}`);
if (over.length) console.log(`  over the ${kb(BUDGET)} budget:\n    ${over.join("\n    ")}`);
if (notes.length) console.log(`  notes:\n    ${notes.join("\n    ")}`);
console.log(`  ${((Date.now() - t0) / 1000).toFixed(1)} s`);
if (over.length || notes.some((n) => /no such|would not open|does not fit|no tiles/.test(n))) process.exitCode = 1;
