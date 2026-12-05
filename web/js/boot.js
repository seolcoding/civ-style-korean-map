// First paint. This small module is the page's entry: it draws the country from data/tiles/core.bin (terrain, coast,
// borders) as soon as that ~28 KB file is in, puts the city banners on it from cities_core.json, shades the relief when
// elev.bin and pop.bin arrive, and meanwhile fetches what the interactive map needs and loads app.js, which takes the
// canvas over. The loading line (stages.js) says which step is running.
//
//   stage 0  shell (index.html + style.css) · manifest, core.bin, cities_core.json (preloaded by index.html)
//   stage 1  terrain and borders (core.bin), then relief shading (elev.bin, pop.bin, park.bin)
//   stage 2  city banners (cities_core.json)
//   stage 3  interactive: cities.json, provinces.json, nation.json and app.js with the modules a first view needs
//   stage 4  after that, in app.js: layers, routes, time series, catalog lenses, logos, fonts, the remaining modules;
//            per-lens tile arrays are fetched on first use and prefetched when the page is idle
import { worldLoader, geometry, fitCamera, homeCamera, clampCamera, TBASE_OF, builtUpOf, terrainColor, SQ3, pixelRatio, edgePath } from "./world.js";
import { TERRAIN_COLORS, PROV_COLORS } from "./palettes.js";
import { makeMetros, bannerLabel, bannerTag, citySize, measureBanner, paintBanner, paintPin } from "./banner.js";
import { stage, stageFail, handoff } from "./stages.js";

