// Every data colour of the app lives here: lens ramps, categorical sets, the missing-data treatment and the colours the
// canvas shares with the CSS tokens. Nothing else in web/js should carry a hex code for data.
//
// The map sits on a dark sea and dark panels, so every ramp runs dark → light: a brighter tile always means "more"
// (sequential) or "further from the reference value" (diverging). Checks (lightness order, deuteranopia / protanopia
// separation with Machado 2009, contrast on the panels) are recorded in web/DESIGN.md.

// ---- surfaces the canvas draws itself (mirrors of the CSS tokens in css/style.css) ----
export const UI = {
  lacquer: "#17222c", lacquer2: "#1f2e3a", lacquer3: "#2a3c4a", ink: "#0f171e",
  pearl: "#e8efe9", pearlDim: "#a9b8b4", nacre: "#9fd3c7", seal: "#d15d4d", sealRing: "#ea9602",
  seaDeep: "#1b3a52",
};

// ---- sequential ramps: perceptually uniform, monotone lightness, dark → light ----
// The four matplotlib / seaborn maps are sampled at nine even steps; the near-black first step of mako, rocket and
// inferno is dropped so the lowest land tile stays apart from the sea and from a "no data" tile.
export const SEQ = {
  // mako — seaborn (M. Waskom), built in CAM02-UCS. Neutral amounts of people and things; ends in the 자개 mint.
  mako: ["#2b1c35", "#3e356b", "#3b5698", "#357ba3", "#359fab", "#4bc2ad", "#99ddb6", "#def5e5"],
  // rocket — seaborn. "More is a burden": ageing, prices, vacancy, damage.
  rocket: ["#30173a", "#611f53", "#971c5b", "#cb1b4f", "#ec4c3e", "#f58860", "#f6bc99", "#faebdd"],
  // viridis — matplotlib (van der Walt & Smith). "More is an asset", and the physical lenses (elevation, relief).
  viridis: ["#440154", "#472d7b", "#3b528b", "#2c728e", "#21918c", "#28ae80", "#5ec962", "#addc30", "#fde725"],
  // inferno — matplotlib. Heat: temperature, wildfire.
  inferno: ["#210c4a", "#57106e", "#8a226a", "#bc3754", "#e45a31", "#f98e09", "#f9cb35", "#fcffa4"],
};

// ---- diverging ramps: two hues around a dark neutral centre, so the reference value recedes into the dark UI and
// both extremes light up equally. From F. Crameri's Scientific Colour Maps (as shipped in matplotlib ≥ 3.10),
// sampled at eleven even steps. Listed low value → high value.
export const DIV = {
  // berlin, reversed — loss / below the reference in red, gain / above it in blue. Red means "worse" here.
  lossGain: ["#ffadad", "#ca7b71", "#964a36", "#61200b", "#371000", "#190c09", "#112732", "#20526a", "#3280a6", "#62a6e0", "#9eb0ff"],
  // managua, reversed — no good or bad side: night (homes) in blue, day (workplaces) in orange.
  nightDay: ["#81e7ff", "#6fb6e2", "#5f89c3", "#5163a2", "#4c3d73", "#572949", "#773339", "#a0513e", "#c17449", "#e09f57", "#ffcf67"],
  // vanimo, reversed — no good or bad side: temples in green, churches in pink.
  greenPink: ["#befda5", "#8abc53", "#62872f", "#415a1f", "#232c14", "#1a1513", "#33172c", "#742e64", "#ad539a", "#d889ca", "#ffcdfd"],
};
DIV.gainLoss = [...DIV.lossGain].reverse(); // ageing in change mode: a rise is the red side

// ---- yields: one identity colour each, used for icons, bars, citizens and the yield lenses ----
// Chosen by search in OKLCH around the 오방색 hues the app started with (황 식량, 적 생산, 청 과학) so that every pair
// stays apart for deuteranopia and protanopia (worst pair ΔE 10.6, OKLab × 100) and for normal vision (15.7), and
// each clears 3:1 on the lacquer panel. Lightness differs on purpose (금 is the lightest, 생산 and 문화 the darkest).
export const YIELD_COLORS = { food: "#ea9602", production: "#d15d4d", gold: "#f2dc4e", science: "#6ea4f4", culture: "#a66db3" };
export const HEALTH_COLOR = "#68bf9b"; // sixth member of the same checked set (의료인, 보건 구역)
export const OTHER_COLOR = "#6f7d86";  // neutral for "the rest"; always paired with a label or drawn as an outline

