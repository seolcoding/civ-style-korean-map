// 주요 장면의 연출: a small particle engine over the map for the places the video and 틀어 두기 stop at.
//   자갈치·공동어시장 — 고등어가 물 위로 뛰어오르고, 경매장 생선 상자 안에서 생선이 팔딱인다 (물보라·물결)
//   화천 산천어축제   — 얼음 구멍 사이로 산천어가 뛴다
//   벚꽃 명소        — 꽃잎이 바람에 흩날리고 꽃가루가 떠다닌다 (진해·윤중로·석촌호수·보문·경포)
//   불꽃축제         — 불꽃이 솟아 터진다 (광안리·여의도·영일대)
//   세계유산         — 금빛 반짝이가 피어오른다
//
// The way it works follows how Minecraft (Java Edition) draws its weather and festival effects, rebuilt here in plain
// canvas code rather than improvised:
//   · a fixed 20-tick-per-second simulation, drawn every frame between the last two ticks (Particle xo/x + partialTick);
//   · each particle has an age and a lifetime, a gravity and a friction multiplied into its velocity each tick
//     (Particle.tick), and the engine evicts the oldest past a cap (ParticleEngine's EvictingQueue);
//   · emitters work like Block.animateTick: every tick a few random spots around the place are tried and each spawns
//     with a small chance (LeavesBlock's falling leaves, FireflyBushBlock's fireflies);
//   · 꽃잎 move as FallingLeavesParticle (cherry): slow fall, a wind push that grows with age (flowAway), a spin
//     that speeds up; 꽃가루·반짝이 as FireflyParticle: wander, change course now and then, fade in and out;
//   · 불꽃 as FireworkRocketEntity + FireworkParticles: the rocket speeds up as it climbs, bursts into a ball,
//     a star, a flower or a fountain; sparks slow by 0.91 a tick, fade after half their life towards a fade colour,
//     may flicker and may leave a trail;
//   · 물고기 as AbstractFish out of water: a jump is one impulse and then gravity and drag; landing in the water throws
//     droplets (WaterDropParticle) and a ring (as the Immersive Water and Effective mods do), more the faster it falls.
// Distances inside a particle are in "blocks" from its anchor, and a block is a few screen pixels whatever the zoom, so
// each effect reads the same on a drive stop and in 도시 뷰. Nothing runs when motion is reduced or the page is hidden.
import { pickHex } from "./world.js";
import { toGrid } from "./geo.js";

const TICK = 50; // ms: 20 ticks a second, as Minecraft
const FRAME_MS = 1000 / 30;

// the places. lm: a landmark id (landmarks.json), ll: [lon, lat] where there is none; r: how far around (world units)
const SPOTS = [
  { id: "jagalchi", kind: "fish", lm: "lm111", r: 2.2, crates: 4 }, // 자갈치시장
  { id: "gongdong", kind: "fish", lm: "lm125", r: 2.2, crates: 6 }, // 부산공동어시장: 새벽 고등어 경매
  { id: "hwacheon", kind: "fish", lm: "lm589", r: 1.4, river: true, trout: true }, // 화천 산천어축제
  { id: "jinhae", kind: "blossom", ll: [128.6669, 35.1556], r: 2.2, wind: 7 }, // 진해 군항제 (여좌천)
  { id: "yunjung", kind: "blossom", lm: "lm165", r: 1.3, wind: 6 }, // 여의도 윤중로
  { id: "seokchon", kind: "blossom", lm: "lm177", r: 1.1, wind: 5 }, // 석촌호수
  { id: "bomun", kind: "blossom", lm: "lm520", r: 1.5, wind: 6 }, // 경주 보문관광단지
  { id: "gyeongpo", kind: "blossom", lm: "lm419", r: 1.3, wind: 7 }, // 강릉 경포호
  { id: "gwangan", kind: "fireworks", lm: "lm008", r: 0.8 }, // 부산불꽃축제 (광안대교)
  { id: "yeouido", kind: "fireworks", lm: "lm165", r: 0.8 }, // 서울세계불꽃축제
  { id: "yeongildae", kind: "fireworks", lm: "lm511", r: 0.7 }, // 포항국제불빛축제
];
const CRATE = 1.5; // the fish boxes are drawn half again as big as a block, to read on a drive stop
const MIN_S = { fish: 10, blossom: 8, fireworks: 7, glow: 8 }; // px per world unit before a place's effect starts

const PETALS = ["#f9c9d6", "#f6b4c7", "#fde3ea", "#f3a6bd", "#fff1f4"];
const POLLEN = ["#ffe58a", "#fff3b8", "#ffd45c"];
const GOLD = ["#ffd86b", "#fff0b0", "#ffc23d"];
// 불꽃 colours (a burst takes one or two) and what they fade to
const FIRE = ["#ff4d5e", "#ffd23f", "#4dd6ff", "#ff7ad9", "#7dff8a", "#ffffff", "#ffa23a", "#9d7bff"];
const FADE = ["#fff4c2", "#ffd0e8", "#c6f2ff", "#ffffff"];
// 고등어 (back, stripes, belly) and 산천어 (olive back, pink band)
const MACKEREL = ["#2f6f86", "#173c4d", "#dfe9ec"], TROUT = ["#6f7b4a", "#c25b6e", "#efe6d6"];