const data = worldLoader();
const coreCities = data.json("cities_core", true);
const canvas = document.getElementById("map");
const UI_BOXES = ["#lens-dock", "#legend", "#scene-strip", "#minimap", "#timebar", "#btn-about", "#hint", "#city-panel"];
const BARE = !location.hash.replace(/^#/, "");
let W = null, G = null, cities = null, metros = null, queued = false, byColor = null;

function paint() {
  queued = false;
  if (handoff.app || !W) return;
  const dpr = pixelRatio(), vw = canvas.clientWidth, vh = canvas.clientHeight;
  if (!vw || !vh) return;
  if (canvas.width !== Math.round(vw * dpr) || canvas.height !== Math.round(vh * dpr)) { canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr); }
  // a bare address opens on 부산 (homeCamera), as app.js will; a link with a view keeps the whole country until app.js restores it
  const cam = clampCamera(BARE ? homeCamera(G, W, vw, vh) : fitCamera(G, vw, vh), G, vw, vh), s = cam.s, zs = s / (W.R / 2500), ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = TERRAIN_COLORS.ocean; ctx.fillRect(0, 0, vw, vh);
  ctx.setTransform(dpr * s, 0, 0, dpr * s, -cam.x * s * dpr, -cam.y * s * dpr);
  // tiles, one path per colour (the same colours as the app's terrain lens; worked out again once the shading is in);
  // small rectangles when zoomed out, and on the zoomed-in first view of 부산 too, where the hexagon outlines took a
  // second (the app redraws them as hexagons a moment later)
  const k = G.corners, grow = 1 + 0.6 / s, tiny = s < 3.2 || BARE, shaded = !!(W.elev && W.pop);
  if (!byColor || byColor.shaded !== shaded) {
    const TBASE = TBASE_OF(W), builtUp = builtUpOf(W);
    byColor = new Map(); byColor.shaded = shaded;
    for (let i = 0; i < G.n; i++) {
      if (W.owner[i] < 0 && W.terrain[i] === 0) continue; // deep ocean = background
      const f = W.owner[i] >= 0 ? terrainColor(W, TBASE, builtUp, i) : `rgb(${TBASE[W.terrain[i]].join(",")})`;
      let a = byColor.get(f); if (!a) byColor.set(f, (a = [])); a.push(i);
    }
  }
  // only the tiles on screen (a first view of 부산 is zoomed in: drawing the whole country there took seconds)
  const X0 = cam.x - 2, X1 = cam.x + vw / s + 2, Y0 = cam.y - 2, Y1 = cam.y + vh / s + 2;
  const on = (i) => G.cx[i] >= X0 && G.cx[i] <= X1 && G.cy[i] >= Y0 && G.cy[i] <= Y1;
  for (const [f, all] of byColor) {
    const arr = all.filter(on);
    ctx.beginPath();
    if (tiny) { const hw = SQ3 / 2 + 0.3 / s; for (const i of arr) ctx.rect(G.cx[i] - hw, G.cy[i] - 0.75 - 0.3 / s, hw * 2, 1.5 + 0.6 / s); }
    else for (const i of arr) { const x = G.cx[i], y = G.cy[i]; ctx.moveTo(x + k[0][0] * grow, y + k[0][1] * grow); for (let j = 1; j < 6; j++) ctx.lineTo(x + k[j][0] * grow, y + k[j][1] * grow); ctx.closePath(); }
    ctx.fillStyle = f; ctx.fill();
  }
  const lines = (arr, style, w) => { ctx.strokeStyle = style; ctx.lineWidth = w / s; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke(edgePath(arr)); };
  if (G.edgesDone) {
    lines(G.coastEdges, "rgba(242,234,216,.55)", zs > 6 ? 1.2 : 0.7);
    if (G.parksDone) { ctx.setLineDash([3 / s, 3 / s]); lines(G.parkEdges, "rgba(170,230,150,.9)", zs > 10 ? 2 : 1.2); ctx.setLineDash([]); }
    if (zs > 3) lines(G.cityEdges, "rgba(20,20,20,.4)", zs > 10 ? 1.2 : 0.6);
    lines(G.provEdges, "rgba(255,248,230,.85)", zs > 10 ? 3 : 1.6);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (cities) paintBanners(ctx, cam, zs, vw, vh);
}
function hint(rel, href) {
  const l = document.createElement("link"); l.rel = rel; l.href = href;
  if (rel === "preload") { l.as = "fetch"; l.crossOrigin = "anonymous"; }
  document.head.append(l);
}
const draw = () => { if (!queued) { queued = true; requestAnimationFrame(paint); } };

// the app's rule for a view with nothing open, at the zoom a first view has: the largest places first, one plate above
// each pin where nothing else sits (metros as one plate when zoomed out, small towns only once closer in)
function paintBanners(ctx, cam, zs, vw, vh) {
  const o = canvas.getBoundingClientRect(), taken = [];
  for (const q of UI_BOXES) { const e = document.querySelector(q); if (!e || e.hidden) continue; const r = e.getBoundingClientRect(); if (r.width && r.height) taken.push([r.left - o.left - 2, r.top - o.top - 2, r.right - o.left + 2, r.bottom - o.top + 2]); }
  const free = (b) => !taken.some((p) => !(b[2] < p[0] || b[0] > p[2] || b[3] < p[1] || b[1] > p[3]));
  const order = (zs < 7 ? [...cities.filter((c) => !c.metro), ...Object.values(metros)] : [...cities]).sort((a, b) => b.population - a.population);
  const todo = [];
  for (const c of order) {
    const x = (G.cx[c.centre] - cam.x) * cam.s, y = (G.cy[c.centre] - cam.y) * cam.s;
    if (x < -80 || y < -30 || x > vw + 80 || y > vh + 30) continue;
    const big = c.population > 1e6, label = bannerLabel(c), fig = String(citySize(c.population));
    const m = measureBanner(ctx, label, fig, big, bannerTag(c, false)), gap = Math.max(4, zs * 0.6);
    const bx = x - m.w / 2, by = y - m.h - gap, box = [bx - 2, by - 2, bx + m.w + 2, by + m.h + 2];
    if ((box[1] < 0 && box[3] > 0) || !free(box)) continue;
    if (zs < 4 && c.population < 3e5) continue;
    taken.push(box);
    todo.push(() => { const pc = PROV_COLORS[c.province] || "#777"; paintBanner(ctx, { bx, by, ...m, big, fig, label, pc }); paintPin(ctx, x, y, zs, pc); });
  }
  for (const f of todo) f();
}

async function run() {
  W = await data.world;
  G = geometry(W);
  handoff.W = W; handoff.G = G;
  // what the interactive map needs is asked for now that the grid is in (so it never competed with it)
  const shade = data.ensure(["elev", "pop", "park"], "high");
  for (const n of ["cities", "provinces", "nation"]) data.json(n).catch(() => {}); // (app.js reports a failure)
  // app.js and the modules it imports are asked for together (not one round trip after another), with site.json
  for (const m of ["app", "numbers", "icons", "legend", "hashstate", "search", "formats", "lenses", "citypanel", "compare", "overlays", "toast", "about", "dongs", "tips", "banners", "dock", "site"]) hint("modulepreload", `js/${m}.js${new URL(import.meta.url).search}`); // (?v=<build> on a built site: the same address the imports use)
  hint("preload", "site.json");
  const app = import("./app.js");
  paint();
  performance.mark("stage:terrain");
  stage(1);
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 16))); // let the terrain reach the screen before the borders are worked out
  G.edges(); draw();
  coreCities.then((cs) => {
    if (!Array.isArray(cs) || handoff.app) return;
    cities = cs; metros = makeMetros(cs, G); paint();
    performance.mark("stage:banners");
    stage(2);
  });
  shade.then(() => { G.parks(); draw(); }, () => {});
  window.addEventListener("resize", draw);
  const { main } = await app;
  await main();
}
run().catch((err) => { stageFail("지도를 불러오지 못했다: " + err.message); console.error(err); });