// OKLCH → sRGB, for the single-hue ramps below
const lin2s = (c) => { c = Math.max(0, Math.min(1, c)); return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; };
const s2lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function oklchToRgb(L, C, h) {
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
function hexToOklch(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => s2lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)];
}
// One hue, eight steps of evenly rising OKLab lightness (0.26 → 0.95); chroma swells toward the identity colour's and
// is pulled in wherever sRGB cannot show it. The method of ColorBrewer's single-hue schemes, turned dark → light.
export function singleHue(hex) {
  const [, C, h] = hexToOklch(hex), out = [];
  for (let k = 0; k < 8; k++) {
    const L = 0.26 + (0.69 * k) / 7;
    let c = C * Math.sin(Math.PI * (0.12 + 0.76 * (k / 7))) ** 0.8, rgb = oklchToRgb(L, c, h);
    while (c > 0.004 && rgb.some((v) => v < -0.0005 || v > 1.0005)) { c -= 0.004; rgb = oklchToRgb(L, c, h); }
    out.push("#" + rgb.map((v) => Math.round(lin2s(v) * 255).toString(16).padStart(2, "0")).join(""));
  }
  return out;
}
SEQ.food = singleHue(YIELD_COLORS.food);
SEQ.production = singleHue(YIELD_COLORS.production);
SEQ.gold = singleHue(YIELD_COLORS.gold);       // also every lens counted in won: GRDP, 1인당 GRDP, 급여
SEQ.science = singleHue(YIELD_COLORS.science); // also 대졸, 대학
SEQ.culture = singleHue(YIELD_COLORS.culture); // also 국가유산
SEQ.forest = singleHue("#4fa35a");             // 산림

// ---- which ramp each lens uses, and why (the table in DESIGN.md is generated from this) ----
export const LENS_PALETTE = {
  density: "mako", t_density: "mako", single_hh: "mako", foreign: "mako", vacant: "mako", urban: "mako", precip: "mako", university: "science",
  median_age: "rocket", t_median_age: "rocket", old_share: "rocket", t_old: "rocket", elderly_alone: "rocket",
  housing: "rocket", pir: "rocket", jobs_density: "rocket", disaster: "rocket",
  young_share: "viridis", doctors: "viridis", employment: "viridis", elev: "viridis", relief: "viridis",
  temp: "inferno", wildfire: "inferno",
  food: "food", t_food: "food", farmland: "food", production: "production", t_production: "production",
  gold: "gold", gdp_pc: "gold", wage: "gold", t_grdp: "gold", t_gdppc: "gold",
  science: "science", t_science: "science", degree: "science", culture: "culture", t_culture: "culture", heritage: "culture",
  forest: "forest",
  growth: "lossGain", pop_change: "lossGain", tfr: "lossGain", youth_migration: "lossGain", extinction: "lossGain", t_extinction: "lossGain",
  day_night: "nightDay", faith: "greenPink",
};
// lens_catalog.json entries say whether more is good, bad or neither
export const CATALOG_PALETTE = { good: "viridis", bad: "rocket", neutral: "mako" };
export const stopsOf = (name) => SEQ[name] || DIV[name];
export const lensStops = (id) => stopsOf(LENS_PALETTE[id] || "mako");
export const isDiverging = (stops) => Object.values(DIV).includes(stops);
// the colour that stands for a ramp on a small mark (dock icon tint): a bright step for sequential, the two arms' mix for diverging
export const accentOf = (stops) => (isDiverging(stops) ? stops[stops.length - 2] : stops[Math.round((stops.length - 1) * 0.72)]);

// ---- missing data: a flat grey tile with a diagonal hatch, never a ramp colour ----
export const NA = { fill: "#3d4850", line: "#77848c", key: "na" };
export function naPattern(ctx, px = 6) {
  const c = document.createElement("canvas"); c.width = c.height = px;
  const g = c.getContext("2d");
  g.fillStyle = NA.fill; g.fillRect(0, 0, px, px);
  g.strokeStyle = NA.line; g.lineWidth = 1; g.lineCap = "square";
  g.beginPath(); g.moveTo(-1, px + 1); g.lineTo(px + 1, -1); g.moveTo(-1, 1); g.lineTo(1, -1); g.moveTo(px - 1, px + 1); g.lineTo(px + 1, px - 1); g.stroke();
  return ctx.createPattern(c, "repeat");
}
export const NA_CSS = `repeating-linear-gradient(135deg, ${NA.fill} 0 3px, ${NA.line} 3px 4px)`;

