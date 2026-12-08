// 도시 뷰의 작은 생활: while one 시군구 is framed (cityview.js), a canvas over the map fills it with little moving things.
// Cars and buses run along the gaps between the tiles (the blocks of buildings.js stand inside each hex, so the hex
// edges read as streets), people stroll the pavements and the parks, trains run the railways, cars the motorways and
// the bridges (landmarks.js draws their decks), boats sail the rivers, the harbours of 부산 (busan.js) work their quay
// cranes over box ships, ferries and fishing boats, cloud shadows drift over and now and then a
// flock of birds flies across. Everything lives in world units and is clipped to the city's tiles, so it moves with
// the camera and stays on the raised city. Nothing runs when motion is reduced or the page is hidden.
import { pickHex } from "./world.js";

const BUS = ["#2f6fd6", "#3aa35a", "#d8503f"]; // 서울 버스: 간선 파랑, 지선 초록, 광역 빨강
const CARS = ["#f4f1ea", "#f4f1ea", "#c9ced3", "#c9ced3", "#2b3036", "#2b3036", "#c2483c", "#3f6db3", "#f0a43a", "#7a8a5a"]; // white and silver lead; 주황 = 택시
// who walks the streets: the city's jobs by industry (cities.json jobs, the 전국사업체조사 count of who works there) each
// get a look that reads even a few pixels tall: a colour of clothes, and a hat or a thing in the hand. Children and
// older people come from the city's age mix, farmers from its farmland. body: clothes, hat: what is on the head (or
// null), item: carried (case = 서류가방, box = 상자, bag = 책가방 on the back, book = 책, cane = 지팡이)
export const JOBS = {
  office: { name: "회사원", body: ["#2b3a55", "#3d4a5c", "#4a4f58"], item: "case", sp: 1.15 },
  shop: { name: "가게 사람", body: ["#3aa35a", "#e8812a", "#d8503f"], apron: true },
  cook: { name: "요리사", body: ["#f6f4ee"], hat: "chef" },
  factory: { name: "공장 기술자", body: ["#3f6db3", "#5d7fa8"], hat: "cap", capColor: "#3f6db3" },
  build: { name: "건설 노동자", body: ["#f08a24"], hat: "helmet", capColor: "#f2c230" },
  deliver: { name: "택배 기사", body: ["#8a5a3a", "#6b4a3a"], item: "box", sp: 1.3 },
  teacher: { name: "선생님", body: ["#9b6b8f", "#7a8a5a"], item: "book" },
  medic: { name: "의료진", body: ["#f6f4ee"], hat: "cap", capColor: "#5fb8a8" },
  art: { name: "예술·여가 일꾼", body: ["#b48ae6", "#ef8fb3", "#f2b84b"], hat: "beret", capColor: "#c2483c" },
  farmer: { name: "농부", body: ["#7a8a5a", "#a07a4a"], hat: "straw" },
  student: { name: "학생", body: ["#2f4f6f", "#3d4a5c"], item: "bag", small: true, sp: 1.2 },
  elder: { name: "어르신", body: ["#8a6f8f", "#7a6a55", "#5b6b7a"], hair: "#d8d4cc", item: "cane", sp: 0.6 },
};
// cities.json job industries → the look of the people who do them
const INDUSTRY = {
  "제조업": "factory", "전기 가스 증기 및 공기조절 공급업": "factory", "수도 하수 및 폐기물처리 원료재생업": "factory", "광업": "build",
  "건설업": "build", "도매 및 소매업": "shop", "운수 및 창고업": "deliver", "숙박 및 음식점업": "cook",
  "정보통신업": "office", "금융 및 보험업": "office", "부동산업": "office", "전문과학기술서비스업": "office",
  "사업시설관리 사업지원 및 임대 서비스업": "office", "협회 및 단체 수리 및 기타 개인서비스업": "shop",
  "교육서비스업": "teacher", "보건업 및 사회복지 서비스업": "medic", "예술 스포츠 및 여가관련 서비스업": "art", "농업 임업 및 어업": "farmer",
};
const IND_SHORT = {
  "제조업": "제조", "전기 가스 증기 및 공기조절 공급업": "전기·가스", "수도 하수 및 폐기물처리 원료재생업": "수도·폐기물", "광업": "광업",
  "건설업": "건설", "도매 및 소매업": "도소매", "운수 및 창고업": "운수·창고", "숙박 및 음식점업": "숙박·음식점",
  "정보통신업": "정보통신", "금융 및 보험업": "금융·보험", "부동산업": "부동산", "전문과학기술서비스업": "전문·과학기술",
  "사업시설관리 사업지원 및 임대 서비스업": "사업 지원", "협회 및 단체 수리 및 기타 개인서비스업": "수리·개인 서비스",
  "교육서비스업": "교육", "보건업 및 사회복지 서비스업": "보건·복지", "예술 스포츠 및 여가관련 서비스업": "예술·스포츠·여가", "농업 임업 및 어업": "농림어업",
};
// the share of each look on the city's pavements (park: the people in its parks and fields, fewer at work, more
// children, older people and, where there is farmland, farmers)
export function jobMix(city, park = false, hour = null) {
  const w = {}, add = (k, v) => { if (v > 0) w[k] = (w[k] || 0) + v; };
  const jobs = city.jobs || {}, tot = Object.values(jobs).reduce((a, b) => a + (b || 0), 0);
  const old = city.old_share ?? 0.18, young = city.young_share ?? 0.1;
  const work = park ? 0.25 : 0.62;
  if (tot > 0) for (const [k, v] of Object.entries(jobs)) add(INDUSTRY[k] || "office", (work * v) / tot);
  else add("office", work);
  add("student", young * (park ? 2.6 : 1.8));
  add("elder", old * (park ? 1.6 : 0.9));
  // farmland per resident: 농부 in the fields of a 군, none in a city centre (the 사업체조사 counts no farm households)
  const farm = (city.farmland_ha || 0) / Math.max(1, city.population || 1);
  if (farm > 0.002) add("farmer", Math.min(park ? 0.5 : 0.12, farm * (park ? 6 : 1.5)));
  if (hour) for (const k in w) w[k] *= hour.more[k] ?? 1;
  const sum = Object.values(w).reduce((a, b) => a + b, 0) || 1;
  return Object.entries(w).map(([k, v]) => [k, v / sum]).sort((a, b) => b[1] - a[1]);
}
// what a person's tip says about them: who they are and how many like them the city has
export function whoIs(city, job) {
  const J = JOBS[job]; if (!J) return null;
  const pc = (v) => `${Math.round(v * 1000) / 10}%`, name = city.short || city.name;
  if (job === "student") return { name: J.name, line: `${name} 인구의 ${pc(city.young_share || 0)}가 14세 이하` };
  if (job === "elder") return { name: J.name, line: `${name} 인구의 ${pc(city.old_share || 0)}가 65세 이상` };
  if (job === "farmer") return { name: J.name, line: `${name} 농경지 ${Math.round(city.farmland_ha || 0).toLocaleString("ko-KR")}ha` };
  const jobs = city.jobs || {}, tot = Object.values(jobs).reduce((a, b) => a + (b || 0), 0);
  const ind = Object.entries(jobs).filter(([k, v]) => v > 0 && (INDUSTRY[k] || "office") === job).sort((a, b) => b[1] - a[1]);
  const n = ind.reduce((a, [, v]) => a + v, 0);
  if (!tot || !n) return { name: J.name, line: "" };
  return { name: J.name, line: `${name} 일자리의 ${pc(n / tot)} · ${ind.slice(0, 2).map(([k]) => IND_SHORT[k] || k).join(", ")}` };
}
// the street by the hour in Korea (the reader's clock, in 한국 시간): rush hours fill the roads and the buses, the
// school run brings out the children, lunch the office workers and the cooks, the small hours empty the pavements
// but for a 택배 van or two. cars/walk scale the counts, bus is the share of buses, more boosts looks in jobMix.
export function koHour(t = Date.now()) { return (new Date(t).getUTCHours() + 9) % 24; }
export function streetHour(h) {
  if (h >= 7 && h < 9) return { name: "출근길", cars: 1.35, walk: 1.2, bus: 0.16, more: { office: 1.8, student: 2.2, elder: 0.6 } };
  if (h >= 9 && h < 12) return { name: "오전", cars: 1, walk: 1, bus: 0.08, more: { student: 0.2, elder: 1.4, deliver: 1.5 } };
  if (h >= 12 && h < 14) return { name: "점심시간", cars: 1, walk: 1.35, bus: 0.08, more: { office: 1.7, cook: 1.6, student: 0.2 } };
  if (h >= 14 && h < 17) return { name: "오후", cars: 1, walk: 1, bus: 0.08, more: { student: h >= 15 ? 1.8 : 0.3, elder: 1.3, deliver: 1.4 } };
  if (h >= 17 && h < 20) return { name: "퇴근길", cars: 1.35, walk: 1.25, bus: 0.16, more: { office: 1.8, student: 1.2 } };
  if (h >= 20 && h < 23) return { name: "저녁", cars: 0.8, walk: 0.8, bus: 0.07, more: { cook: 1.6, art: 1.6, office: 1.1, student: 0.6, elder: 0.4, factory: 0.6, build: 0.2 } };
  if (h >= 5 && h < 7) return { name: "새벽", cars: 0.55, walk: 0.4, bus: 0.1, more: { deliver: 2.4, build: 1.5, elder: 1.3, office: 0.4, student: 0, art: 0.2 } };
  return { name: "밤", cars: 0.45, walk: 0.3, bus: 0.04, more: { deliver: 1.8, cook: 1.2, student: 0, elder: 0.2, build: 0, teacher: 0 } };
}
// a look drawn from the mix: r in [0, 1)
function pickJob(mix, r) { for (const [k, p] of mix) { if (r < p) return k; r -= p; } return mix[mix.length - 1]?.[0] || "office"; }
const ROAD_OFF = 0.055; // lane offset from the tile edge (world units, hex radius = 1)
const DECK = 0.08; // bridge deck height above the water, as landmarks.js draws it
const PLINTH = 0.5; // the raised city's wall height (cityview.js WALL): water just south of it shows below the wall