const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const pick = (a) => a[(Math.random() * a.length) | 0];
const gauss = () => { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283 * Math.random()); };
// Minecraft's fade-in/fade-out envelope (FireflyParticle.getFadeAmount)
const envelope = (p, fin, fout) => (p >= 1 - fout ? (1 - p) / fout : p <= fin ? p / fin : 1);

export function makeFx({ canvas, cam, G, W, metrics, reducedMotion, landmarks, wonders, layers, getCity, getBoxes }) {
  const ctx = canvas.getContext("2d");
  let raf = 0, last = 0, acc = 0, drawnAt = "", spots = null, spotsKey = "";
  let parts = [];
  const glowCache = new Map();

  // ---- the places, resolved to world points once landmarks and wonders are in ----
  function resolve() {
    const lms = landmarks(), ws = wonders();
    const key = `${lms.length},${ws.length}`;
    if (spots && key === spotsKey) return spots;
    spotsKey = key;
    const byId = Object.fromEntries(lms.map((l) => [l.id, l]));
    spots = [];
    for (const s of SPOTS) {
      const lm = s.lm && byId[s.lm];
      const [x, y] = lm ? [lm.x, lm.y] : s.ll ? toGrid(...s.ll, W.R || 1000) : [NaN, NaN];
      if (!Number.isFinite(x)) continue;
      spots.push({ ...s, x, y, seen: false, crateList: null });
    }
    for (const w of ws) if (w.cell != null) spots.push({ id: `wonder-${w.name}`, kind: "glow", x: G.cx[w.cell], y: G.cy[w.cell], r: 0.9, seen: false });
    return spots;
  }
  const sea = (x, y) => { const i = pickHex(W, x, y); return i < 0 || W.owner[i] < 0; };
  // in 도시 뷰 the raised city's south wall hides the water just below it: no fish there
  function hidden(x, y) {
    const c = getCity();
    if (!c) return false;
    const cells = c._fxSet || (c._fxSet = new Set(c.cells));
    return [0.15, 0.3, 0.45].some((d) => cells.has(pickHex(W, x, y - d)));
  }
  // the water near a fish market (the sea within r) or a festival (its river), as points to jump from; the nearest first
  function waterNear(sp) {
    const out = [];
    if (sp.river) { // along the river's line, every 0.1
      for (const rv of layers().rivers || []) for (const ln of rv.lines || []) for (let j = 1; j < ln.length; j++) {
        const [ax, ay] = ln[j - 1], [bx, by] = ln[j], n = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.1);
        for (let t = 0; t < n; t++) { const x = ax + ((bx - ax) * t) / n, y = ay + ((by - ay) * t) / n; if (Math.hypot(x - sp.x, y - sp.y) < sp.r) out.push([x, y]); }
      }
      return out;
    }
    for (let gx = -sp.r; gx <= sp.r; gx += 0.12) for (let gy = -sp.r; gy <= sp.r; gy += 0.12) {
      const x = sp.x + gx, y = sp.y + gy, d = Math.hypot(gx, gy);
      if (d <= sp.r && sea(x, y) && !sea(x + 0.6, y) + !sea(x - 0.6, y) + !sea(x, y + 0.6) + !sea(x, y - 0.6) >= 1) out.push([x, y, d]); // (near the quay)
    }
    return out.sort((a, b) => a[2] - b[2]).slice(0, 60);
  }

  // ---- particles. Every one: kind, anchor (ax, ay world), x (east) y (south) z (up) in blocks, the same a tick ago,
  // velocity, age, life ----
  function add(p) {
    p.px = p.x; p.py = p.y; p.pz = p.z; p.age = 0; p.dead = false;
    parts.push(p);
  }
  function cap() { return metrics().vw <= 760 ? 260 : 900; }

  function spark(ax, ay, x, y, z, vx, vy, vz, col, fade, trail, flicker) {
    add({ k: "spark", ax, ay, x, y, z, vx, vy, vz, g: 0.1, fr: 0.91, life: 48 + ((Math.random() * 12) | 0), c: rgb(col), fc: fade ? rgb(fade) : null, a: 0.99, trail, flicker, size: 1 });
  }
  function drops(ax, ay, x, y, n, power = 1) {
    for (let i = 0; i < n; i++) {
      add({ k: "drop", ax, ay, x, y, z: 0, vx: gauss() * 0.06 * power, vy: gauss() * 0.06 * power, vz: (Math.random() * 0.2 + 0.1) * power,
        g: 0.06, life: Math.round(8 / (Math.random() * 0.8 + 0.2)) });
    }
  }
  const ring = (ax, ay, x, y, big = 1) => add({ k: "ring", ax, ay, x, y, z: 0, vx: 0, vy: 0, vz: 0, life: Math.round(18 * big), big });

  // ---- what each place does on a tick (Block.animateTick) ----
  function emit(sp, phone) {
    const R = sp.r;
    if (sp.kind === "fish") {
      if (!sp.crateList && sp.crates) sp.crateList = crates(sp);
      if (Math.random() < (phone ? 0.05 : 0.09)) { // a fish jumps somewhere in the water off the market
        sp.water ??= waterNear(sp);
        for (let t = 0; t < 4 && sp.water.length; t++) {
          const [x, y] = pick(sp.water);
          if (hidden(x, y)) continue;
          const h = Math.random() * 6.283, sp0 = 0.16 + Math.random() * 0.12;
          add({ k: "fish", ax: x, ay: y, x: 0, y: 0, z: 0, vx: Math.cos(h) * sp0, vy: Math.sin(h) * sp0 * 0.6, vz: 0.5 + Math.random() * 0.18, life: 60, pal: sp.trout ? TROUT : MACKEREL, len: 1.6 + Math.random() * 0.6 });
          drops(x, y, 0, 0, phone ? 3 : 6); ring(x, y, 0, 0, 0.8);
          break;
        }
      }
      for (const c of sp.crateList || []) for (const f of c.fish) { // flopping in the boxes (AbstractFish.aiStep on the ground)
        if (f.z <= 0 && --f.wait <= 0) {
          f.vz = 0.32 + Math.random() * 0.1; f.vx = (Math.random() * 2 - 1) * 0.05; f.vy = (Math.random() * 2 - 1) * 0.04; f.spin = (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.3);
          f.wait = 4 + ((Math.random() * 14) | 0);
        }
      }
    } else if (sp.kind === "blossom") {
      const n = phone ? 2 : 5; // tries per tick
      for (let t = 0; t < n; t++) {
        const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * R, x = sp.x + Math.cos(a) * d, y = sp.y + Math.sin(a) * d * 0.85;
        if (sea(x, y)) continue;
        if (Math.random() < 0.55) { // FallingLeavesParticle, cherry: fallAcceleration 0.25, windBig 2, flowAway, no swirl
          const r = Math.random(), wind = sp.wind; // (vanilla cherry: 2; a festival breeze here)
          add({ k: "petal", ax: x, ay: y, x: 0, y: 0, z: 4 + Math.random() * 4, vx: 0, vy: 0, vz: 0, g: 0.25 * 1.2 * 0.0025, life: 300,
            flx: Math.cos((r * 60 - 20) * Math.PI / 180) * wind, fly: Math.sin((r * 60 - 20) * Math.PI / 180) * wind * 0.5,
            roll: Math.random() * 6.283, rs: (Math.random() < 0.5 ? -30 : 30) * Math.PI / 180, sa: (Math.random() < 0.5 ? -5 : 5) * Math.PI / 180,
            sw: (1000 + r * 3000) * Math.PI / 180, c: pick(PETALS), size: Math.random() < 0.5 ? 1 : 1.4, rest: 10 + ((Math.random() * 16) | 0) });
        } else if (Math.random() < 0.35) mote(x, y, POLLEN, 2 + Math.random() * 5, 0.004);
      }
    } else if (sp.kind === "glow") {
      if (Math.random() < (phone ? 0.25 : 0.55)) { const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * R; mote(sp.x + Math.cos(a) * d, sp.y + Math.sin(a) * d * 0.8, GOLD, Math.random() * 3, 0.025); }
    } else if (sp.kind === "fireworks") {
      const rockets = parts.reduce((n, p) => n + (p.k === "rocket" && p.ax === sp.x ? 1 : 0), 0);
      const go = !sp.seen ? 2 : rockets < (phone ? 2 : 3) && Math.random() < (phone ? 0.03 : 0.045) ? 1 : 0;
      sp.seen = true;
      for (let j = 0; j < go; j++) add({ k: "rocket", ax: sp.x + (Math.random() - 0.5) * R, ay: sp.y + (Math.random() - 0.5) * R * 0.4, x: 0, y: 0, z: 0,
        vx: gauss() * 0.02, vy: 0, vz: 0.05, life: 20 + ((Math.random() * 6) | 0) + ((Math.random() * 7) | 0), phone });
    }
  }
  // 꽃가루 and 반짝이: FireflyParticle — wander, change course one tick in twenty, fade in over 30% and out over 50%
  function mote(x, y, cols, z, rise) {
    add({ k: "mote", ax: x, ay: y, x: 0, y: 0, z, vx: (0.5 - Math.random()) * 0.04, vy: (0.5 - Math.random()) * 0.04, vz: rise, rise, fr: 0.96, life: 60 + ((Math.random() * 60) | 0), c: pick(cols), a: 0 });
  }
  // 경매장 생선 상자: blue boxes in rows on the quay, one or two fish in each. They stand beside the market's picture on
  // whichever side is land and (chosen each frame, see placeCrates) clear of the names and pictures on the map
  const COLS = 3;
  const crateAt = (sp, i) => [((i % COLS) - (COLS - 1) / 2) * 2.1 + sp.side[0], Math.floor(i / COLS) * 1.6 + sp.side[1]];
  function crates(sp) {
    const rows = Math.ceil(sp.crates / COLS), B = 0.18 * CRATE; // (B: a block at a middling zoom, to find the land)
    const sides = [[0, 4], [6.5, 0], [-6.5, 0], [0, -4 - rows * 1.6], [0, 7], [9, 2], [-9, 2], [0, -7 - rows * 1.6]];
    sp.sides = sides.filter((o) => { sp.side = o; return Array.from({ length: sp.crates }, (_, i) => crateAt(sp, i)).every(([x, y]) => !sea(sp.x + x * B, sp.y + y * B)); });
    if (!sp.sides.length) sp.sides = sides;
    sp.side = sp.sides[0];
    return Array.from({ length: sp.crates }, (_, i) => ({ i, fish: Array.from({ length: 1 + (i % 2) }, (_, j) => ({ x: (j - 0.5) * 0.5, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, roll: 0, proll: 0, spin: 0, wait: (Math.random() * 20) | 0, h: Math.random() < 0.5 ? 0 : Math.PI })) }));
  }
  function placeCrates(sp, B, s) {
    const rows = Math.ceil(sp.crates / COLS), bx = getBoxes(), c = getCity(), cells = c && (c._fxSet || (c._fxSet = new Set(c.cells)));
    // in 도시 뷰 the boxes stay on the raised city (off it they would float over the blurred map)
    const off = (o) => { if (!cells) return 0; const keep = sp.side; sp.side = o; let n = 0; for (let i = 0; i < sp.crates; i++) { const [x, y] = crateAt(sp, i); if (!cells.has(pickHex(W, sp.x + x * B, sp.y + y * B))) n++; } sp.side = keep; return n * 1e6; };
    const hit = (o) => {
      const x0 = (sp.x - cam.x) * s + (o[0] - 3.3) * B * s, x1 = x0 + 6.6 * B * s, y0 = (sp.y - cam.y) * s + (o[1] - 1.2) * B * s, y1 = y0 + (rows * 1.6 + 0.8) * B * s;
      let a = 0;
      for (const { box: q } of bx) a += Math.max(0, Math.min(x1, q[2]) - Math.max(x0, q[0])) * Math.max(0, Math.min(y1, q[3]) - Math.max(y0, q[1]));
      return a + off(o);
    };
    if (hit(sp.side) < 1) return;
    let best = sp.side, bestA = Infinity;
    for (const o of sp.sides) { const a = hit(o); if (a < bestA) { best = o; bestA = a; } }
    sp.side = best;
  }

  // ---- one tick of every particle (Particle.tick and its subclasses) ----
  function tick() {
    const next = [];
    for (const p of parts) {
      p.px = p.x; p.py = p.y; p.pz = p.z;
      if (++p.age > p.life) continue;
      switch (p.k) {
        case "petal": {
          p.proll = p.roll;
          if (p.z <= 0) { p.vx = p.vy = p.vz = 0; break; } // (lies on the ground a moment, then goes)
          const ratio = Math.min(p.age / 300, 1), f = Math.pow(ratio, 1.25);
          p.vx += (p.flx * f + ratio * Math.cos(ratio * p.sw) * 1.5) * 0.0025; p.vy += (p.fly * f + ratio * Math.sin(ratio * p.sw) * 0.8) * 0.0025; p.vz -= p.g;
          p.rs += p.sa / 20; p.roll += p.rs / 20;
          p.x += p.vx; p.y += p.vy; p.z += p.vz;
          if (p.z <= 0) { p.z = 0; p.life = p.age + p.rest + 20; }
          break;
        }
        case "mote": {
          const prog = p.age / p.life;
          p.a = envelope(prog, 0.3, 0.5);
          if (Math.random() > 0.95 || p.age === 1) { p.vx = -0.05 + 0.1 * Math.random(); p.vy = (-0.05 + 0.1 * Math.random()) * 0.6; p.vz = -0.03 + 0.06 * Math.random() + p.rise; }
          p.x += p.vx; p.y += p.vy; p.z = Math.max(0.2, p.z + p.vz);
          p.vx *= p.fr; p.vy *= p.fr; p.vz *= p.fr;
          break;
        }
        case "rocket": { // FireworkRocketEntity: horizontal ×1.15, +0.04 up each tick, a spark trail behind
          p.vx *= 1.15; p.vz += 0.04;
          p.x += p.vx; p.z += p.vz;
          if (!p.phone || p.age % 2) add({ k: "spark", ax: p.ax, ay: p.ay, x: p.x, y: p.y, z: p.z - 0.3, vx: gauss() * 0.05, vy: gauss() * 0.02, vz: -p.vz * 0.5, g: 0.1, fr: 0.91, life: 12 + ((Math.random() * 6) | 0), c: [255, 226, 170], fc: null, a: 0.8, size: 0.6 });
          if (p.age >= p.life) { burst(p); continue; }
          break;
        }
        case "spark": { // SimpleAnimatedParticle + FireworkParticles.SparkParticle
          p.vz -= 0.04 * p.g;
          p.x += p.vx; p.y += p.vy; p.z += p.vz;
          p.vx *= p.fr; p.vy *= p.fr; p.vz *= p.fr;
          if (p.age > p.life / 2) {
            p.a = 1 - (p.age - p.life / 2) / p.life;
            if (p.fc) for (let i = 0; i < 3; i++) p.c[i] += (p.fc[i] - p.c[i]) * 0.2;
          }
          if (p.trail && p.age < p.life / 2 && (p.age + p.life) % 2 === 0 && parts.length < cap()) {
            const t = { k: "spark", ax: p.ax, ay: p.ay, x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, g: 0.1, fr: 0.91, life: p.life, c: [...p.c], fc: p.fc, a: 0.99, flicker: p.flicker, size: 0.8 };
            add(t); t.age = t.life / 2 | 0;
          }
          break;
        }
        case "flash": case "dusk": case "ring": break;
        case "drop": { // WaterDropParticle
          p.vz -= p.g; p.x += p.vx; p.y += p.vy; p.z += p.vz;
          p.vx *= 0.98; p.vy *= 0.98; p.vz *= 0.98;
          if (p.z <= 0) { if (Math.random() < 0.5) continue; p.z = 0; p.vz = 0; p.vx *= 0.7; p.vy *= 0.7; }
          break;
        }
        case "fish": { // an entity in the air: gravity 0.08, drag 0.98 up and down, 0.91 sideways
          p.vz -= 0.08; p.vz *= 0.98; p.vx *= 0.91; p.vy *= 0.91;
          p.x += p.vx; p.y += p.vy; p.z += p.vz;
          if (p.z <= 0 && p.vz < 0) { // back in: the faster it falls, the bigger the splash (Immersive Water)
            const v = Math.min(1.6, -p.vz / 0.5);
            drops(p.ax, p.ay, p.x, p.y, Math.round(4 + v * 8), 0.8 + v * 0.5); ring(p.ax, p.ay, p.x, p.y, 0.8 + v * 0.6);
            continue;
          }
          break;
        }
      }
      next.push(p);
    }
    parts = next;
    // the boxes' fish (they live with their box, not in the particle list)
    for (const sp of spots || []) for (const c of sp.crateList || []) for (const f of c.fish) {
      f.px = f.x; f.py = f.y; f.pz = f.z; f.proll = f.roll;
      if (f.z <= 0 && f.vz <= 0) continue;
      f.vz -= 0.08; f.vz *= 0.98; f.vx *= 0.91; f.vy *= 0.91;
      f.x = Math.max(-0.45, Math.min(0.45, f.x + f.vx)); f.y = Math.max(-0.15, Math.min(0.15, f.y + f.vy)); f.z += f.vz; f.roll += f.spin;
      if (f.z <= 0) { f.z = 0; f.vz = 0; f.roll = Math.round(f.roll / Math.PI) * Math.PI; if (Math.random() < 0.6 && sp.vis) { const [cx, cy] = crateAt(sp, c.i); drops(sp.x, sp.y, (cx + f.x) * CRATE, (cy + f.y) * CRATE - 0.5, 2, 0.6); }; }
    }
    // the engine's cap: the oldest go first (EvictingQueue)
    const n = cap();
    if (parts.length > n) parts.splice(0, parts.length - n);
  }
  // FireworkParticles.Starter: the shapes, the flash, and (ours) a dusk behind the burst so it shows on a daylit map
  const SPREAD = 1.7;
  const STAR = [[0, 1], [0.3455, 0.309], [0.9511, 0.309], [0.3796, -0.1265], [0.6122, -0.8041], [0, -0.3592]];
  // 무궁화: five petals, one pointing up; its right half from the top round to the bottom (the shape mirrors it)
  const FLOWER = Array.from({ length: 21 }, (_, i) => { const a = Math.PI / 2 - (i / 20) * Math.PI, r = 0.35 + 0.65 * (1 + Math.cos(5 * (a - Math.PI / 2))) / 2; return [Math.cos(a) * r, Math.sin(a) * r]; });
  function burst(r) {
    const { ax, ay, x, y, z } = r, phone = r.phone;
    const cols = [pick(FIRE)]; if (Math.random() < 0.5) cols.push(pick(FIRE));
    const fade = Math.random() < 0.55 ? pick(FADE) : null, trail = !phone && Math.random() < 0.25, flicker = Math.random() < 0.4;
    const S = (vx, vy, vz) => spark(ax, ay, x, y, z, vx * SPREAD, vy * SPREAD, vz * SPREAD, pick(cols), fade, trail, flicker); // (SPREAD: a burst wide enough to read from above)
    const roll = Math.random();
    if (roll < (phone ? 0.75 : 0.5)) ball(0.25 + (phone ? 0 : 0.1), 2, S);
    else if (roll < 0.62 && !phone) ball(0.5, 3, S);
    else if (roll < 0.8) shape(0.5, Math.random() < 0.5 ? STAR : FLOWER, S);
    else for (let i = 0; i < (phone ? 40 : 70); i++) S(gauss() * 0.15, gauss() * 0.06, Math.random() * 0.5); // the fountain
    add({ k: "flash", ax, ay, x, y, z, vx: 0, vy: 0, vz: 0, life: 4, c: rgb(cols[0]) });
    add({ k: "dusk", ax, ay, x, y, z, vx: 0, vy: 0, vz: 0, life: 46 });
  }
  // a hollow ball of sparks: the outer shell of a cube of points, each pushed out to the same speed (createParticleBall)
  function ball(speed, size, S) {
    for (let i = -size; i <= size; i++) for (let j = -size; j <= size; j++) for (let k = -size; k <= size; k++) {
      const dx = j + (Math.random() - Math.random()) * 0.5, dy = i + (Math.random() - Math.random()) * 0.5, dz = k + (Math.random() - Math.random()) * 0.5;
      const d = Math.hypot(dx, dy, dz) / speed + gauss() * 0.05;
      S(dx / d, (dz / d) * 0.45, dy / d); // (depth is foreshortened: the map is seen from above and a little south)
      if (i !== -size && i !== size && j !== -size && j !== size) k += size * 2 - 1;
    }
  }
  // an outline (half of it, mirrored) swept out at speed, turned a random way about the upright (createParticleShape)
  function shape(speed, pts, S) {
    const f = Math.random() * Math.PI;
    S(pts[0][0] * speed, 0, pts[0][1] * speed);
    for (let i = 0; i < 3; i++) {
      const yaw = f + i * Math.PI * 0.34;
      let [x0, y0] = pts[0];
      for (let j = 1; j < pts.length; j++) {
        const [x1, y1] = pts[j];
        for (let t = 0.25; t <= 1; t += 0.25) {
          const u = (x0 + (x1 - x0) * t) * speed, v = (y0 + (y1 - y0) * t) * speed;
          for (const m of [-1, 1]) S(u * Math.cos(yaw) * m, u * Math.sin(yaw) * m * 0.45, v);
        }
        x0 = x1; y0 = y1;
      }
    }
  }

  // ---- drawing ----
  function glow(c, a) { // a soft round light, cached per colour
    const key = c.join();
    let g = glowCache.get(key);
    if (!g) {
      g = document.createElement("canvas"); g.width = g.height = 32;
      const x = g.getContext("2d"), gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
      gr.addColorStop(0, `rgba(255,255,255,1)`); gr.addColorStop(0.18, `rgba(${c[0]},${c[1]},${c[2]},1)`); gr.addColorStop(0.5, `rgba(${c[0]},${c[1]},${c[2]},.35)`); gr.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
      x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
      if (glowCache.size > 120) glowCache.clear();
      glowCache.set(key, g);
    }
    return g;
  }
  function frame(now) {
    raf = 0;
    if (reducedMotion()) { clear(); return; }
    if (document.hidden) { last = 0; raf = requestAnimationFrame(frame); return; }
    const ck = cam.x + "," + cam.y + "," + cam.s;
    if (last && now - last < FRAME_MS - 2 && ck === drawnAt) { raf = requestAnimationFrame(frame); return; }
    drawnAt = ck;
    const dt = last ? Math.min(250, now - last) : 0;
    last = now;
    const { vw, vh, dpr } = metrics(), s = cam.s, phone = vw <= 760;
    const SP = resolve();
    // which places are on screen and near enough
    let any = false;
    for (const sp of SP) {
      const sx = (sp.x - cam.x) * s, sy = (sp.y - cam.y) * s, m = sp.r * s + 120;
      sp.vis = s >= MIN_S[sp.kind] && sx > -m && sx < vw + m && sy > -m && sy < vh + m;
      if (!sp.vis) sp.seen = false;
      any ||= sp.vis;
    }
    if (!any) parts = []; // (gone from view: what was left goes with it)
    acc += dt;
    while (acc >= TICK) { acc -= TICK; for (const sp of SP) if (sp.vis) emit(sp, phone); tick(); }
    const pt = acc / TICK; // between the last tick and the next
    if (canvas.width !== Math.round(vw * dpr) || canvas.height !== Math.round(vh * dpr)) { canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr); }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!any && !parts.length) { clear(); last = 0; acc = 0; return; } // nothing to show: sleep until the map moves again
    const bpx = Math.max(5, Math.min(13, 4 + s * 0.08)), B = bpx / s; // a block, in px and in world units
    ctx.setTransform(dpr * s, 0, 0, dpr * s, -cam.x * s * dpr, -cam.y * s * dpr);
    const L = (a, b) => a + (b - a) * pt;
    const wx = (p) => p.ax + L(p.px, p.x) * B, wy = (p) => p.ay + (L(p.py, p.y) - L(p.pz, p.z)) * B, gy = (p) => p.ay + L(p.py, p.y) * B;
    const px = 1 / s;
    // the ground layer first: dusk behind bursts, rings on the water, crates on the quay, petals lying down
    for (const p of parts) {
      if (p.k === "dusk") {
        const f = p.age / p.life, a = 0.5 * Math.sin(Math.min(1, f * 5) * Math.PI / 2) * (1 - f * f), R = 15 * B;
        const g = ctx.createRadialGradient(wx(p), wy(p), 0, wx(p), wy(p), R);
        g.addColorStop(0, `rgba(10,14,38,${a})`); g.addColorStop(0.55, `rgba(10,14,38,${a * 0.7})`); g.addColorStop(1, "rgba(10,14,38,0)");
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(wx(p), wy(p), R, 0, 6.283); ctx.fill();
      } else if (p.k === "ring") {
        const f = (p.age + pt) / p.life, r = (0.4 + f * 2.4 * p.big) * B;
        ctx.strokeStyle = `rgba(240,250,255,${0.75 * (1 - f)})`; ctx.lineWidth = Math.max(1.2, 1.6 * (1 - f) + 0.6) * px;
        ctx.beginPath(); ctx.ellipse(wx(p), gy(p), r, r * 0.45, 0, 0, 6.283); ctx.stroke();
      }
    }
    const cityCells = getCity() && (getCity()._fxSet || (getCity()._fxSet = new Set(getCity().cells)));
    for (const sp of SP) if (sp.vis && sp.crateList && (!cityCells || cityCells.has(pickHex(W, sp.x, sp.y)))) { placeCrates(sp, B * CRATE, s); for (const c of sp.crateList) drawCrate(sp, c, B, px, pt); }
    // shadows of things in the air, then the things
    for (const p of parts) {
      switch (p.k) {
        case "petal": {
          const x = wx(p), y = wy(p), sz = (p.size * 2.6) * px, r = L(p.proll ?? p.roll, p.roll);
          const fadeOut = p.z <= 0 ? Math.max(0, Math.min(1, (p.life - p.age) / 20)) : 1;
          ctx.globalAlpha = 0.95 * fadeOut;
          ctx.save(); ctx.translate(x, y); ctx.rotate(r); ctx.scale(1, 0.55 + 0.45 * Math.abs(Math.sin(r * 1.7)));
          ctx.fillStyle = p.c; ctx.beginPath(); ctx.ellipse(0, 0, sz, sz * 0.62, 0, 0, 6.283); ctx.fill();
          ctx.fillStyle = "rgba(214,98,132,.55)"; ctx.beginPath(); ctx.arc(sz * 0.75, 0, sz * 0.22, 0, 6.283); ctx.fill(); // the notch
          ctx.restore(); ctx.globalAlpha = 1;
          break;
        }
        case "drop": {
          ctx.fillStyle = "rgba(236,248,255,.92)"; ctx.beginPath(); ctx.arc(wx(p), wy(p), 1.5 * px, 0, 6.283); ctx.fill();
          break;
        }
        case "fish": drawFish(p, wx(p), wy(p), gy(p), B, px, pt); break;
      }
    }
    // nothing on the ground over the banners, names and landmark pictures (as life.js); the lights in the sky go over
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const b of getBoxes()) if (b.kind !== "ui") ctx.clearRect(b.box[0], b.box[1], b.box[2] - b.box[0], b.box[3] - b.box[1]);
    ctx.setTransform(dpr * s, 0, 0, dpr * s, -cam.x * s * dpr, -cam.y * s * dpr);
    // lights last, added together so they glow
    ctx.globalCompositeOperation = "lighter";
    for (const p of parts) {
      if (p.k === "spark") {
        if (p.flicker && !(p.age < p.life / 3 || (((p.age + p.life) / 3) | 0) % 2 === 0)) continue;
        const sz = (p.size || 1) * (1 - 0.45 * (p.age / p.life)) * 4.2 * px;
        ctx.globalAlpha = Math.max(0, p.a ?? 1);
        ctx.drawImage(glow(p.c.map((v) => v | 0)), wx(p) - sz, wy(p) - sz, sz * 2, sz * 2);
      } else if (p.k === "flash") {
        const f = (p.age + pt) / p.life, sz = 18 * px * (0.6 + f);
        ctx.globalAlpha = Math.max(0, 0.7 * (1 - f)); ctx.drawImage(glow(p.c), wx(p) - sz, wy(p) - sz, sz * 2, sz * 2);
      } else if (p.k === "rocket") {
        const sz = 5 * px; ctx.globalAlpha = 1; ctx.drawImage(glow([255, 236, 190]), wx(p) - sz, wy(p) - sz, sz * 2, sz * 2);
      } else if (p.k === "mote") {
        const gold = GOLD.includes(p.c), c = rgb(p.c), sz = (gold ? 7 : 5) * px * (0.8 + 0.2 * Math.sin(now / 180 + p.ax * 50));
        ctx.globalAlpha = Math.min(1, p.a * (gold ? 1.2 : 0.9)); ctx.drawImage(glow(c), wx(p) - sz, wy(p) - sz, sz * 2, sz * 2);
        if (gold) { // 반짝: a four-point twinkle on the gold ones
          const t = sz * 1.6 * (0.6 + 0.4 * Math.sin(now / 140 + p.ay * 70));
          ctx.strokeStyle = `rgba(255,250,225,${p.a})`; ctx.lineWidth = 1.2 * px;
          ctx.beginPath(); ctx.moveTo(wx(p) - t, wy(p)); ctx.lineTo(wx(p) + t, wy(p)); ctx.moveTo(wx(p), wy(p) - t); ctx.lineTo(wx(p), wy(p) + t); ctx.stroke();
        }
      }
    }
    ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
    raf = requestAnimationFrame(frame);
  }
  // a fish seen from above and a little south: a body along its flight on screen, a tail that beats, a shadow on the water
  function drawFish(p, x, y, g, B, px, pt) {
    const [back, stripe, belly] = p.pal, len = p.len * B * 0.9, w = len * 0.32;
    const vx = p.vx, vy = p.vy - p.vz; // the way it moves on screen
    const h = Math.atan2(vy, vx);
    ctx.fillStyle = "rgba(20,40,60,.22)"; ctx.beginPath(); ctx.ellipse(x, g, len * 0.5, len * 0.16, 0, 0, 6.283); ctx.fill();
    ctx.save(); ctx.translate(x, y); ctx.rotate(h);
    const beat = Math.sin((p.age + pt) * 1.4) * w * 0.6;
    ctx.fillStyle = back; ctx.beginPath(); ctx.moveTo(-len * 0.42, 0); ctx.lineTo(-len * 0.72, -w * 0.9 + beat); ctx.lineTo(-len * 0.72, w * 0.9 + beat); ctx.closePath(); ctx.fill(); // the tail
    ctx.fillStyle = belly; ctx.beginPath(); ctx.ellipse(0, 0, len * 0.5, w * 0.5, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = back; ctx.beginPath(); ctx.ellipse(0, -w * 0.14, len * 0.48, w * 0.32, 0, 0, 6.283); ctx.fill();
    ctx.strokeStyle = stripe; ctx.lineWidth = Math.max(0.6 * px, w * 0.1); ctx.beginPath();
    for (let i = -2; i <= 2; i++) { ctx.moveTo(i * len * 0.12, -w * 0.38); ctx.lineTo(i * len * 0.12 + len * 0.06, -w * 0.05); }
    ctx.stroke();
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(len * 0.33, -w * 0.08, Math.max(0.7 * px, w * 0.12), 0, 6.283); ctx.fill();
    ctx.fillStyle = "#101418"; ctx.beginPath(); ctx.arc(len * 0.34, -w * 0.08, Math.max(0.45 * px, w * 0.07), 0, 6.283); ctx.fill();
    ctx.restore();
  }
  // a blue plastic fish box on the quay with its fish on ice; the fish flop up and turn over
  function drawCrate(sp, c, B, px, pt) {
    B *= CRATE; const [cx, cy] = crateAt(sp, c.i), x = sp.x + cx * B, y = sp.y + cy * B, w = 1.7 * B, h = 1.1 * B, d = 0.35 * B;
    ctx.fillStyle = "rgba(12,16,20,.28)"; ctx.fillRect(x - w / 2 + 0.15 * B, y - h / 2 + 0.2 * B, w, h);
    ctx.fillStyle = "#1f5fa8"; ctx.fillRect(x - w / 2, y + h / 2 - d, w, d + 0.02 * B); // the front wall
    ctx.fillStyle = "#2f7fd0"; ctx.fillRect(x - w / 2, y - h / 2 - d, w, h);
    ctx.fillStyle = "#dceef6"; ctx.fillRect(x - w / 2 + 0.12 * B, y - h / 2 - d + 0.12 * B, w - 0.24 * B, h - 0.24 * B); // ice
    for (const f of c.fish) {
      const fx = x + (f.px + (f.x - f.px) * pt) * B, fz = (f.pz + (f.z - f.pz) * pt) * B, fy = y - d + (f.py + (f.y - f.py) * pt) * B - fz;
      const r = f.proll + (f.roll - f.proll) * pt, len = 1.05 * B, wd = len * 0.3 * Math.max(0.25, Math.abs(Math.cos(r)));
      if (fz > 0.02 * B) { ctx.fillStyle = "rgba(20,40,60,.18)"; ctx.beginPath(); ctx.ellipse(fx, y - d + f.y * B, len * 0.4, len * 0.1, 0, 0, 6.283); ctx.fill(); }
      ctx.save(); ctx.translate(fx, fy); ctx.rotate(f.h + Math.sin(r) * 0.4);
      ctx.fillStyle = MACKEREL[0]; ctx.beginPath(); ctx.moveTo(-len * 0.4, 0); ctx.lineTo(-len * 0.62, -wd * 0.9); ctx.lineTo(-len * 0.62, wd * 0.9); ctx.closePath(); ctx.fill();
      ctx.fillStyle = Math.cos(r) > 0 ? MACKEREL[0] : MACKEREL[2]; ctx.beginPath(); ctx.ellipse(0, 0, len * 0.45, wd * 0.5, 0, 0, 6.283); ctx.fill();
      if (Math.cos(r) > 0) { ctx.strokeStyle = MACKEREL[1]; ctx.lineWidth = Math.max(0.5 * px, wd * 0.12); ctx.beginPath(); for (let i = -2; i <= 2; i++) { ctx.moveTo(i * len * 0.11, -wd * 0.4); ctx.lineTo(i * len * 0.11 + len * 0.05, wd * 0.1); } ctx.stroke(); }
      ctx.restore();
    }
  }
  function clear() { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); }

  return {
    // called on every map render: starts the loop; it puts itself to sleep when no place is in view and nothing is left
    wake() { if (!raf && !reducedMotion()) { last = 0; raf = requestAnimationFrame(frame); } },
    get running() { return !!raf; },
    get count() { return parts.length; },
    kinds() { const o = {}; for (const p of parts) o[p.k] = (o[p.k] || 0) + 1; for (const sp of spots || []) for (const c of sp.crateList || []) if (sp.vis) o.crateFish = (o.crateFish || 0) + c.fish.length; return o; },
    near: (x, y, d = 1.5) => resolve().some((sp) => sp.kind !== "glow" && Math.hypot(sp.x - x, sp.y - y) < d),
    spots: () => resolve().map(({ id, kind, x, y, vis }) => ({ id, kind, x, y, vis })),
  };
}
