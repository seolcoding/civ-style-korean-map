// 세계유산 3D 모형을 미리 렌더링한다 (server-side bake).
//
//   node tools/bake_wonders.mjs                    all 17 sites
//   node tools/bake_wonders.mjs --only jongmyo     one or more slugs (comma separated or repeated)
//   node tools/bake_wonders.mjs --still out.png   also write a contact sheet of the first frames (for review)
//
// Each model in web/js/wondermodels.js is rendered with three.js in headless Chromium (WebGL on SwiftShader, no GPU
// needed) from FRAMES camera angles around it, and the frames are packed into one transparent WebP sprite sheet:
// web/assets/wonders/<slug>.webp. web/data/wonders3d.json records the sheet layout and a content hash per file, so
// the app's links change whenever a sheet does (the /assets/* cache is a week long). The app only ever downloads the
// picture; three.js is fetched only when someone asks to turn the model by hand.
//
// No dependencies of its own: Playwright comes from tests/node_modules (or a global install), three.js from web/vendor.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WEB = path.join(ROOT, "web");
const OUT = path.join(WEB, "assets", "wonders");
const MANIFEST = path.join(WEB, "data", "wonders3d.json");
const FRAMES = 36, COLS = 6, FW = 480, FH = 360, QUALITY = 0.86;
const BUILD_FRAMES = 36, BUILD_COLS = 6, BUILD_QUALITY = 0.78; // the stacking intro (wonderbuild.js), for slugs in BUILD
const THREE_URL = "/vendor/three-0.170.0.module.min.js";

const argv = process.argv.slice(2);
const only = new Set();
let still = null;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "--only") for (const id of String(argv[++i] || "").split(",")) { if (id.trim()) only.add(id.trim()); }
  else if (argv[i] === "--still") still = path.resolve(argv[++i]);
  else if (argv[i] === "--help" || argv[i] === "-h") { console.log("usage: node tools/bake_wonders.mjs [--only <slug>[,<slug>…]] [--still <file.png>]"); process.exit(0); }
  else { console.error(`unknown argument: ${argv[i]}`); process.exit(2); }
}