// a small deterministic PRNG, so a city keeps its traffic when you come back to it
function rng(seed) {
  let x = (seed * 2654435761) >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}
// distance from p to the segment a–b
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
// a polyline with its running length, for moving along it
function track(pts) {
  const d = [0];
  for (let j = 1; j < pts.length; j++) d.push(d[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]));
  return { pts, d, len: d[d.length - 1] };
}
// point and heading at distance u along a track
function at(tr, u) {
  const { pts, d } = tr;
  u = Math.max(0, Math.min(tr.len, u));
  let j = 1; while (j < d.length - 1 && d[j] < u) j++;
  const a = pts[j - 1], b = pts[j], f = (u - d[j - 1]) / (d[j] - d[j - 1] || 1);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, Math.atan2(b[1] - a[1], b[0] - a[0])];
}
// the stretches of a set of polylines that come within `m` of a box, each as a track
function within(lines, [x0, y0, x1, y1], m = 1.5) {
  const out = [];
  for (const ln of lines || []) {
    let cur = [];
    for (const p of ln) {
      if (p[0] > x0 - m && p[0] < x1 + m && p[1] > y0 - m && p[1] < y1 + m) cur.push(p);
      else { if (cur.length > 1) out.push(track(cur)); cur = []; }
    }
    if (cur.length > 1) out.push(track(cur));
  }
  return out.filter((t) => t.len > 0.6);
}