// ---- categorical sets ----
// 도시화 (UN DEGURBA) is an ordered scale, so it takes three steps of mako rather than three hues.
export const URBAN_CLASS = { 2: SEQ.mako[7], 1: SEQ.mako[4], 0: SEQ.mako[1] };
// 집값 × 출산율: a 3 × 3 bivariate grid built the way Brewer's blue–orange one is (two opponent hues that cancel to
// grey on the diagonal) but stepped for a dark surface: lightness rises with both fields, orange leans to the first
// field, blue to the second. J. Stevens' pink–cyan grid, used before, puts two cells 2.2 ΔE apart for deuteranopia;
// here the closest of all 36 pairs is 13.3. Rows = first field low → high, columns = second field low → high.
export const BIVARIATE = [["#2e2e2e", "#355176", "#3475c4"], ["#755c2f", "#838785", "#8cb2da"], ["#c58d04", "#d6be8d", "#e4eee9"]];
// 시도: sixteen identities cannot all stay apart for colour-blind readers, so the colours come from Paul Tol's and
// Okabe–Ito's checked sets and were assigned over the real adjacency graph: every pair of provinces that share a
// border differs by ΔE ≥ 17 under deuteranopia and protanopia. Names, borders and tooltips carry the identity too.
export const PROV_COLORS = {
  "11": "#228833", "12": "#cc6677", "26": "#009988", "27": "#aaaa00", "28": "#44bb99", "30": "#f0e442", "31": "#ddcc77", "36": "#ee8866",
  "41": "#0077bb", "43": "#cc3311", "44": "#66ccee", "47": "#aa4499", "48": "#99ddff", "50": "#77aadd", "51": "#ffaabb", "52": "#bbcc33",
};
// black or white text on a filled chip, whichever contrasts more
export const inkOn = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => s2lin(parseInt(hex.slice(i, i + 2), 16) / 255)), Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (Y + 0.05) / 0.05 > 1.05 / (Y + 0.05) ? "#10181f" : "#ffffff";
};
// 철도 화물: the six named cargoes take Okabe–Ito hues (Okabe & Ito 2008); service, general and construction freight
// share a pale neutral. Worst pair ΔE 11.0 under deuteranopia / protanopia. The route tooltip and the legend key
// name the cargo, so colour is never the only cue.
const REST = "#c9d3d8";
export const CARGO_COLORS = { 컨테이너: "#56b4e9", 시멘트: "#f0e442", 철강: "#d55e00", 석탄: "#0072b2", 광석: "#e69f00", 유류: "#009e73", 일반기타: REST, 사업용: REST, 건설: REST };
export const CARGO_KEY = [["컨테이너", "#56b4e9"], ["시멘트", "#f0e442"], ["철강", "#d55e00"], ["석탄", "#0072b2"], ["광석", "#e69f00"], ["유류", "#009e73"], ["그 밖", REST]];
export const FLOW_COLORS = { commute: YIELD_COLORS.gold, migration: HEALTH_COLOR, rail: UI.pearl, bus: "#56b4e9" };
export const CITIZEN_COLORS = { ...YIELD_COLORS, health: HEALTH_COLOR, other: OTHER_COLOR };

// ---- terrain and map furniture (natural colours; not a data scale) ----
export const TERRAIN_COLORS = { ocean: "#1e4560", coast: "#336b8d", grassland: "#6c9844", plains: "#a8a35a", hills: "#7d8b4f", mountain: "#8b8478" };
// facility badges carry a letter each, so their colours only group them loosely
export const POWER_COLORS = { nuclear: "#f0e442", coal: "#5b5b5b", gas: "#d55e00", hydro: "#6ea4f4", oil: "#7a5a3a", wind: "#44bb99", solar: "#ea9602", other: "#777777" };
export const FAC_COLORS = { university: "#3f78c4", airport: "#5f8a9e", port: "#2f7f8a", station: "#8d4fb8" };
export const DISTRICT_COLORS = { campus: YIELD_COLORS.science, industrial: YIELD_COLORS.production, commercial: YIELD_COLORS.gold, theater: YIELD_COLORS.culture, heritage: YIELD_COLORS.culture,
  farm: YIELD_COLORS.food, health: HEALTH_COLOR, harbor: "#56b4e9", aerodrome: "#9aa7ae", logistics: "#bbcc33" };