const BAKE_HTML = `<!doctype html><html><body style="margin:0;background:transparent">
<canvas id="c" width="${FW}" height="${FH}"></canvas>
<script type="module">
import * as THREE from "${THREE_URL}";
import { stageWonder, makeRenderer, SLUGS, MODEL_VERSION } from "/js/wondermodels.js";
import { stageBuild, BUILD, BUILD_VERSION } from "/js/wonderbuild.js";
const renderer = makeRenderer(THREE, document.getElementById("c"));
renderer.setPixelRatio(1); renderer.setSize(${FW}, ${FH}, false); renderer.localClippingEnabled = true;
window.SLUGS = SLUGS; window.MODEL_VERSION = MODEL_VERSION; window.BUILD = BUILD; window.BUILD_VERSION = BUILD_VERSION;
window.bakeBuild = (slug, frames, cols, q) => {
  const { scene, camera, set, count } = stageBuild(THREE, slug, { aspect: ${FW} / ${FH} });
  const rows = Math.ceil(frames / cols), sheet = document.createElement("canvas");
  sheet.width = cols * ${FW}; sheet.height = rows * ${FH};
  const g = sheet.getContext("2d");
  for (let f = 0; f < frames; f++) {
    set(f / (frames - 1));
    renderer.render(scene, camera);
    g.drawImage(renderer.domElement, (f % cols) * ${FW}, Math.floor(f / cols) * ${FH});
  }
  scene.traverse((o) => { o.geometry?.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m?.map?.dispose(); m?.dispose(); }); });
  return { url: sheet.toDataURL("image/webp", q), count };
};
window.bake = (slug, frames, cols, q) => {
  const { scene, camera, aim } = stageWonder(THREE, slug, { aspect: ${FW} / ${FH} });
  const rows = Math.ceil(frames / cols), sheet = document.createElement("canvas");
  sheet.width = cols * ${FW}; sheet.height = rows * ${FH};
  const g = sheet.getContext("2d");
  for (let f = 0; f < frames; f++) {
    aim((f / frames) * Math.PI * 2);
    renderer.render(scene, camera);
    g.drawImage(renderer.domElement, (f % cols) * ${FW}, Math.floor(f / cols) * ${FH});
  }
  scene.traverse((o) => { o.geometry?.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m?.map?.dispose(); m?.dispose(); }); });
  return sheet.toDataURL("image/webp", q);
};
window.ready = true;
</script></body></html>`;

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8" };
function serve() {
  const server = createServer(async (req, res) => {
    try {
      const u = new URL(req.url, "http://x");
      if (u.pathname === "/__bake") { res.writeHead(200, { "content-type": MIME[".html"] }); return res.end(BAKE_HTML); }
      const file = path.normalize(path.join(WEB, decodeURIComponent(u.pathname)));
      if (!file.startsWith(WEB) || !existsSync(file) || (await stat(file)).isDirectory()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" }); res.end(await readFile(file));
    } catch { res.writeHead(500); res.end(); }
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok({ server, origin: `http://127.0.0.1:${server.address().port}` })));
}

function loadPlaywright() {
  for (const base of [path.join(ROOT, "tests", "package.json"), import.meta.url]) {
    try { return createRequire(base)("playwright"); } catch { /* next */ }
  }
  try { return createRequire(path.join(process.execPath, "..", "..", "lib", "node_modules", "x.js"))("playwright"); } catch { /* none */ }
  console.error("Playwright not found: run `npm ci` in tests/ first"); process.exit(1);
}

const t0 = Date.now();
const { server, origin } = await serve();
const { chromium } = loadPlaywright();
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
let manifest = { frames: FRAMES, cols: COLS, w: FW, h: FH, sites: {}, build: { frames: BUILD_FRAMES, cols: BUILD_COLS, sites: {} } };
try {
  const old = JSON.parse(await readFile(MANIFEST, "utf8"));
  if (old.frames === FRAMES && old.cols === COLS && old.w === FW && old.h === FH) manifest.sites = old.sites || {};
  if (old.build?.frames === BUILD_FRAMES && old.build?.cols === BUILD_COLS) manifest.build.sites = old.build.sites || {};
} catch { /* first run */ }
try {
  const page = await browser.newPage({ viewport: { width: FW, height: FH }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`${origin}/__bake`);
  await page.waitForFunction(() => window.ready, null, { timeout: 30000 }).catch(() => { throw new Error(`bake page failed: ${errors.join("; ")}`); });
  const slugs = await page.evaluate(() => window.SLUGS), modelVersion = await page.evaluate(() => window.MODEL_VERSION);
  const builds = await page.evaluate(() => window.BUILD);
  manifest.build.version = await page.evaluate(() => window.BUILD_VERSION);
  const unknown = [...only].filter((s) => !slugs.includes(s));
  if (unknown.length) throw new Error(`unknown slug(s): ${unknown.join(", ")} (have: ${slugs.join(", ")})`);
  manifest.model = modelVersion;
  await mkdir(OUT, { recursive: true });
  const firsts = [];
  for (const slug of slugs) {
    if (only.size && !only.has(slug)) continue;
    const t = Date.now();
    const url = await page.evaluate(([s, f, c, q]) => window.bake(s, f, c, q), [slug, FRAMES, COLS, QUALITY]);
    if (errors.length) throw new Error(`${slug}: ${errors.join("; ")}`);
    const buf = Buffer.from(url.split(",")[1], "base64");
    await writeFile(path.join(OUT, `${slug}.webp`), buf);
    const v = createHash("sha1").update(buf).digest("hex").slice(0, 8);
    manifest.sites[slug] = { file: `assets/wonders/${slug}.webp?v=${v}`, bytes: buf.length };
    firsts.push([slug, url]);
    console.log(`${slug.padEnd(12)} ${(buf.length / 1024).toFixed(0).padStart(5)} KB  ${((Date.now() - t) / 1000).toFixed(1)} s`);
    if (builds.includes(slug)) {
      const t1 = Date.now();
      const { url: bu, count } = await page.evaluate(([s, f, c, q]) => window.bakeBuild(s, f, c, q), [slug, BUILD_FRAMES, BUILD_COLS, BUILD_QUALITY]);
      if (errors.length) throw new Error(`${slug} build: ${errors.join("; ")}`);
      const bb = Buffer.from(bu.split(",")[1], "base64");
      await writeFile(path.join(OUT, `${slug}-build.webp`), bb);
      manifest.build.sites[slug] = { file: `assets/wonders/${slug}-build.webp?v=${createHash("sha1").update(bb).digest("hex").slice(0, 8)}`, bytes: bb.length, blocks: count };
      console.log(`${"  + build".padEnd(12)} ${(bb.length / 1024).toFixed(0).padStart(5)} KB  ${((Date.now() - t1) / 1000).toFixed(1)} s  ${count} blocks`);
    }
  }
  manifest.sites = Object.fromEntries(Object.entries(manifest.sites).filter(([s]) => slugs.includes(s)).sort());
  manifest.build.sites = Object.fromEntries(Object.entries(manifest.build.sites).filter(([s]) => builds.includes(s)).sort());
  await writeFile(MANIFEST, JSON.stringify(manifest, null, 1) + "\n");
  if (still && firsts.length) { // contact sheet: the first frame of each sheet baked this run
    const html = `<body style="margin:0;background:#1c1915;display:grid;grid-template-columns:repeat(4,${FW}px)">${firsts.map(([s, u]) => `<div style="width:${FW}px;height:${FH}px;background:url(${u}) 0 0/${COLS * FW}px auto;position:relative"><b style="position:absolute;left:8px;top:6px;color:#f2ead8;font:14px sans-serif">${s}</b></div>`).join("")}</body>`;
    const p2 = await browser.newPage({ viewport: { width: 4 * FW, height: Math.ceil(firsts.length / 4) * FH } });
    await p2.setContent(html); await p2.waitForTimeout(300); await p2.screenshot({ path: still, fullPage: true });
    console.log(`contact sheet → ${path.relative(process.cwd(), still)}`);
  }
} finally { await browser.close(); server.close(); }
console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s → ${path.relative(ROOT, OUT)}, ${path.relative(ROOT, MANIFEST)}`);