export function makeLife({ canvas, cam, G, W, layers, builtUp, metrics, reducedMotion, getCity, getBridges, getHarbor, getBoxes, clock = Date.now }) {
  const ctx = canvas.getContext("2d");
  let raf = 0, last = 0, scene = null, sceneOf = null, drawnAt = "", hourCheck = 0;
  const FRAME_MS = 1000 / 30;

  // everything that moves in one city, laid out once when the city is entered
  function build(city) {
    const R = rng(Number(city.id) || 7), LY = layers(), hour = streetHour(koHour(clock()));
    const inCity = new Set(city.cells), k = G.corners;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const i of city.cells) { x0 = Math.min(x0, G.cx[i]); x1 = Math.max(x1, G.cx[i]); y0 = Math.min(y0, G.cy[i]); y1 = Math.max(y1, G.cy[i]); }
    const box = [x0 - 1, y0 - 1, x1 + 1, y1 + 1];
    const rivers = [];
    for (const rv of LY.rivers || []) for (const t of within(rv.lines, box, 1)) rivers.push({ t, half: rv.major ? 0.3 : 0.14, major: rv.major });
    const wet = (x, y) => rivers.some(({ t, half }) => { for (let j = 1; j < t.pts.length; j++) if (segDist(x, y, t.pts[j - 1][0], t.pts[j - 1][1], t.pts[j][0], t.pts[j][1]) < half + 0.04) return true; return false; });

    // streets: the edges of the city's tiles, as a graph of corners (corner ids from rounded coordinates)
    const vid = new Map(), vx = [], vy = [], adj = [];
    const v = (x, y) => { const key = `${Math.round(x * 50)},${Math.round(y * 50)}`; let id = vid.get(key); if (id == null) { vid.set(key, (id = vx.length)); vx.push(x); vy.push(y); adj.push([]); } return id; };
    const seen = new Set();
    let busy = 0; // how many people live and work here: more traffic in a dense city
    for (const i of city.cells) {
      busy += (W.pop?.[i] || 0) + 0.7 * (W.jobs?.[i] || 0);
      for (let j = 0; j < 6; j++) {
        const ax = G.cx[i] + k[j][0], ay = G.cy[i] + k[j][1], bx = G.cx[i] + k[(j + 1) % 6][0], by = G.cy[i] + k[(j + 1) % 6][1];
        if (wet((ax + bx) / 2, (ay + by) / 2)) continue; // no street through the river
        const a = v(ax, ay), b = v(bx, by), e = a < b ? `${a}-${b}` : `${b}-${a}`;
        if (seen.has(e)) continue; seen.add(e);
        adj[a].push(b); adj[b].push(a);
      }
    }
    const nodes = adj.map((n, id) => id).filter((id) => adj[id].length);
    const density = busy / city.cells.length / (W.hex_km2 || 2.6); // people + jobs per km²
    const perEdge = Math.max(0.25, Math.min(1.1, Math.log10(Math.max(density, 300)) / 4));
    const street = [];
    if (nodes.length) {
      const n = Math.max(4, Math.min(200, Math.round(seen.size * perEdge * hour.cars)));
      for (let j = 0; j < n; j++) {
        const a = nodes[(R() * nodes.length) | 0], b = adj[a][(R() * adj[a].length) | 0];
        const bus = R() < hour.bus;
        street.push({ a, b, f: R(), sp: bus ? 0.32 : 0.38 + R() * 0.3, len: bus ? 0.2 : 0.1, w: bus ? 0.07 : 0.06, color: bus ? BUS[(R() * BUS.length) | 0] : CARS[(R() * CARS.length) | 0], wait: 0 });
      }
    }
    // pedestrians walk the same streets, on the pavement just inside each tile, at a stroll
    const walkers = [], mixStreet = jobMix(city, false, hour), mixPark = jobMix(city, true, hour);
    if (nodes.length) {
      const n = Math.max(5, Math.min(280, Math.round(seen.size * perEdge * 1.6 * hour.walk)));
      for (let j = 0; j < n; j++) {
        const a = nodes[(R() * nodes.length) | 0], b = adj[a][(R() * adj[a].length) | 0];
        const job = pickJob(mixStreet, R()), J = JOBS[job];
        walkers.push({ a, b, f: R(), sp: (0.035 + R() * 0.03) * (J.sp || 1), side: R() < 0.5 ? -1 : 1, job, color: J.body[(R() * J.body.length) | 0], ph: R() * 6.28, dog: job === "elder" || job === "office" ? R() < 0.04 : R() < 0.07 });
      }
    }
    // people in the parks and open green tiles stroll about inside the tile
    const strollers = [];
    for (const i of city.cells) {
      if (builtUp(i) || strollers.length > 60 * Math.min(1, hour.walk)) continue;
      for (let j = 0; j < 3; j++) {
        const job = pickJob(mixPark, R()), J = JOBS[job];
        strollers.push({ i, x: G.cx[i] + (R() - 0.5) * 0.9, y: G.cy[i] + (R() - 0.5) * 0.9, tx: 0, ty: 0, t: 0, job, color: J.body[(R() * J.body.length) | 0], ph: R() * 6.28, sp: J.sp || 1 });
      }
    }
    for (const p of strollers) { p.tx = p.x; p.ty = p.y; }
    // trains and motorway traffic
    const trains = within(LY.railways, box).map((t) => ({ t, u: R() * t.len, sp: 1.1 + R() * 0.4, dir: R() < 0.5 ? 1 : -1, cars: 4, color: R() < 0.5 ? "#f2f4f6" : "#5d7fa8" }));
    const motor = [];
    for (const t of within(LY.motorways, box)) {
      const n = Math.max(2, Math.round(t.len * 1.3));
      for (let j = 0; j < n; j++) motor.push({ t, u: R() * t.len, sp: 0.6 + R() * 0.35, dir: j % 2 ? 1 : -1, color: CARS[(R() * CARS.length) | 0], len: R() < 0.12 ? 0.18 : 0.1 });
    }
    // boats: one or two on each stretch of a big river, sailing to the end and turning back
    const boats = [];
    for (const { t, major } of rivers) {
      if (!major) continue;
      const n = Math.min(3, Math.max(1, Math.round(t.len / 3)));
      for (let j = 0; j < n; j++) boats.push({ t, u: R() * t.len, sp: 0.1 + R() * 0.08, dir: R() < 0.5 ? 1 : -1, off: (R() - 0.5) * 0.25, kind: R() < 0.35 ? "cruise" : R() < 0.6 ? "duck" : "boat" });
    }
    // bridges: cars both ways on the deck
    const decks = [];
    for (const { line, span, runs } of getBridges?.() || []) {
      // along the real deck (bridges.js deckRuns: the tunnel left out), or the old straight line over the water
      let tracks;
      if (runs) tracks = runs.map(track);
      else { const [ax, ay, bx, by] = line, dx = bx - ax, dy = by - ay, [t0, t1] = span; tracks = [track([[ax + dx * t0, ay + dy * t0], [ax + dx * t1, ay + dy * t1]])]; }
      for (const t of tracks) {
        const n = Math.max(2, Math.min(8, Math.round(t.len * 2)));
        for (let j = 0; j < n; j++) decks.push({ t, u: R() * t.len, sp: 0.4 + R() * 0.25, dir: j % 2 ? 1 : -1, color: CARS[(R() * CARS.length) | 0] });
      }
    }
    // harbours: a quay crane on each coastal edge busan.json gives, a ship berthed under the first ones, another
    // coming or going along the lane over open water; fishing harbours a few boats idling about
    // (water the raised city's south wall would hide is drawn at the wall's foot, PLINTH further down the screen)
    const port = { cranes: [], ships: [], boats: [] }, PR = rng((Number(city.id) || 7) * 31 + 5); // (its own seed: the same harbour whatever else loaded first)
    const owned = (x, y) => { const i = pickHex(W, x, y); return i >= 0 && W.owner[i] >= 0; };
    const underWall = (x, y) => [0.15, 0.3, 0.45].some((d) => inCity.has(pickHex(W, x, y - d)));
    for (const h of getHarbor?.() || []) {
      let [lx0, ly0, lx1, ly1] = h.lane, hx = h.x, hy = h.y;
      const pts = Array.from({ length: 9 }, (_, j) => [lx0 + ((lx1 - lx0) * j) / 8, ly0 + ((ly1 - ly0) * j) / 8]);
      if (pts.some(([x, y]) => underWall(x, y)) && !pts.some(([x, y]) => owned(x, y + PLINTH))) { ly0 += PLINTH; ly1 += PLINTH; hy += PLINTH; }
      const lane = track([[lx0, ly0], [lx1, ly1]]);
      h.quays.forEach(([x, y, hd], j) => {
        const drop = Math.sin(hd) > 0.3 ? PLINTH : 0; // a quay on the south side: its ship lies at the wall's foot
        port.cranes.push({ x, y, h: hd, ph: PR() * 6.28, sp: 0.35 + PR() * 0.3, reach: 0.36 + drop * Math.sin(hd) });
        if (j < 2 && h.kind !== "fishing") { // berthed alongside, a little out over the water
          const bx = x + Math.cos(hd) * 0.22, by = y + Math.sin(hd) * 0.22 + drop;
          port.ships.push({ x: bx, y: by, h: hd + Math.PI / 2, kind: h.kind === "shipyard" ? "hull" : "box", seed: PR() });
        }
      });
      if (h.kind === "container") port.ships.push({ t: lane, u: PR() * lane.len, sp: 0.04 + PR() * 0.03, dir: PR() < 0.5 ? 1 : -1, kind: "box", seed: PR() });
      else if (h.kind === "ferry") {
        port.ships.push({ x: hx, y: hy, h: Math.atan2(ly1 - ly0, lx1 - lx0), kind: "cruise", seed: PR() });
        port.ships.push({ t: lane, u: PR() * lane.len, sp: 0.06, dir: 1, kind: "ferry", seed: PR() });
      }
      if (h.kind === "fishing" || h.kind === "shipyard") for (let j = 0; j < (h.kind === "fishing" ? 4 : 2); j++) {
        const a = PR() * 6.28, r = 0.15 + PR() * 0.35;
        port.boats.push({ cx: hx, cy: hy, a, r, sp: (PR() < 0.5 ? -1 : 1) * (0.08 + PR() * 0.1) });
      }
    }
    // the clip: the city's tiles, in world units
    const clip = new Path2D();
    for (const i of city.cells) { const x = G.cx[i], y = G.cy[i]; clip.moveTo(x + k[0][0], y + k[0][1]); for (let j = 1; j < 6; j++) clip.lineTo(x + k[j][0], y + k[j][1]); clip.closePath(); }
    const clouds = Array.from({ length: 3 }, () => ({ x: x0 - 2 + R() * (x1 - x0 + 4), y: y0 - 1 + R() * (y1 - y0 + 2), r: 1.4 + R() * 1.6 }));
    return { city, hour: hour.name, hourAt: koHour(clock()), box, vx, vy, adj, inCity, street, walkers, mix: mixStreet, strollers, trains, motor, boats, decks, port, clip, clouds, birds: [], nextBirds: 2 + R() * 4, R };
  }

  // the next corner after b, coming from a: never straight back unless it is a dead end
  const next = (S, a, b) => { const n = S.adj[b].filter((c) => c !== a); return n.length ? n[(S.R() * n.length) | 0] : a; };
  function moveOnGraph(S, o, dt) {
    let L = Math.hypot(S.vx[o.b] - S.vx[o.a], S.vy[o.b] - S.vy[o.a]) || 1;
    o.f += (o.sp * dt) / L;
    while (o.f >= 1) { const c = next(S, o.a, o.b); o.a = o.b; o.b = c; o.f -= 1; L = Math.hypot(S.vx[o.b] - S.vx[o.a], S.vy[o.b] - S.vy[o.a]) || 1; }
  }
  // position on a street with a sideways offset (right-hand traffic: + is to the right of the heading)
  function onGraph(S, o, off) {
    const ax = S.vx[o.a], ay = S.vy[o.a], bx = S.vx[o.b], by = S.vy[o.b];
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, h = Math.atan2(dy, dx);
    return [ax + dx * o.f - (dy / L) * off, ay + dy * o.f + (dx / L) * off, h];
  }

  // a little car seen from above: shadow, body, a lighter roof
  function car(x, y, h, len, w, color, lift = 0) {
    ctx.save();
    ctx.translate(x, y - lift); ctx.rotate(h);
    ctx.fillStyle = "rgba(12,16,20,.35)"; ctx.fillRect(-len / 2 + 0.012, -w / 2 + 0.02, len, w);
    ctx.fillStyle = color; rr(-len / 2, -w / 2, len, w, w * 0.35); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.45)"; rr(-len * 0.18, -w * 0.32, len * 0.42, w * 0.64, w * 0.2); ctx.fill();
    ctx.fillStyle = "rgba(255,246,200,.9)"; ctx.fillRect(len / 2 - 0.012, -w / 2 + 0.006, 0.01, w * 0.25); ctx.fillRect(len / 2 - 0.012, w / 2 - 0.006 - w * 0.25, 0.01, w * 0.25);
    ctx.restore();
  }
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
  // a person: shadow, body, head, bobbing as they walk; the job (JOBS) dresses them: clothes, a hat, a thing in the hand
  function person(x, y, color, ph, s, job) {
    const J = JOBS[job] || null, small = J?.small ? 0.8 : 1;
    const r = Math.max(0.027, 2.2 / s) * small, bob = Math.abs(Math.sin(ph)) * r * (job === "elder" ? 0.25 : 0.6);
    ctx.fillStyle = "rgba(12,16,20,.3)"; ctx.beginPath(); ctx.ellipse(x + r * 0.5, y + r * 0.3, r * 1.1, r * 0.5, 0, 0, 6.283); ctx.fill();
    if (J?.item === "bag") { ctx.fillStyle = "#e9b72e"; rr(x - r * 0.95, y - r * 1.9 - bob, r * 0.6, r * 1.1, r * 0.2); ctx.fill(); } // 책가방, on the back
    ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y - r * 1.1 - bob, r * 0.85, r * 1.1, 0, 0, 6.283); ctx.fill();
    if (J?.apron) { ctx.fillStyle = "#f4f1ea"; ctx.fillRect(x - r * 0.45, y - r * 1.4 - bob, r * 0.9, r * 1.2); }
    if (job === "office") { ctx.fillStyle = "#f4f1ea"; ctx.beginPath(); ctx.moveTo(x - r * 0.3, y - r * 2.05 - bob); ctx.lineTo(x + r * 0.3, y - r * 2.05 - bob); ctx.lineTo(x, y - r * 1.4 - bob); ctx.fill(); } // shirt collar
    ctx.fillStyle = "#f3d2b3"; ctx.beginPath(); ctx.arc(x, y - r * 2.6 - bob, r * 0.62, 0, 6.283); ctx.fill();
    const hy = y - r * 2.8 - bob;
    ctx.fillStyle = J?.hair || "#2a2522"; ctx.beginPath(); ctx.arc(x, hy, r * 0.55, Math.PI, 0); ctx.fill();
    switch (J?.hat) {
      case "chef": ctx.fillStyle = "#fbfaf6"; rr(x - r * 0.45, hy - r * 1.05, r * 0.9, r * 0.9, r * 0.3); ctx.fill(); break;
      case "helmet": ctx.fillStyle = J.capColor; ctx.beginPath(); ctx.arc(x, hy + r * 0.05, r * 0.72, Math.PI, 0); ctx.fill(); ctx.fillRect(x - r * 0.85, hy, r * 1.7, r * 0.14); break;
      case "cap": ctx.fillStyle = J.capColor; ctx.beginPath(); ctx.arc(x, hy + r * 0.05, r * 0.6, Math.PI, 0); ctx.fill(); break;
      case "beret": ctx.fillStyle = J.capColor; ctx.beginPath(); ctx.ellipse(x + r * 0.12, hy - r * 0.12, r * 0.62, r * 0.3, -0.2, 0, 6.283); ctx.fill(); break;
      case "straw": ctx.fillStyle = "#e6c46a"; ctx.beginPath(); ctx.ellipse(x, hy + r * 0.05, r * 1.05, r * 0.32, 0, 0, 6.283); ctx.fill(); ctx.beginPath(); ctx.arc(x, hy, r * 0.45, Math.PI, 0); ctx.fill(); break;
    }
    switch (J?.item) {
      case "case": ctx.fillStyle = "#4a3426"; ctx.fillRect(x + r * 0.75, y - r * 0.9 - bob, r * 0.7, r * 0.55); break;
      case "box": ctx.fillStyle = "#c89b62"; ctx.fillRect(x - r * 0.6, y - r * 1.75 - bob, r * 1.2, r * 0.8); break;
      case "book": ctx.fillStyle = "#c2483c"; ctx.fillRect(x + r * 0.7, y - r * 1.5 - bob, r * 0.45, r * 0.65); break;
      case "cane": ctx.strokeStyle = "#6b4a3a"; ctx.lineWidth = r * 0.22; ctx.beginPath(); ctx.moveTo(x + r * 0.95, y - r * 1.2); ctx.lineTo(x + r * 1.1, y); ctx.stroke(); break;
    }
  }
  function boat(x, y, h, kind, t) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(h);
    const L = kind === "cruise" ? 0.34 : kind === "duck" ? 0.11 : 0.18, Wd = kind === "cruise" ? 0.1 : kind === "duck" ? 0.08 : 0.07;
    // the wake: two pale lines opening behind
    ctx.strokeStyle = "rgba(235,248,255,.55)"; ctx.lineWidth = 0.012; ctx.lineCap = "round";
    const wob = Math.sin(t * 3) * 0.01;
    ctx.beginPath(); ctx.moveTo(-L / 2, -Wd * 0.3); ctx.lineTo(-L / 2 - 0.32, -Wd * 1.6 + wob); ctx.moveTo(-L / 2, Wd * 0.3); ctx.lineTo(-L / 2 - 0.32, Wd * 1.6 - wob); ctx.stroke();
    if (kind === "duck") { // 오리배: a white swan-ish pedal boat with a yellow beak
      ctx.fillStyle = "#fbfaf4"; ctx.beginPath(); ctx.ellipse(0, 0, L / 2, Wd / 2, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = "#f4f1e6"; ctx.beginPath(); ctx.arc(L * 0.42, 0, Wd * 0.32, 0, 6.283); ctx.fill();
      ctx.fillStyle = "#f2a23a"; ctx.beginPath(); ctx.moveTo(L * 0.62, -0.008); ctx.lineTo(L * 0.78, 0); ctx.lineTo(L * 0.62, 0.008); ctx.fill();
    } else {
      ctx.fillStyle = kind === "cruise" ? "#f6f4ee" : "#e7e1d2";
      ctx.beginPath(); ctx.moveTo(-L / 2, -Wd / 2); ctx.lineTo(L * 0.3, -Wd / 2); ctx.quadraticCurveTo(L / 2 + 0.03, 0, L * 0.3, Wd / 2); ctx.lineTo(-L / 2, Wd / 2); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = kind === "cruise" ? "#2f6fd6" : "#a2563e"; ctx.lineWidth = 0.012; ctx.stroke();
      ctx.fillStyle = kind === "cruise" ? "#9bc4e6" : "#c46a4a"; rr(-L * 0.3, -Wd * 0.3, L * 0.45, Wd * 0.6, 0.01); ctx.fill();
    }
    ctx.restore();
  }

  // a big ship seen from above, bow along +x: a box ship's deck is rows of coloured containers, a ferry and a cruise ship
  // are white with their decks, a hull on the slipway is bare primer
  const BOXES = ["#c2483c", "#3a7bd5", "#3aa35a", "#e8812a", "#e9b72e", "#7a8a5a", "#f4f1ea", "#2f4f6f"];
  function ship(x, y, h, kind, seed, t, moving) {
    const L = kind === "cruise" ? 0.5 : kind === "ferry" ? 0.36 : kind === "hull" ? 0.34 : 0.46, Wd = kind === "cruise" ? 0.09 : kind === "box" ? 0.075 : 0.07;
    ctx.save(); ctx.translate(x, y); ctx.rotate(h);
    if (moving) { // the wake
      ctx.strokeStyle = "rgba(235,248,255,.5)"; ctx.lineWidth = 0.014; ctx.lineCap = "round";
      const wob = Math.sin(t * 2) * 0.012;
      ctx.beginPath(); ctx.moveTo(-L / 2, -Wd * 0.3); ctx.lineTo(-L / 2 - 0.5, -Wd * 2 + wob); ctx.moveTo(-L / 2, Wd * 0.3); ctx.lineTo(-L / 2 - 0.5, Wd * 2 - wob); ctx.stroke();
    }
    ctx.fillStyle = "rgba(12,16,20,.3)"; ctx.beginPath(); ctx.ellipse(0.02, 0.03, L / 2, Wd / 2, 0, 0, 6.283); ctx.fill();
    const hull = () => { ctx.beginPath(); ctx.moveTo(-L / 2, -Wd / 2); ctx.lineTo(L * 0.32, -Wd / 2); ctx.quadraticCurveTo(L / 2 + 0.02, 0, L * 0.32, Wd / 2); ctx.lineTo(-L / 2, Wd / 2); ctx.closePath(); };
    hull(); ctx.fillStyle = kind === "box" ? "#23384f" : kind === "hull" ? "#8a4a3a" : "#f6f4ee"; ctx.fill();
    ctx.strokeStyle = "rgba(12,16,20,.55)"; ctx.lineWidth = 0.008; ctx.stroke();
    if (kind === "box") {
      let k = Math.floor(seed * 1e4);
      const bw = 0.034, rows = 3, cols = Math.floor((L * 0.72) / bw);
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        k = (k * 1103515245 + 12345) & 0x7fffffff;
        if (k % 9 === 0) continue; // a gap in the stack
        ctx.fillStyle = BOXES[k % BOXES.length];
        ctx.fillRect(-L * 0.36 + i * bw, -Wd * 0.4 + (j * Wd * 0.8) / rows, bw * 0.9, (Wd * 0.8) / rows - 0.004);
      }
      ctx.fillStyle = "#f4f1ea"; ctx.fillRect(-L * 0.47, -Wd * 0.42, 0.04, Wd * 0.84); // the bridge at the stern
    } else if (kind === "hull") {
      ctx.fillStyle = "#b8b4aa"; ctx.fillRect(-L * 0.3, -Wd * 0.3, L * 0.5, Wd * 0.6);
    } else {
      ctx.fillStyle = "#2f6fd6"; ctx.fillRect(-L / 2, -Wd / 2, L * 0.82, 0.008); ctx.fillRect(-L / 2, Wd / 2 - 0.008, L * 0.82, 0.008);
      ctx.fillStyle = "#e3e0d6"; ctx.fillRect(-L * 0.36, -Wd * 0.32, L * 0.6, Wd * 0.64);
      if (kind === "cruise") { ctx.fillStyle = "#6fc3e8"; ctx.fillRect(-L * 0.1, -Wd * 0.14, 0.05, Wd * 0.28); }
      ctx.fillStyle = "#c2483c"; ctx.beginPath(); ctx.arc(-L * 0.28, 0, Wd * 0.16, 0, 6.283); ctx.fill(); // the funnel
    }
    ctx.restore();
  }
  // a quay crane on the coast at (x, y), its boom reaching out over the water along heading h. The view is from above
  // and a little south, so its height reads as a lift up the screen; the trolley runs out and back along the boom.
  function crane(c, t, s) {
    const lift = 0.16, ux = Math.cos(c.h), uy = Math.sin(c.h), px = -uy, py = ux; // u: out to sea, p: along the quay
    const lw = Math.max(0.01, 1.3 / s);
    // shadow on the ground and the water
    ctx.strokeStyle = "rgba(12,16,20,.25)"; ctx.lineWidth = lw * 2.4;
    ctx.beginPath(); ctx.moveTo(c.x - ux * 0.1 + 0.05, c.y - uy * 0.1 + 0.05); ctx.lineTo(c.x + ux * (c.reach - 0.02) + 0.05, c.y + uy * (c.reach - 0.02) + 0.05); ctx.stroke();
    // four legs from the rails up to the boom
    ctx.strokeStyle = "#c2483c"; ctx.lineWidth = lw * 1.6; ctx.lineCap = "round";
    ctx.beginPath();
    for (const a of [-0.05, 0.05]) for (const b of [-0.035, 0.035]) { const gx = c.x + ux * a + px * b, gy = c.y + uy * a + py * b; ctx.moveTo(gx, gy); ctx.lineTo(gx, gy - lift); }
    ctx.stroke();
    // the boom (two girders) from behind the legs out over the water, and the A-frame over the legs
    ctx.lineWidth = lw * 2;
    ctx.beginPath();
    for (const b of [-0.03, 0.03]) { ctx.moveTo(c.x - ux * 0.12 + px * b, c.y - uy * 0.12 + py * b - lift); ctx.lineTo(c.x + ux * c.reach + px * b, c.y + uy * c.reach + py * b - lift); }
    ctx.stroke();
    ctx.strokeStyle = "#f4f1ea"; ctx.lineWidth = lw * 1.2;
    ctx.beginPath(); ctx.moveTo(c.x, c.y - lift - 0.08); ctx.lineTo(c.x - ux * 0.12, c.y - uy * 0.12 - lift); ctx.moveTo(c.x, c.y - lift - 0.08); ctx.lineTo(c.x + ux * c.reach, c.y + uy * c.reach - lift); ctx.stroke();
    // the trolley and the box on its wires
    const f = 0.06 + (c.reach - 0.1) * (0.5 + 0.5 * Math.sin(t * c.sp + c.ph)), tx = c.x + ux * f, ty = c.y + uy * f;
    const drop = (0.1 + (c.reach - 0.36) * 0.9) * (0.5 + 0.5 * Math.cos(t * c.sp * 2 + c.ph)); // (down to the ship at the wall's foot)
    ctx.fillStyle = "#3d4a5c"; ctx.fillRect(tx - 0.02, ty - lift - 0.015, 0.04, 0.03);
    ctx.strokeStyle = "#1f2328"; ctx.lineWidth = lw * 0.6; ctx.beginPath(); ctx.moveTo(tx, ty - lift); ctx.lineTo(tx, ty - lift + 0.02 + drop); ctx.stroke();
    ctx.fillStyle = BOXES[Math.floor(c.ph * 10) % BOXES.length]; ctx.fillRect(tx - 0.03, ty - lift + 0.02 + drop, 0.06, 0.022);
  }

  function frame(now) {
    raf = 0;
    const city = getCity();
    if (!city || reducedMotion()) { clear(); scene = sceneOf = null; return; }
    if (document.hidden) { last = 0; raf = requestAnimationFrame(frame); return; }
    // 30 frames a second is plenty for this traffic, and halves (on a 120 Hz phone, quarters) what it costs the battery;
    // a frame where the map has moved is drawn at once, so the cars never lag behind their roads
    const ck = cam.x + "," + cam.y + "," + cam.s;
    if (last && now - last < FRAME_MS - 2 && ck === drawnAt) { raf = requestAnimationFrame(frame); return; }
    drawnAt = ck;
    const nb = (getBridges?.()?.length || 0) + 100 * (getHarbor?.()?.length || 0); // (landmarks and harbours may arrive after the mode is entered)
    if (now - hourCheck > 60000) { hourCheck = now; if (scene && streetHour(koHour(clock())).name !== scene.hour) sceneOf = null; } // the hour turned: the street changes with it
    if (sceneOf !== city || scene.nb !== nb) { scene = build(city); scene.nb = nb; sceneOf = city; }
    const S = scene, dt = last ? Math.min(0.1, (now - last) / 1000) : 0, t = now / 1000;
    last = now;
    const { vw, vh, dpr } = metrics(), s = cam.s;
    if (canvas.width !== Math.round(vw * dpr) || canvas.height !== Math.round(vh * dpr)) { canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr); }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (s < 6) { raf = requestAnimationFrame(frame); return; } // too far out to see anything this small
    ctx.setTransform(dpr * s, 0, 0, dpr * s, -cam.x * s * dpr, -cam.y * s * dpr);
    ctx.save(); ctx.clip(S.clip);
    // cloud shadows, far below everything else
    for (const c of S.clouds) {
      c.x += dt * 0.12; if (c.x - c.r > S.box[2] + 1) c.x = S.box[0] - 1 - c.r;
      const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.r);
      g.addColorStop(0, "rgba(16,24,34,.16)"); g.addColorStop(1, "rgba(16,24,34,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(c.x, c.y, c.r * 1.4, c.r * 0.8, 0, 0, 6.283); ctx.fill();
    }
    for (const b of S.boats) {
      b.u += b.dir * b.sp * dt;
      if (b.u > b.t.len - 0.2 || b.u < 0.2) { b.dir *= -1; b.u = Math.max(0.2, Math.min(b.t.len - 0.2, b.u)); }
      const [x, y, h] = at(b.t, b.u), n = h + Math.PI / 2;
      boat(x + Math.cos(n) * b.off, y + Math.sin(n) * b.off, b.dir > 0 ? h : h + Math.PI, b.kind, t);
    }
    for (const tr of S.trains) {
      tr.u += tr.dir * tr.sp * dt;
      if (tr.u > tr.t.len + 1) tr.u = -1; else if (tr.u < -1) tr.u = tr.t.len + 1;
      for (let j = 0; j < tr.cars; j++) {
        const u = tr.u - tr.dir * j * 0.19; if (u < 0 || u > tr.t.len) continue;
        const [x, y, h] = at(tr.t, u);
        car(x, y, h, 0.17, 0.06, j === 0 ? "#e9eef2" : tr.color);
        if (j === 0) { ctx.fillStyle = "#c2483c"; ctx.beginPath(); ctx.arc(x + Math.cos(h) * 0.07 * tr.dir, y + Math.sin(h) * 0.07 * tr.dir, 0.016, 0, 6.283); ctx.fill(); }
      }
    }
    for (const m of S.motor) {
      m.u += m.dir * m.sp * dt;
      if (m.u > m.t.len) m.u = 0; else if (m.u < 0) m.u = m.t.len;
      const [x, y, h] = at(m.t, m.u), n = h + Math.PI / 2, off = 0.032 * m.dir;
      car(x + Math.cos(n) * off, y + Math.sin(n) * off, m.dir > 0 ? h : h + Math.PI, m.len, 0.045, m.color);
    }
    for (const w of S.walkers) {
      moveOnGraph(S, w, dt); w.ph += dt * 9;
      const [x, y] = onGraph(S, w, w.side * 0.13);
      person(x, y, w.color, w.ph, s, w.job);
      if (w.dog) { ctx.fillStyle = "#b07a45"; ctx.beginPath(); ctx.ellipse(x + 0.04, y + 0.01, 0.022, 0.012, 0, 0, 6.283); ctx.fill(); }
    }
    for (const p of S.strollers) {
      p.t -= dt;
      const dx = p.tx - p.x, dy = p.ty - p.y, d = Math.hypot(dx, dy);
      if (d < 0.02) { if (p.t <= 0) { p.tx = G.cx[p.i] + (S.R() - 0.5) * 1.2; p.ty = G.cy[p.i] + (S.R() - 0.5) * 1.1; p.t = 1 + S.R() * 3; } }
      else { const st = Math.min(d, 0.05 * p.sp * dt); p.x += (dx / d) * st; p.y += (dy / d) * st; p.ph += dt * 8; }
      person(p.x, p.y, p.color, p.ph, s, p.job);
    }
    for (const c of S.street) {
      moveOnGraph(S, c, dt);
      const [x, y, h] = onGraph(S, c, ROAD_OFF);
      car(x, y, h, c.len, c.w, c.color);
    }
    // cars on the bridges, up on their decks (the stretch of a long sea bridge beyond the city stays under the veil)
    for (const d of S.decks) {
      d.u += d.dir * d.sp * dt;
      if (d.u > d.t.len) d.u = 0; else if (d.u < 0) d.u = d.t.len;
      const [x, y, h] = at(d.t, d.u), n = h + Math.PI / 2, off = 0.035 * d.dir;
      car(x + Math.cos(n) * off, y + Math.sin(n) * off, d.dir > 0 ? h : h + Math.PI, 0.09, 0.05, d.color, DECK);
    }
    ctx.restore();
    // the harbour, on the water just off the city (outside its tiles, so not clipped to them)
    const P = S.port;
    for (const b of P.boats) {
      b.a += b.sp * dt;
      const x = b.cx + Math.cos(b.a) * b.r, y = b.cy + Math.sin(b.a) * b.r * 0.7;
      boat(x, y, b.a + (b.sp > 0 ? Math.PI / 2 : -Math.PI / 2), "boat", t);
    }
    for (const sh of P.ships) {
      if (sh.t) {
        sh.u += sh.dir * sh.sp * dt;
        if (sh.u > sh.t.len - 0.1 || sh.u < 0.1) { sh.dir *= -1; sh.u = Math.max(0.1, Math.min(sh.t.len - 0.1, sh.u)); }
        const [x, y, h] = at(sh.t, sh.u);
        ship(x, y, sh.dir > 0 ? h : h + Math.PI, sh.kind, sh.seed, t, true);
      } else ship(sh.x, sh.y, sh.h, sh.kind, sh.seed, t, false);
    }
    for (const c of P.cranes) crane(c, t, s);
    // birds: a small flock now and then, high above (their shadows on the ground below them)
    S.nextBirds -= dt;
    if (S.nextBirds <= 0) {
      S.nextBirds = 9 + S.R() * 10;
      const y = S.box[1] + S.R() * (S.box[3] - S.box[1]), n = 3 + ((S.R() * 4) | 0), sp = 0.9 + S.R() * 0.4;
      for (let j = 0; j < n; j++) S.birds.push({ x: S.box[0] - 1 - j * 0.18, y: y + (j % 2 ? 1 : -1) * Math.ceil(j / 2) * 0.16, sp, ph: S.R() * 6 });
    }
    S.birds = S.birds.filter((b) => b.x < S.box[2] + 2);
    for (const b of S.birds) {
      b.x += b.sp * dt; b.y -= b.sp * dt * 0.18; b.ph += dt * 11;
      const f = Math.sin(b.ph) * 0.05, hy = b.y - 1.1;
      ctx.fillStyle = "rgba(12,16,20,.18)"; ctx.beginPath(); ctx.ellipse(b.x + 0.3, b.y, 0.05, 0.02, 0, 0, 6.283); ctx.fill();
      ctx.strokeStyle = "#1f2328"; ctx.lineWidth = Math.max(0.014, 1.4 / s); ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.beginPath(); ctx.moveTo(b.x - 0.07, hy - f); ctx.quadraticCurveTo(b.x - 0.03, hy - 0.03 - f * 0.4, b.x, hy); ctx.quadraticCurveTo(b.x + 0.03, hy - 0.03 - f * 0.4, b.x + 0.07, hy - f); ctx.stroke();
    }
    // nothing over the banners, names and landmark pictures drawn on the map below
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const b of getBoxes()) if (b.kind !== "ui") ctx.clearRect(b.box[0], b.box[1], b.box[2] - b.box[0], b.box[3] - b.box[1]);
    raf = requestAnimationFrame(frame);
  }
  function clear() { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); last = 0; }

  // the person under a world point (x, y) at scale s, nearest first, or null: for the map's tooltip
  function personAt(x, y, s) {
    const S = scene; if (!S || !getCity()) return null;
    const r = Math.max(0.027, 2.2 / s), reach = Math.max(r * 2.2, 7 / s);
    let best = null, bd = reach;
    const test = (px, py, job) => { const d = Math.hypot(px - x, py - (y + r * 1.4)); if (d < bd) { bd = d; best = job; } }; // (the body stands above the feet)
    for (const w of S.walkers) { const [px, py] = onGraph(S, w, w.side * 0.13); test(px, py, w.job); }
    for (const p of S.strollers) test(p.x, p.y, p.job);
    return best ? { job: best, ...whoIs(S.city, best) } : null;
  }

  return {
    personAt,
    // called on every map render: starts the loop when the mode is on (it stops itself when the mode ends)
    wake() { if (!raf && getCity() && !reducedMotion()) { last = 0; raf = requestAnimationFrame(frame); } else if (!getCity() && !raf) clear(); },
    get running() { return !!raf; },
    get scene() { return scene; },
  };
}
