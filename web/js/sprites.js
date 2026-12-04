// Civ-style illustrated sprites for landmarks (data/landmarks.json): bridges seen from the side, towers, palaces,
// hanok, 서원, company towers, factories by what they make, and each city's signature product. Every sprite is drawn
// with Canvas 2D paths in a 24-unit box whose ground line is y = 0 (up is negative) and whose width is about ±14
// (bridges ±17), with a dark ink outline and a lit left face, so it reads like a small painted model standing on its tile.
//
//   drawSprite(ctx, key, x, y, h, opts)  draws sprite `key` standing at screen point (x, y), h pixels tall.
//   spriteCanvas(key, h, opts)           the same sprite on its own canvas (for textures, cards or a 3D billboard).
//   SPRITES                              the keys this file knows; an unknown key falls back to a plain marker.
//
// opts: { color } accent for company glass, { accent: "fountain" } for 반포대교.

const INK = "#1d1a16";
const C = {
  stone: "#d8d2c4", stoneD: "#a59e8f", steel: "#e3e1da", steelD: "#9c9a93", water: "#4f86a8", waterL: "#8fbcd4",
  giwa: "#3c434c", giwaL: "#5d6672", wall: "#efe6d2", wood: "#7a4a2a", red: "#a8382a", redD: "#7c261c", gold: "#d9a93a", goldD: "#a87a1c",
  glass: "#7fa6c4", glassD: "#4d7392", green: "#4f8a4a", greenD: "#2f5f33", leaf: "#6fae5a", brick: "#9a4a32", brickD: "#6e3020",
  smoke: "rgba(226,226,222,.85)", flame: "#f39a2b", yellow: "#e9b72e", orange: "#e8812a", earth: "#8a5a34",
};

function path(ctx, pts, close = true) {
  ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  if (close) ctx.closePath();
}
function fs(ctx, fill) { if (fill) { ctx.fillStyle = fill; ctx.fill(); } ctx.stroke(); }
const poly = (ctx, pts, fill) => { path(ctx, pts); fs(ctx, fill); };
const rect = (ctx, x, y, w, h, fill) => { ctx.beginPath(); ctx.rect(x, y, w, h); fs(ctx, fill); };
const circle = (ctx, x, y, r, fill) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); fs(ctx, fill); };
const ellipse = (ctx, x, y, rx, ry, fill) => { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); fs(ctx, fill); };
const line = (ctx, ...pts) => { path(ctx, pts, false); ctx.stroke(); };
// a lit left face over a darker right face (a box seen a little from the left)
function box(ctx, x, y, w, h, light, dark) {
  rect(ctx, x, y, w, h, dark);
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w * 0.55, h); ctx.fillStyle = light; ctx.fill(); ctx.restore();
  rect(ctx, x, y, w, h, null);
}
// a Korean tiled roof: low in the middle, eaves curling up at both ends
function giwa(ctx, x0, x1, y, h, fill = C.giwa) {
  const w = x1 - x0, lift = h * 0.45;
  ctx.beginPath();
  ctx.moveTo(x0 - w * 0.06, y - lift);
  ctx.quadraticCurveTo(x0 + w * 0.12, y + h * 0.05, x0 + w * 0.3, y);
  ctx.lineTo(x1 - w * 0.3, y);
  ctx.quadraticCurveTo(x1 - w * 0.12, y + h * 0.05, x1 + w * 0.06, y - lift);
  ctx.quadraticCurveTo(x1 - w * 0.1, y - h * 0.55, x1 - w * 0.22, y - h);
  ctx.lineTo(x0 + w * 0.22, y - h);
  ctx.quadraticCurveTo(x0 + w * 0.1, y - h * 0.55, x0 - w * 0.06, y - lift);
  ctx.closePath(); fs(ctx, fill);
  ctx.save(); ctx.lineWidth *= 0.6; line(ctx, x0 + w * 0.22, y - h, x1 - w * 0.22, y - h); ctx.restore();
}
// one hanok: white walls with timber posts under a giwa roof (ground at y)
function hanok(ctx, cx, y, w, h, roof = C.giwa) {
  const x0 = cx - w / 2;
  rect(ctx, x0, y - h * 0.55, w, h * 0.55, C.wall);
  ctx.save(); ctx.lineWidth *= 0.7;
  for (let k = 0; k <= 3; k++) line(ctx, x0 + (w * k) / 3, y - h * 0.55, x0 + (w * k) / 3, y);
  ctx.restore();
  giwa(ctx, x0 - w * 0.08, x0 + w * 1.08, y - h * 0.55, h * 0.5, roof);
}
function water(ctx, x0, x1) {
  ctx.save(); ctx.strokeStyle = C.waterL; ctx.lineWidth *= 1.1;
  ctx.beginPath();
  for (let x = x0; x < x1; x += 4) { ctx.moveTo(x, 1); ctx.quadraticCurveTo(x + 1, -0.2, x + 2, 1); ctx.quadraticCurveTo(x + 3, 2.2, x + 4, 1); }
  ctx.stroke(); ctx.restore();
}
function smoke(ctx, x, y) {
  ctx.save(); ctx.strokeStyle = "rgba(29,26,22,.35)";
  for (const [dx, dy, r] of [[0, 0, 1.6], [1.6, -2.4, 2], [3.6, -5, 2.4]]) circle(ctx, x + dx, y + dy, r, C.smoke);
  ctx.restore();
}
function factory(ctx, x0, x1, h, fill = C.stone, dark = C.stoneD) {
  const w = x1 - x0, n = 3, tw = w / n;
  ctx.beginPath(); ctx.moveTo(x0, 0); ctx.lineTo(x0, -h);
  for (let k = 0; k < n; k++) { ctx.lineTo(x0 + tw * k + tw * 0.75, -h - 3); ctx.lineTo(x0 + tw * (k + 1), -h); }
  ctx.lineTo(x1, 0); ctx.closePath(); fs(ctx, dark);
  ctx.save(); ctx.beginPath(); ctx.rect(x0, -h - 3, w * 0.5, h + 3); ctx.clip();
  ctx.beginPath(); ctx.moveTo(x0, 0); ctx.lineTo(x0, -h);
  for (let k = 0; k < n; k++) { ctx.lineTo(x0 + tw * k + tw * 0.75, -h - 3); ctx.lineTo(x0 + tw * (k + 1), -h); }
  ctx.lineTo(x1, 0); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.restore();
  for (let k = 0; k < n; k++) line(ctx, x0 + tw * k + tw * 0.75, -h - 3, x0 + tw * k + tw * 0.75, -h);
}

// ---- bridges, seen from the side: deck at y = -4 over a strip of water, spanning x = -17 … 17 ----
function deck(ctx, color = C.steel) { water(ctx, -18, 18); rect(ctx, -17, -5, 34, 1.8, color); }
const BRIDGES = {
  suspension(ctx) {
    deck(ctx);
    for (const tx of [-9, 9]) { rect(ctx, tx - 1, -19, 2, 16, C.red); line(ctx, tx - 1.6, -14, tx + 1.6, -14); }
    ctx.save(); ctx.strokeStyle = INK; ctx.lineWidth *= 1.1;
    ctx.beginPath(); ctx.moveTo(-17, -6); ctx.quadraticCurveTo(-13, -10, -9, -19); ctx.quadraticCurveTo(0, -4, 9, -19); ctx.quadraticCurveTo(13, -10, 17, -6); ctx.stroke();
    ctx.lineWidth *= 0.45;
    for (let x = -7; x <= 7; x += 2) { const t = (x + 9) / 18, y = (1 - t) ** 2 * -19 + 2 * (1 - t) * t * -4 + t * t * -19; line(ctx, x, y * 0.98 + 0.2, x, -5); }
    ctx.restore();
  },
  cable(ctx) {
    deck(ctx);
    ctx.save(); ctx.lineWidth *= 0.5;
    for (const tx of [-7, 7]) for (const d of [3, 6, 9]) { line(ctx, tx, -17, tx - d, -5); line(ctx, tx, -17, tx + d, -5); }
    ctx.restore();
    for (const tx of [-7, 7]) poly(ctx, [tx - 1.6, -3.2, tx - 0.5, -20, tx + 0.5, -20, tx + 1.6, -3.2], C.steel);
  },
  arch(ctx) {
    deck(ctx);
    ctx.save(); ctx.lineWidth *= 0.5;
    for (let x = -12; x <= 12; x += 3) { const y = -5 - 9 * (1 - (x / 14) ** 2); line(ctx, x, y, x, -5); }
    ctx.restore();
    ctx.beginPath(); ctx.moveTo(-15, -4); ctx.quadraticCurveTo(0, -24, 15, -4);
    ctx.lineWidth *= 2.2; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth /= 2.2;
    ctx.save(); ctx.lineWidth *= 1.2; ctx.strokeStyle = C.red; ctx.stroke(); ctx.restore();
  },
  truss(ctx) {
    deck(ctx);
    rect(ctx, -15, -12, 30, 1.4, C.steelD);
    ctx.save(); ctx.lineWidth *= 0.7;
    for (let x = -15; x < 15; x += 5) { line(ctx, x, -5, x + 2.5, -11); line(ctx, x + 2.5, -11, x + 5, -5); line(ctx, x, -5, x, -11); }
    ctx.restore();
    for (const px of [-10, 0, 10]) rect(ctx, px - 0.9, -3.2, 1.8, 3.6, C.stoneD);
  },
  girder(ctx, o) {
    deck(ctx);
    rect(ctx, -17, -8, 34, 3, C.steel); // upper deck
    for (const px of [-12, -4, 4, 12]) rect(ctx, px - 0.9, -3.2, 1.8, 3.6, C.stoneD);
    if (o.accent === "fountain") {
      ctx.save(); ctx.lineWidth *= 0.8;
      const hues = ["#ff6b6b", "#ffd166", "#6fdc8c", "#4cc9f0", "#b388ff"];
      for (let k = 0; k < 9; k++) {
        const x = -15 + k * 3.6; ctx.strokeStyle = hues[k % hues.length];
        ctx.beginPath(); ctx.moveTo(x, -6.5); ctx.quadraticCurveTo(x + 2.5, -7, x + 3, 0.5); ctx.stroke();
      }
      ctx.restore();
    }
  },
};

const S = {
  ...BRIDGES,
  // ---- towers ----
  needle(ctx) {
    ellipse(ctx, 0, 0, 9, 4, C.green); // the hill under it (남산, 용두산, 두류산)
    poly(ctx, [-1.4, -2, -0.8, -15, 0.8, -15, 1.4, -2], C.steel);
    ellipse(ctx, 0, -15.5, 3.6, 1.8, C.stone);
    rect(ctx, -2.2, -18.6, 4.4, 2.4, C.steelD);
    line(ctx, 0, -18.6, 0, -24);
    ctx.save(); ctx.fillStyle = C.red; ctx.beginPath(); ctx.arc(0, -24, 0.8, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  },
  spire(ctx) {
    poly(ctx, [-4.5, 0, 4.5, 0, 1.2, -21, 0, -24, -1.2, -21], C.glassD);
    ctx.save(); path(ctx, [-4.5, 0, 0, 0, 0, -24, -1.2, -21]); ctx.fillStyle = C.glass; ctx.fill(); ctx.restore();
    poly(ctx, [-4.5, 0, 4.5, 0, 1.2, -21, 0, -24, -1.2, -21], null);
    ctx.save(); ctx.lineWidth *= 0.4; for (let y = -4; y > -20; y -= 3.5) { const w = 4.5 - (-y / 21) * 3.3; line(ctx, -w, y, w, y); } ctx.restore();
  },
  goldtower(ctx) {
    box(ctx, -4.5, -20, 9, 20, C.gold, C.goldD);
    ctx.save(); ctx.lineWidth *= 0.4; for (let y = -3; y > -20; y -= 2.5) line(ctx, -4.5, y, 4.5, y); ctx.restore();
    rect(ctx, -3, -22, 6, 2, C.goldD);
  },
  expo(ctx) {
    poly(ctx, [-3, 0, 3, 0, 1, -16, -1, -16], C.steel);
    circle(ctx, 0, -19, 3.6, C.steelD);
    ctx.save(); ctx.lineWidth *= 0.6; ctx.beginPath(); ctx.ellipse(0, -19, 6, 1.6, -0.3, 0, Math.PI * 2); ctx.strokeStyle = C.red; ctx.stroke(); ctx.restore();
    line(ctx, 0, -22.6, 0, -24);
  },
  // ---- palaces and monuments ----
  palace(ctx) {
    rect(ctx, -12, -3, 24, 3, C.stone); rect(ctx, -10, -5, 20, 2, C.stone);
    rect(ctx, -8, -11, 16, 6, C.redD);
    ctx.save(); ctx.lineWidth *= 0.6; for (let x = -6; x <= 6; x += 3) rect(ctx, x - 0.5, -11, 1, 6, C.red); ctx.restore();
    giwa(ctx, -13, 13, -11, 5);
    giwa(ctx, -9, 9, -16.5, 4.5);
  },
  ddp(ctx) {
    ctx.beginPath(); ctx.moveTo(-14, 0); ctx.bezierCurveTo(-14, -10, -6, -12, 0, -9); ctx.bezierCurveTo(5, -6, 9, -13, 14, -6);
    ctx.bezierCurveTo(15, -3, 14, 0, 12, 0); ctx.closePath(); fs(ctx, "#c9ccd0");
    ctx.save(); ctx.lineWidth *= 0.35; for (let x = -10; x <= 10; x += 3) line(ctx, x, -0.5, x + 1.5, -7); ctx.restore();
  },
  monument(ctx) {
    rect(ctx, -9, -2, 18, 2, C.stone);
    ctx.beginPath(); ctx.moveTo(-2, -2); ctx.quadraticCurveTo(-5, -12, -1, -24); ctx.quadraticCurveTo(-0.5, -12, 0, -2); ctx.closePath(); fs(ctx, C.steel);
    ctx.beginPath(); ctx.moveTo(2, -2); ctx.quadraticCurveTo(5, -12, 1, -24); ctx.quadraticCurveTo(0.5, -12, 0, -2); ctx.closePath(); fs(ctx, C.steelD);
  },
  paifang(ctx) {
    for (const x of [-9, -3.5, 3.5, 9]) rect(ctx, x - 0.9, -13, 1.8, 13, C.red);
    rect(ctx, -10.5, -12, 21, 2, C.redD);
    giwa(ctx, -12, 12, -14, 4, "#2f6f5a");
    giwa(ctx, -5, 5, -18.5, 3.6, "#2f6f5a");
  },
  // ---- hanok ----
  house(ctx) {
    ctx.save(); ctx.lineWidth *= 0.8; rect(ctx, -14, -3, 28, 3, C.stone); ctx.restore(); // 담장
    giwa(ctx, -15, 15, -3, 1.5, C.giwaL);
    hanok(ctx, 0, -2, 16, 14);
    hanok(ctx, -9, 0, 7, 8);
  },
  village(ctx) {
    hanok(ctx, -6, -6, 11, 10);
    hanok(ctx, 7, -4, 10, 10);
    hanok(ctx, -9, 0, 9, 9);
    hanok(ctx, 4, 1, 11, 10);
  },
  // ---- schools ----
  seowon(ctx) {
    rect(ctx, -6, -3, 18, 3, C.stone);
    hanok(ctx, 3, -3, 15, 13);
    // 홍살문: the red arrow gate in front
    for (const x of [-13, -7]) rect(ctx, x - 0.7, -14, 1.4, 14, C.red);
    rect(ctx, -14, -14, 8, 1.4, C.red);
    ctx.save(); ctx.lineWidth *= 0.5; ctx.strokeStyle = C.redD; for (let x = -12.5; x <= -7.5; x += 1.25) line(ctx, x, -12.6, x, -16.5); ctx.restore();
  },
  campus(ctx) {
    box(ctx, -13, -9, 26, 9, C.brick, C.brickD);
    rect(ctx, -3, -17, 6, 8, C.brick);
    poly(ctx, [-4, -17, 0, -22, 4, -17], C.giwa);
    circle(ctx, 0, -14, 1.6, C.wall);
    ctx.save(); ctx.lineWidth *= 0.5; for (const x of [-10, -7, 5, 8]) rect(ctx, x, -7, 1.6, 2.4, C.wall); ctx.restore();
  },
  lab(ctx) {
    box(ctx, -13, -8, 18, 8, C.steel, C.steelD);
    ctx.beginPath(); ctx.arc(9, 0, 6, Math.PI, 0); ctx.closePath(); fs(ctx, C.glass);
    ctx.save(); ctx.lineWidth *= 0.7; ctx.strokeStyle = "#3f78c4";
    for (const a of [0, Math.PI / 3, -Math.PI / 3]) { ctx.beginPath(); ctx.ellipse(-4, -15, 6, 2.2, a, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
    circle(ctx, -4, -15, 1.2, "#3f78c4");
  },
  // ---- company towers (o.color: the glass) ----
  hq(ctx, o) {
    const c = o.color || C.glass;
    box(ctx, -5, -21, 10, 21, c, shade(c, -0.3));
    ctx.save(); ctx.lineWidth *= 0.35; for (let y = -3; y > -21; y -= 2.6) line(ctx, -5, y, 5, y); ctx.restore();
    box(ctx, -12, -8, 7, 8, C.steel, C.steelD);
  },
  twin(ctx, o) {
    const c = o.color || C.glass;
    for (const x of [-9, 2]) { box(ctx, x, -20, 7, 20, c, shade(c, -0.3)); ctx.save(); ctx.lineWidth *= 0.35; for (let y = -3; y > -20; y -= 2.6) line(ctx, x, y, x + 7, y); ctx.restore(); }
  },
  cube(ctx, o) {
    const c = o.color || C.glass;
    box(ctx, -10, -16, 20, 16, C.wall, C.stone);
    ctx.save(); ctx.lineWidth *= 0.35; for (let x = -8; x < 10; x += 2) line(ctx, x, -15, x, -1); ctx.restore();
    rect(ctx, -3, -11, 6, 5, c);
  },
  // ---- industry ----
  steel(ctx) {
    factory(ctx, -14, 2, 7);
    poly(ctx, [4, 0, 12, 0, 11, -15, 5, -15], C.brickD); // 고로
    rect(ctx, 4, -18, 8, 3, C.steelD);
    ctx.save(); ctx.fillStyle = C.flame; ctx.beginPath(); ctx.ellipse(8, -6, 2, 3, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    rect(ctx, -11, -20, 2, 13, C.stoneD); smoke(ctx, -10, -22);
  },
  ship(ctx) {
    water(ctx, -16, 16);
    poly(ctx, [-14, -6, 8, -6, 6, -1, -12, -1], C.redD); // hull
    rect(ctx, -14, -7.5, 22, 1.5, INK);
    rect(ctx, 2, -11, 5, 4, C.wall);
    // goliath crane
    for (const x of [-13, 11]) rect(ctx, x - 0.8, -22, 1.6, 22, C.yellow);
    rect(ctx, -14.5, -23.5, 27, 2.6, C.yellow);
    ctx.save(); ctx.lineWidth *= 0.5; line(ctx, -2, -21, -2, -12); ctx.restore();
    rect(ctx, -4, -12, 4, 2, C.steelD);
  },
  auto(ctx) {
    factory(ctx, -14, 14, 9, "#d9dfe6", "#a4adb8");
    // a car in front
    ctx.beginPath(); ctx.moveTo(-8, -1); ctx.lineTo(-8, -4); ctx.lineTo(-5, -4.5); ctx.lineTo(-3, -7); ctx.lineTo(3, -7); ctx.lineTo(5, -4.5); ctx.lineTo(8, -4); ctx.lineTo(8, -1); ctx.closePath(); fs(ctx, "#2d5aa6");
    circle(ctx, -4.5, -1, 1.6, INK); circle(ctx, 4.5, -1, 1.6, INK);
  },
  petro(ctx) {
    for (const [x, r] of [[-9, 5], [1, 4.2]]) { circle(ctx, x, -r - 1, r, C.steel); ctx.save(); ctx.beginPath(); ctx.arc(x, -r - 1, r, Math.PI * 0.5, Math.PI * 1.5); ctx.fillStyle = "#fff"; ctx.globalAlpha = 0.5; ctx.fill(); ctx.restore(); line(ctx, x - r * 0.7, 0, x - r * 0.7, -1.5); line(ctx, x + r * 0.7, 0, x + r * 0.7, -1.5); }
    rect(ctx, 9, -20, 1.8, 20, C.steelD);
    ctx.save(); ctx.lineWidth *= 0.5; for (let y = -3; y > -20; y -= 3) line(ctx, 8, y, 11.8, y - 3); ctx.restore();
    ctx.beginPath(); ctx.moveTo(9.9, -20); ctx.quadraticCurveTo(7.5, -23, 10.2, -25.5); ctx.quadraticCurveTo(12.5, -22.5, 9.9, -20); fs(ctx, C.flame);
  },
  chip(ctx) {
    box(ctx, -14, -9, 28, 9, "#f3f4f6", "#c7ccd3");
    // a chip on the wall
    rect(ctx, -4, -16, 8, 8, "#2d3d52");
    ctx.save(); ctx.lineWidth *= 0.6; for (let k = -2.5; k <= 2.5; k += 2.5) { line(ctx, -6, -12 + k, -4, -12 + k); line(ctx, 4, -12 + k, 6, -12 + k); line(ctx, k, -18, k, -16); } ctx.restore();
    rect(ctx, -2, -14, 4, 4, C.gold);
  },
  electronics(ctx) {
    factory(ctx, -14, 4, 7);
    rect(ctx, 5, -14, 9, 7, "#2d3d52"); rect(ctx, 6.2, -12.8, 6.6, 4.6, "#6fb8e8");
    rect(ctx, 8.6, -7, 1.8, 3, C.steelD); rect(ctx, 6, -4, 7, 1.2, C.steelD);
  },
  gear(ctx) {
    factory(ctx, -14, 2, 8);
    ctx.beginPath();
    const gx = 8, gy = -9, R = 6.5, r = 4.8;
    for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, rr = k % 2 ? r : R; ctx.lineTo(gx + Math.cos(a) * rr, gy + Math.sin(a) * rr); }
    ctx.closePath(); fs(ctx, C.steelD); circle(ctx, gx, gy, 1.8, C.steel);
  },
  factory(ctx) {
    factory(ctx, -14, 10, 8);
    rect(ctx, 6, -18, 2, 10, C.brickD); smoke(ctx, 7, -20);
  },
  bio(ctx) {
    box(ctx, -14, -10, 18, 10, "#f3f4f6", "#c7ccd3");
    ctx.beginPath(); ctx.moveTo(7, -18); ctx.lineTo(7, -12); ctx.lineTo(3, -2); ctx.quadraticCurveTo(2.5, 0, 5, 0); ctx.lineTo(13, 0); ctx.quadraticCurveTo(15.5, 0, 15, -2); ctx.lineTo(11, -12); ctx.lineTo(11, -18); ctx.closePath(); fs(ctx, "#e8f4f6");
    ctx.save(); ctx.beginPath(); ctx.moveTo(5, -6); ctx.lineTo(13, -6); ctx.lineTo(15, -2); ctx.quadraticCurveTo(15.5, 0, 13, 0); ctx.lineTo(5, 0); ctx.quadraticCurveTo(2.5, 0, 3, -2); ctx.closePath(); ctx.fillStyle = "#5bc29a"; ctx.fill(); ctx.restore();
    line(ctx, 6, -18, 12, -18);
  },
  // ---- signature products ----
  tea(ctx) {
    ctx.beginPath(); ctx.moveTo(-15, 0); ctx.quadraticCurveTo(-4, -22, 15, 0); ctx.closePath(); fs(ctx, C.greenD);
    ctx.save(); ctx.strokeStyle = C.leaf; ctx.lineWidth *= 1.6;
    for (let k = 1; k <= 4; k++) { const y = -k * 3.2; ctx.beginPath(); ctx.moveTo(-14 + k * 2.6, y + 1); ctx.quadraticCurveTo(-4, y - 2.5, 13 - k * 2.4, y + 1); ctx.stroke(); }
    ctx.restore();
  },
  pottery(ctx) {
    ctx.beginPath(); ctx.moveTo(-2.5, -20); ctx.lineTo(2.5, -20); ctx.quadraticCurveTo(2, -17, 3, -16); ctx.bezierCurveTo(10, -13, 8, -3, 3.5, 0); ctx.lineTo(-3.5, 0); ctx.bezierCurveTo(-8, -3, -10, -13, -3, -16); ctx.quadraticCurveTo(-2, -17, -2.5, -20); ctx.closePath(); fs(ctx, "#8fb8a6");
    ctx.save(); ctx.lineWidth *= 0.5; ctx.strokeStyle = "#e8f0ea"; ctx.beginPath(); ctx.arc(0, -9, 3, 0, Math.PI * 2); ctx.stroke(); line(ctx, -1.5, -10, 1.5, -8); ctx.restore();
  },
  mask(ctx) {
    ctx.beginPath(); ctx.ellipse(0, -11, 8, 10.5, 0, 0, Math.PI * 2); fs(ctx, "#d8b98a");
    ctx.save(); ctx.lineWidth *= 1.2;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(3.2 * s, -13, 2, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(0, -8, 4.5, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
    ctx.restore();
    for (const s of [-1, 1]) circle(ctx, 5 * s, -8.5, 1, "#c4604a");
  },
  harubang(ctx) {
    const g = "#7d7f80", gl = "#a3a5a6";
    rect(ctx, -6, -2, 12, 2, "#5d5f60");
    ctx.beginPath(); ctx.ellipse(0, -9, 5.5, 7.5, 0, 0, Math.PI * 2); fs(ctx, g);
    ctx.beginPath(); ctx.ellipse(0, -18, 4.5, 4, 0, 0, Math.PI * 2); fs(ctx, gl);
    ctx.beginPath(); ctx.ellipse(0, -21.5, 4, 2.4, 0, Math.PI, 0); ctx.lineTo(4, -21.5); fs(ctx, g);
    ctx.save(); ctx.fillStyle = INK; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(1.8 * s, -18.5, 0.8, 0, Math.PI * 2); ctx.fill(); } ctx.restore();
    ctx.save(); ctx.lineWidth *= 0.8; line(ctx, -4, -10, 0, -11.5, 4, -10); ctx.restore();
  },
  crab(ctx) {
    ctx.save(); ctx.strokeStyle = "#b5402c"; ctx.lineWidth *= 1.6;
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(4 * s, -8 + k * 1.4); ctx.lineTo((9 + k) * s, -11 + k * 2.2); ctx.lineTo((13 + k * 0.4) * s, -4 + k * 1.4); ctx.stroke(); }
    ctx.restore();
    ellipse(ctx, 0, -8, 6.5, 4.5, "#d4553a");
    for (const s of [-1, 1]) { line(ctx, 3 * s, -11.5, 6 * s, -16); ellipse(ctx, 7 * s, -17, 2.2, 1.6, "#d4553a"); }
  },
  ginseng(ctx) {
    ctx.beginPath(); ctx.moveTo(-2, -12); ctx.bezierCurveTo(-4, -6, -6, -2, -8, 0); ctx.moveTo(-1, -8); ctx.bezierCurveTo(1, -4, 4, -2, 7, 0);
    ctx.save(); ctx.strokeStyle = "#e2c9a0"; ctx.lineWidth *= 2.2; ctx.stroke(); ctx.restore();
    ctx.beginPath(); ctx.ellipse(0, -10, 2.6, 4, 0.2, 0, Math.PI * 2); fs(ctx, "#ecd6ae");
    line(ctx, 0, -14, 0, -19);
    for (const a of [-2.4, -1.57, -0.7]) { ctx.beginPath(); ctx.ellipse(Math.cos(a) * 3.4, -19 + Math.sin(a) * 3.4, 2.6, 1.1, a, 0, Math.PI * 2); fs(ctx, C.leaf); }
    circle(ctx, 0, -23.2, 1.2, C.red);
  },
  cattle(ctx) {
    const b = "#a8642e";
    for (const x of [-8, -4, 5, 9]) rect(ctx, x - 0.9, -5, 1.8, 5, "#7b461d");
    ctx.beginPath(); ctx.ellipse(0, -8, 10, 4.5, 0, 0, Math.PI * 2); fs(ctx, b);
    ctx.beginPath(); ctx.ellipse(11, -11, 3.2, 2.6, 0.3, 0, Math.PI * 2); fs(ctx, b);
    line(ctx, 10, -13.4, 9.5, -15.5); line(ctx, 12.5, -13.2, 13.5, -15.2);
    line(ctx, -10, -9, -12.5, -4);
  },
  bamboo(ctx) {
    for (const [x, h] of [[-8, 22], [-3, 24], [2, 20], [7, 23], [11, 18]]) {
      rect(ctx, x - 1, -h, 2, h, "#5f9a4a");
      ctx.save(); ctx.lineWidth *= 0.6; for (let y = -4; y > -h; y -= 4.5) line(ctx, x - 1, y, x + 1, y); ctx.restore();
      ctx.beginPath(); ctx.ellipse(x + 2.5, -h + 2, 2.8, 0.9, -0.4, 0, Math.PI * 2); fs(ctx, C.leaf);
    }
  },
  jar(ctx) {
    rect(ctx, -14, -2, 28, 2, C.stone);
    for (const [x, r, h] of [[-8, 5, 10], [1, 6, 13], [10, 4, 8]]) {
      ctx.beginPath(); ctx.moveTo(x - r * 0.55, -2 - h); ctx.bezierCurveTo(x - r * 1.35, -2 - h * 0.7, x - r * 1.1, -2, x - r * 0.6, -2); ctx.lineTo(x + r * 0.6, -2); ctx.bezierCurveTo(x + r * 1.1, -2, x + r * 1.35, -2 - h * 0.7, x + r * 0.55, -2 - h); ctx.closePath(); fs(ctx, "#6b3a22");
      ellipse(ctx, x, -2 - h, r * 0.6, r * 0.22, "#4c2817");
    }
  },
  coffee(ctx) {
    ellipse(ctx, 0, -1, 11, 2, C.wall);
    ctx.beginPath(); ctx.moveTo(-7, -13); ctx.lineTo(7, -13); ctx.quadraticCurveTo(7, -2, 0, -2); ctx.quadraticCurveTo(-7, -2, -7, -13); ctx.closePath(); fs(ctx, "#f3eee4");
    ctx.beginPath(); ctx.arc(8, -9, 2.6, -Math.PI / 2, Math.PI / 2); ctx.stroke();
    ellipse(ctx, 0, -13, 7, 1.4, "#5a3418");
    ctx.save(); ctx.strokeStyle = "rgba(240,240,236,.9)"; ctx.lineWidth *= 1.2;
    for (const x of [-2.5, 2]) { ctx.beginPath(); ctx.moveTo(x, -15); ctx.quadraticCurveTo(x - 2, -18, x, -20); ctx.quadraticCurveTo(x + 2, -22, x, -24); ctx.stroke(); }
    ctx.restore();
  },
  boat(ctx) {
    water(ctx, -16, 16);
    poly(ctx, [-13, -6, 13, -6, 9, -1, -10, -1], "#2f6fa8");
    rect(ctx, -13, -7.4, 26, 1.4, C.wall);
    rect(ctx, 0, -12, 7, 5, C.wall); rect(ctx, 1, -11, 2, 2, C.glass); rect(ctx, 4, -11, 2, 2, C.glass);
    line(ctx, -5, -6, -5, -20); line(ctx, -5, -20, -12, -7); line(ctx, -5, -18, 4, -12);
    ctx.save(); ctx.fillStyle = C.red; path(ctx, [-5, -20, -1, -18.5, -5, -17]); ctx.fill(); ctx.restore();
  },
  rice(ctx) {
    rect(ctx, -15, -3, 30, 3, "#c9a44a");
    ctx.save(); ctx.strokeStyle = "#7a8a2a"; ctx.lineWidth *= 0.9;
    for (let x = -13; x <= 13; x += 2.6) { ctx.beginPath(); ctx.moveTo(x, -3); ctx.quadraticCurveTo(x + 0.5, -10, x + 2.4, -13); ctx.stroke(); }
    ctx.restore();
    ctx.save(); ctx.fillStyle = C.yellow; ctx.strokeStyle = INK; ctx.lineWidth *= 0.5;
    for (let x = -13; x <= 13; x += 2.6) { ctx.beginPath(); ctx.ellipse(x + 2.6, -13.5, 0.9, 2.2, 0.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    ctx.restore();
  },
  pepper(ctx) {
    for (const [x, a] of [[-6, -0.35], [0, 0], [6, 0.35]]) {
      ctx.save(); ctx.translate(x, -2); ctx.rotate(a);
      ctx.beginPath(); ctx.moveTo(-2.4, -14); ctx.bezierCurveTo(-3.5, -6, -1.5, -2, 1.5, 0); ctx.bezierCurveTo(1, -4, 2.8, -9, 2.4, -14); ctx.closePath(); fs(ctx, "#cf2f22");
      rect(ctx, -2.2, -16, 4.4, 2, C.green); line(ctx, 0, -16, 0.8, -19);
      ctx.restore();
    }
  },
  garlic(ctx) {
    ctx.beginPath(); ctx.moveTo(0, -20); ctx.quadraticCurveTo(1, -16, 3, -14); ctx.bezierCurveTo(13, -10, 9, 0, 0, 0); ctx.bezierCurveTo(-9, 0, -13, -10, -3, -14); ctx.quadraticCurveTo(-1, -16, 0, -20); ctx.closePath(); fs(ctx, "#f2ece0");
    ctx.save(); ctx.lineWidth *= 0.6; ctx.strokeStyle = "#b9a98f";
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, -15); ctx.quadraticCurveTo(5 * s, -9, 2 * s, -0.5); ctx.stroke(); }
    ctx.restore();
    line(ctx, 0, -20, -0.5, -23);
  },
  persimmon(ctx) {
    rect(ctx, -14, -24, 28, 1.6, C.wood);
    for (const x of [-9, 0, 9]) { line(ctx, x, -22.4, x, -3);
      for (let k = 0; k < 3; k++) { const y = -18 + k * 6; ctx.beginPath(); ctx.ellipse(x, y, 2.6, 2.4, 0, 0, Math.PI * 2); fs(ctx, C.orange); } }
  },
  tangerine(ctx) {
    circle(ctx, 0, -9, 8.5, "#f39a1e");
    ctx.save(); ctx.beginPath(); ctx.arc(-2.5, -11.5, 3, 0, Math.PI * 2); ctx.fillStyle = "rgba(255,230,170,.6)"; ctx.fill(); ctx.restore();
    line(ctx, 0, -17.5, 0.5, -19.5);
    ctx.beginPath(); ctx.ellipse(3.5, -19.5, 3.6, 1.6, -0.4, 0, Math.PI * 2); fs(ctx, C.leaf);
  },
  fish(ctx) {
    water(ctx, -16, 16);
    ctx.beginPath(); ctx.moveTo(-12, -9); ctx.bezierCurveTo(-6, -16, 6, -15, 9, -9); ctx.bezierCurveTo(6, -3, -6, -2, -12, -9); ctx.closePath(); fs(ctx, "#7c9bb2");
    poly(ctx, [9, -9, 15, -14, 14, -9, 15, -4], "#5d7d95");
    circle(ctx, -7.5, -10, 1.1, INK);
    ctx.save(); ctx.lineWidth *= 0.6; ctx.beginPath(); ctx.arc(-4.5, -9, 2.6, -1, 1); ctx.stroke(); ctx.restore();
  },
  abalone(ctx) {
    water(ctx, -16, 16);
    ctx.beginPath(); ctx.ellipse(0, -7, 12, 6.5, -0.1, 0, Math.PI * 2); fs(ctx, "#8a6a52");
    ctx.save(); ctx.beginPath(); ctx.ellipse(0.5, -7.5, 9, 4.6, -0.1, 0, Math.PI * 2);
    const g = ctx.createLinearGradient(-9, -12, 9, -3); g.addColorStop(0, "#9fd8d0"); g.addColorStop(0.5, "#d6b6e8"); g.addColorStop(1, "#a8d4f0");
    ctx.fillStyle = g; ctx.fill(); ctx.restore();
    ctx.save(); ctx.fillStyle = INK; for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.arc(-8 + k * 3.8, -12.5 + k * 0.4, 0.7, 0, Math.PI * 2); ctx.fill(); } ctx.restore();
  },
  // ---- 세계유산 (UNESCO sites; overlays.js picks one per site) ----
  // 석가탑: a three-storey granite pagoda on a two-tier base
  stupa(ctx) {
    rect(ctx, -9, -3, 18, 3, C.stone); rect(ctx, -7, -6, 14, 3, C.stone);
    let y = -6;
    for (const [w, h] of [[10, 4], [8, 3], [6.4, 2.6]]) {
      box(ctx, -w / 2 + 1, y - h, w - 2, h, C.stone, C.stoneD);
      poly(ctx, [-w / 2 - 1.2, y - h, w / 2 + 1.2, y - h, w / 2 - 0.6, y - h - 1.6, -w / 2 + 0.6, y - h - 1.6], C.stoneD);
      y -= h + 1.6;
    }
    rect(ctx, -0.6, y - 4, 1.2, 4, C.stoneD); circle(ctx, 0, y - 4.6, 0.9, C.stoneD);
  },
  // 정림사지 오층석탑: taller, slimmer, five thin roofs
  pagoda5(ctx) {
    rect(ctx, -7, -2.5, 14, 2.5, C.stone);
    let y = -2.5, w = 9;
    for (let k = 0; k < 5; k++) {
      const h = k ? 2 : 3.4;
      box(ctx, -w / 2 + 1.6, y - h, w - 3.2, h, C.stone, C.stoneD);
      poly(ctx, [-w / 2 - 1.4, y - h, w / 2 + 1.4, y - h, w / 2 - 0.8, y - h - 1.2, -w / 2 + 0.8, y - h - 1.2], C.stoneD);
      y -= h + 1.2; w -= 1.1;
    }
    rect(ctx, -0.5, y - 2.6, 1, 2.6, C.stoneD);
  },
  // 장경판전: two long, low timber halls with 살창 (slatted windows) that keep the 대장경 woodblocks dry
  panjeon(ctx) {
    for (const [y, x0, w, h] of [[-5, -13, 24, 9], [0, -10, 24, 9]]) {
      rect(ctx, x0, y - h * 0.55, w, h * 0.55, C.wall);
      ctx.save(); ctx.lineWidth *= 0.45; ctx.strokeStyle = C.wood;
      for (let x = x0 + 1.5; x < x0 + w - 1; x += 1.2) line(ctx, x, y - h * 0.5, x, y - h * 0.3);
      ctx.restore();
      ctx.save(); ctx.lineWidth *= 0.7; for (let k = 0; k <= 4; k++) line(ctx, x0 + (w * k) / 4, y - h * 0.55, x0 + (w * k) / 4, y); ctx.restore();
      giwa(ctx, x0 - 1.5, x0 + w + 1.5, y - h * 0.55, h * 0.45);
    }
  },
  // 종묘 정전: one very long hall, a row of red columns under a single long roof, on a stone terrace
  jongmyo(ctx) {
    rect(ctx, -15, -3, 30, 3, C.stone);
    rect(ctx, -13, -9, 26, 6, C.redD);
    ctx.save(); ctx.lineWidth *= 0.5; for (let x = -12; x <= 12; x += 2) rect(ctx, x - 0.4, -9, 0.8, 6, C.red); ctx.restore();
    giwa(ctx, -15, 15, -9, 5.5);
  },
  // 수원 화성: a stretch of crenellated wall with a gate and its two-storey pavilion
  hwaseong(ctx) {
    poly(ctx, [-15, 0, -15, -7, 15, -7, 15, 0], C.stone);
    ctx.save(); ctx.lineWidth *= 0.5; for (let x = -14; x < 14; x += 3) rect(ctx, x, -9, 1.8, 2, C.stone); line(ctx, -15, -3.5, 15, -3.5); ctx.restore();
    ctx.beginPath(); ctx.moveTo(-3.5, 0); ctx.lineTo(-3.5, -4); ctx.arc(0, -4, 3.5, Math.PI, 0); ctx.lineTo(3.5, 0); ctx.closePath(); fs(ctx, "#3a2a1c");
    rect(ctx, -6, -12, 12, 3, C.redD);
    giwa(ctx, -8, 8, -12, 3.5);
    rect(ctx, -4, -17, 8, 2, C.redD);
    giwa(ctx, -6, 6, -17, 3.5);
  },
  // 남한산성: the wall running over a ridge, with a small gate pavilion
  sanseong(ctx) {
    ctx.beginPath(); ctx.moveTo(-15, 0); ctx.quadraticCurveTo(-6, -15, 3, -11); ctx.quadraticCurveTo(10, -8, 15, -3); ctx.lineTo(15, 0); ctx.closePath(); fs(ctx, C.green);
    ctx.save(); ctx.lineWidth *= 2.4; ctx.strokeStyle = C.stoneD;
    ctx.beginPath(); ctx.moveTo(-14, -1); ctx.quadraticCurveTo(-6, -15, 3, -11); ctx.quadraticCurveTo(10, -8, 15, -3.5); ctx.stroke();
    ctx.lineWidth /= 2.4; ctx.strokeStyle = C.stone; ctx.stroke(); ctx.restore();
    rect(ctx, -2, -15, 6, 2.6, C.redD); giwa(ctx, -4, 6, -15, 3.2);
  },
  // 첨성대: the bottle-shaped stone observatory
  cheomseong(ctx) {
    rect(ctx, -6, -2, 12, 2, C.stone);
    ctx.beginPath(); ctx.moveTo(-5, -2); ctx.quadraticCurveTo(-5.4, -12, -2.8, -19); ctx.lineTo(2.8, -19); ctx.quadraticCurveTo(5.4, -12, 5, -2); ctx.closePath(); fs(ctx, "#cfc3a6");
    ctx.save(); ctx.lineWidth *= 0.35; for (let y = -4; y > -19; y -= 1.8) { const w = 5 - Math.max(0, (-y - 8)) * 0.2; line(ctx, -w, y, w, y); } ctx.restore();
    rect(ctx, -1.3, -11, 2.6, 2.6, "#3a2a1c");
    rect(ctx, -3.6, -21, 7.2, 2, "#cfc3a6");
  },
  // 대릉원·가야 고분: round grassy burial mounds
  tumuli(ctx) {
    for (const [x, rx, ry] of [[-7, 7, 7.5], [6, 8.5, 10], [-1, 4.5, 4]]) {
      ctx.beginPath(); ctx.ellipse(x, 0, rx, ry, 0, Math.PI, 0); ctx.closePath(); fs(ctx, C.leaf);
    }
  },
  // 조선왕릉: the mound with its low wall, and the T-shaped 정자각 shrine in front
  wangneung(ctx) {
    ctx.beginPath(); ctx.ellipse(4, -6, 9, 7, 0, Math.PI, 0); ctx.closePath(); fs(ctx, C.leaf);
    ctx.save(); ctx.lineWidth *= 1.6; ctx.strokeStyle = C.stoneD; ctx.beginPath(); ctx.ellipse(4, -6, 9.6, 7.4, 0, Math.PI * 1.02, Math.PI * 1.98); ctx.stroke(); ctx.restore();
    rect(ctx, -4, -6, 16, 2, C.stone);
    rect(ctx, -12, -2, 10, 2, C.stone);
    rect(ctx, -11, -6.5, 8, 4.5, C.redD);
    giwa(ctx, -13, -1, -6.5, 4);
  },
  // 고인돌: a capstone on two upright stones
  dolmen(ctx) {
    poly(ctx, [-6, 0, -5.5, -7, -3, -7, -3, 0], C.stoneD);
    poly(ctx, [4, 0, 4, -7, 6.5, -7, 6, 0], C.stoneD);
    poly(ctx, [-12, -7, -9, -12, 8, -13, 12, -9, 10, -6.5, -10, -6], C.stone);
  },
  // 성산일출봉: a tuff cone with its crater rim, rising from the sea
  crater(ctx) {
    water(ctx, -18, 18);
    ctx.beginPath(); ctx.moveTo(-15, 0); ctx.quadraticCurveTo(-11, -14, -6, -16); ctx.lineTo(-3, -14.5); ctx.lineTo(3, -14.5); ctx.lineTo(6, -16); ctx.quadraticCurveTo(11, -14, 15, 0); ctx.closePath(); fs(ctx, C.green);
    ctx.save(); ctx.lineWidth *= 0.5; ctx.strokeStyle = C.greenD; for (const x of [-9, -4, 1, 6, 10]) line(ctx, x, -1, x * 0.75, -12); ctx.restore();
  },
  // 산사: a 대웅전 in front of a mountain
  sansa(ctx) {
    ctx.beginPath(); ctx.moveTo(-15, -3); ctx.lineTo(-5, -20); ctx.lineTo(1, -13); ctx.lineTo(6, -17); ctx.lineTo(15, -3); ctx.closePath(); fs(ctx, C.greenD);
    rect(ctx, -10, -3, 20, 3, C.stone);
    rect(ctx, -7, -9, 14, 6, C.redD);
    ctx.save(); ctx.lineWidth *= 0.5; ctx.strokeStyle = "#2f6f5a"; for (let x = -5; x <= 5; x += 2.5) line(ctx, x, -8, x, -4); ctx.restore();
    giwa(ctx, -10, 10, -9, 5.5);
  },
  // 순천만 갯벌: reeds standing over the tidal flat
  mudflat(ctx) {
    ctx.beginPath(); ctx.ellipse(0, 0, 16, 2.6, 0, 0, Math.PI * 2); fs(ctx, "#7a6a55");
    ctx.save(); ctx.strokeStyle = "#c9a85a"; ctx.lineWidth *= 1.1;
    for (let x = -12; x <= 12; x += 2.2) { const h = 9 + ((x * 7) % 5); ctx.beginPath(); ctx.moveTo(x, -1); ctx.quadraticCurveTo(x + 1, -h * 0.6, x + 2, -h); ctx.stroke(); }
    ctx.fillStyle = "#e3cf98"; for (let x = -12; x <= 12; x += 2.2) { const h = 9 + ((x * 7) % 5); ctx.beginPath(); ctx.ellipse(x + 2, -h - 1.2, 0.9, 2, 0.3, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  },
  // 반구대 암각화: a cliff face carved with whales
  petroglyph(ctx) {
    poly(ctx, [-14, 0, -13, -14, -6, -20, 8, -19, 14, -12, 14, 0], "#9a8a72");
    ctx.save(); ctx.lineWidth *= 0.8; ctx.strokeStyle = "#f2ead8";
    for (const [x, y, s] of [[-5, -13, 1], [4, -9, 0.8], [-4, -5, 0.7]]) {
      ctx.beginPath(); ctx.ellipse(x, y, 4 * s, 1.6 * s, -0.2, 0, Math.PI * 2); ctx.stroke();
      line(ctx, x + 4 * s, y - 0.8 * s, x + 6 * s, y - 2 * s); line(ctx, x + 4 * s, y - 0.8 * s, x + 6 * s, y + 0.6 * s);
    }
    ctx.restore();
  },
  // ---- places each city features on its own tourism pages (scripts/local_attractions.json) ----
  temple(ctx) { // 사찰: a dancheong hall on a stone terrace, with a stone pagoda beside it
    rect(ctx, -14, -3, 22, 3, C.stone);
    rect(ctx, -11, -10, 16, 7, C.redD);
    ctx.save(); ctx.lineWidth *= 0.5; ctx.strokeStyle = "#2f6f5a"; line(ctx, -11, -9, 5, -9); ctx.restore();
    giwa(ctx, -13.5, 7.5, -10, 6);
    for (const [y, w] of [[-3, 5], [-6.5, 4.2], [-9.5, 3.4], [-12.2, 2.6]]) { rect(ctx, 11 - w / 2, y - 0.9, w, 0.9, C.stone); rect(ctx, 11 - w * 0.32, y - 3.2, w * 0.64, 2.3, C.stone); }
    line(ctx, 11, -15.5, 11, -18);
  },
  fortress(ctx) { // 성곽: a crenellated stone wall with a gate tower
    rect(ctx, -15, -7, 30, 7, C.stone);
    ctx.save(); ctx.lineWidth *= 0.4; for (let y = -2.4; y > -7; y -= 2.3) line(ctx, -15, y, 15, y); ctx.restore();
    for (let x = -15; x < 15; x += 3) rect(ctx, x, -9, 1.8, 2, C.stone);
    ctx.beginPath(); ctx.moveTo(-3, 0); ctx.lineTo(-3, -4); ctx.arc(0, -4, 3, Math.PI, 0); ctx.lineTo(3, 0); ctx.closePath(); fs(ctx, INK);
    rect(ctx, -5, -13, 10, 4, C.redD);
    giwa(ctx, -7, 7, -13, 5);
  },
  pagoda(ctx) { // 유적: a weathered stone pagoda on its base
    rect(ctx, -8, -2, 16, 2, C.stoneD);
    for (const [y, w] of [[-2, 12], [-8, 10], [-13, 8.4], [-17.4, 7]]) { rect(ctx, -w * 0.3, y - (w * 0.45), w * 0.6, w * 0.45, C.stone); poly(ctx, [-w / 2, y - w * 0.45, w / 2, y - w * 0.45, w * 0.42, y - w * 0.55 - 0.8, -w * 0.42, y - w * 0.55 - 0.8], C.stoneD); }
    line(ctx, 0, -22, 0, -24.5);
  },
  mountain(ctx) { // 산: two peaks, the taller one capped with rock
    poly(ctx, [-15, 0, -6, -13, 0, -6, 6, -21, 15, 0], C.greenD);
    ctx.save(); path(ctx, [-15, 0, -6, -13, 0, -6, 6, -21, 15, 0]); ctx.clip();
    ctx.fillStyle = C.green; ctx.fillRect(-15, -24, 15, 24); ctx.restore();
    poly(ctx, [-15, 0, -6, -13, 0, -6, 6, -21, 15, 0], null);
    poly(ctx, [6, -21, 2.4, -14.5, 4.5, -15.5, 6, -14, 7.8, -15.6, 9.6, -14.4], C.stone);
  },
  valley(ctx) { // 계곡: a stream between wooded banks
    poly(ctx, [-15, 0, -13, -14, -7, -18, -3, -6, -4, 0], C.greenD);
    poly(ctx, [4, 0, 3, -7, 8, -19, 13, -15, 15, 0], C.green);
    poly(ctx, [-4, 0, -3, -6, 3, -7, 4, 0], C.water);
    ctx.save(); ctx.strokeStyle = C.waterL; line(ctx, -1.5, -1, -0.5, -5); line(ctx, 1.5, -1, 1.8, -4); ctx.restore();
    ellipse(ctx, -5, -1, 2.2, 1.2, C.stone); ellipse(ctx, 5.5, -1.2, 2, 1.1, C.stone);
  },
  falls(ctx) { // 폭포: water falling from a cliff into a pool
    poly(ctx, [-14, 0, -12, -20, 12, -20, 14, 0], C.stoneD);
    ctx.save(); path(ctx, [-14, 0, -12, -20, 12, -20, 14, 0]); ctx.clip(); ctx.fillStyle = C.stone; ctx.fillRect(-14, -20, 10, 20); ctx.restore();
    poly(ctx, [-14, 0, -12, -20, 12, -20, 14, 0], null);
    rect(ctx, -4, -20, 8, 17, C.waterL);
    ctx.save(); ctx.strokeStyle = "#f2f8fb"; for (const x of [-2, 0.5, 2.5]) line(ctx, x, -19, x, -4); ctx.restore();
    ellipse(ctx, 0, -1.5, 10, 2.4, C.water);
    for (const s of [-1, 1]) circle(ctx, 4 * s, -3.5, 1.3, "#f2f8fb");
  },
  beach(ctx) { // 해변: sand, a wave and a parasol
    ctx.beginPath(); ctx.moveTo(-15, 0); ctx.quadraticCurveTo(-2, -6, 15, -3); ctx.lineTo(15, 0); ctx.closePath(); fs(ctx, "#e9d29a");
    water(ctx, -16, 16);
    line(ctx, -3, -3.5, 1, -17);
    ctx.beginPath(); ctx.moveTo(-8, -14); ctx.quadraticCurveTo(1, -24, 10, -16); ctx.closePath(); fs(ctx, C.red);
    ctx.save(); ctx.beginPath(); ctx.moveTo(-8, -14); ctx.quadraticCurveTo(-3, -20, 1, -19.5); ctx.lineTo(1, -15); ctx.closePath(); ctx.fillStyle = C.wall; ctx.fill(); ctx.restore();
  },
  island(ctx) { // 섬: a green island with a pine, in the sea
    water(ctx, -16, 16);
    ctx.beginPath(); ctx.moveTo(-13, -1); ctx.quadraticCurveTo(-10, -11, -2, -12); ctx.quadraticCurveTo(8, -13, 13, -1); ctx.closePath(); fs(ctx, C.green);
    poly(ctx, [-13, -1, -8, -2.5, 6, -2.5, 13, -1], C.stone);
    line(ctx, 3, -12, 3, -17);
    for (const [y, w] of [[-15, 6], [-18, 4.6], [-21, 3]]) poly(ctx, [3 - w, y + 1.2, 3, y - 2.6, 3 + w, y + 1.2], C.greenD);
  },
  lake(ctx) { // 호수·강변: still water ringed by reeds and a pavilion
    ellipse(ctx, 0, -4, 14, 4.2, C.water);
    ctx.save(); ctx.strokeStyle = C.waterL; line(ctx, -7, -4.5, -2, -4.5); line(ctx, 2, -3, 7, -3); ctx.restore();
    rect(ctx, 7, -12, 0.9, 6, C.wood); rect(ctx, 11.5, -12, 0.9, 6, C.wood);
    giwa(ctx, 5.5, 14, -12, 4);
    ctx.save(); ctx.strokeStyle = C.greenD; for (const x of [-13, -11.5, -10]) line(ctx, x, -3, x - 0.6, -10); ctx.restore();
  },
  wetland(ctx) { // 습지·갈대밭: reeds with feathery heads over shallow water
    water(ctx, -16, 16);
    ctx.save(); ctx.strokeStyle = "#a9884a"; ctx.lineWidth *= 1.1;
    for (let x = -12; x <= 12; x += 3) { ctx.beginPath(); ctx.moveTo(x, -1); ctx.quadraticCurveTo(x + 1, -9, x + 2.5, -15 - (x % 2 ? 2 : 0)); ctx.stroke(); }
    ctx.restore();
    for (let x = -12; x <= 12; x += 3) { ctx.beginPath(); ctx.ellipse(x + 2.8, -16.5 - (x % 2 ? 2 : 0), 1.2, 2.6, 0.4, 0, Math.PI * 2); fs(ctx, "#e2cf9c"); }
  },
  cave(ctx) { // 동굴: a dark mouth in a rocky hill
    ctx.beginPath(); ctx.moveTo(-15, 0); ctx.quadraticCurveTo(-12, -18, 0, -19); ctx.quadraticCurveTo(12, -18, 15, 0); ctx.closePath(); fs(ctx, C.stoneD);
    ctx.save(); ctx.beginPath(); ctx.moveTo(-15, 0); ctx.quadraticCurveTo(-12, -18, 0, -19); ctx.lineTo(0, 0); ctx.closePath(); ctx.fillStyle = C.stone; ctx.fill(); ctx.restore();
    ctx.beginPath(); ctx.moveTo(-6, 0); ctx.quadraticCurveTo(-6, -11, 0, -11); ctx.quadraticCurveTo(6, -11, 6, 0); ctx.closePath(); fs(ctx, INK);
    ctx.save(); ctx.fillStyle = C.stone; for (const x of [-3, 0.5, 3]) { ctx.beginPath(); ctx.moveTo(x - 0.8, -10.6); ctx.lineTo(x + 0.8, -10.6); ctx.lineTo(x, -7.5); ctx.fill(); } ctx.restore();
  },
  park(ctx) { // 공원·수목원·숲: round trees on a lawn with a path
    ellipse(ctx, 0, -1, 15, 2.6, C.leaf);
    for (const [x, r, h] of [[-8, 5, 12], [1, 6.5, 16], [9, 4.6, 11]]) { rect(ctx, x - 0.8, -h + r * 0.5, 1.6, h - r * 0.5, C.wood); circle(ctx, x, -h, r, x === 1 ? C.green : C.greenD); }
    ctx.save(); ctx.beginPath(); ctx.arc(-1.5, -17.5, 2.2, 0, Math.PI * 2); ctx.fillStyle = "rgba(255,255,255,.25)"; ctx.fill(); ctx.restore();
  },
  street(ctx) { // 특화거리·골목: low shops either side of a lane hung with lanterns
    box(ctx, -15, -11, 10, 11, C.wall, C.stone);
    box(ctx, 5, -13, 10, 13, "#e9c9a0", "#c79f72");
    for (const [x, y] of [[-13, -6], [-9, -6], [7, -8], [11, -8]]) rect(ctx, x, y, 2.4, 3, C.glass);
    poly(ctx, [-5, 0, 5, 0, 2, -6, -2, -6], "#cbbf9f");
    ctx.save(); ctx.lineWidth *= 0.5; line(ctx, -5, -10, 0, -8, 5, -12); ctx.restore();
    for (const [x, y, c] of [[-3, -9, C.red], [0.5, -8.4, C.yellow], [3.5, -10.6, C.red]]) ellipse(ctx, x, y + 1.5, 1.2, 1.6, c);
  },
  market(ctx) { // 전통시장: striped awnings over stalls of goods
    for (const [x, c] of [[-14, C.red], [-4.5, "#2f6fa8"], [5, C.green]]) {
      rect(ctx, x, -8, 9, 8, C.wall);
      poly(ctx, [x - 1, -8, x + 10, -8, x + 9, -13, x, -13], c);
      ctx.save(); ctx.strokeStyle = "rgba(255,255,255,.7)"; for (let k = 2; k < 9; k += 3) line(ctx, x + k, -12.6, x + k - 0.4, -8.4); ctx.restore();
      for (let k = 0; k < 3; k++) circle(ctx, x + 2 + k * 2.6, -4.5, 1.1, [C.orange, C.yellow, C.red][(k + Math.round(x)) % 3 < 0 ? 0 : (k + Math.round(x)) % 3]);
    }
  },
  museum(ctx) { // 박물관·기념관: a columned hall under a pediment
    rect(ctx, -14, -2.4, 28, 2.4, C.stone);
    for (const x of [-11, -6, -1, 4, 9]) rect(ctx, x, -12, 2, 9.6, C.wall);
    rect(ctx, -13, -14, 26, 2, C.stone);
    poly(ctx, [-14, -14, 0, -21, 14, -14], C.stone);
    circle(ctx, 0, -16.5, 1.4, C.gold);
  },
  themepark(ctx) { // 테마파크·체험마을: a ferris wheel and a tent
    ctx.save(); ctx.lineWidth *= 0.6; line(ctx, -9, 0, -4, -11, 1, 0); ctx.restore();
    ctx.beginPath(); ctx.arc(-4, -11, 9, 0, Math.PI * 2); ctx.stroke();
    ctx.save(); ctx.lineWidth *= 0.5; for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; line(ctx, -4, -11, -4 + Math.cos(a) * 9, -11 + Math.sin(a) * 9); } ctx.restore();
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; circle(ctx, -4 + Math.cos(a) * 9, -11 + Math.sin(a) * 9, 1.3, [C.red, C.yellow, "#2f6fa8", C.green][k % 4]); }
    poly(ctx, [5, 0, 15, 0, 10, -11], C.red);
    ctx.save(); path(ctx, [5, 0, 15, 0, 10, -11]); ctx.clip(); ctx.fillStyle = C.wall; for (let x = 6; x < 15; x += 3) ctx.fillRect(x, -11, 1.4, 11); ctx.restore();
    poly(ctx, [5, 0, 15, 0, 10, -11], null);
    line(ctx, 10, -11, 10, -14); poly(ctx, [10, -14, 13, -13.2, 10, -12.4], C.yellow);
  },
  lookout(ctx) { // 전망대·스카이워크: a deck reaching out from a cliff on a post
    poly(ctx, [-15, 0, -15, -12, -9, -14, -5, 0], C.stoneD);
    ctx.save(); path(ctx, [-15, 0, -15, -12, -9, -14, -5, 0]); ctx.clip(); ctx.fillStyle = C.green; ctx.fillRect(-15, -14, 9, 3); ctx.restore();
    rect(ctx, -9, -15, 22, 1.8, C.steel);
    ctx.save(); ctx.lineWidth *= 0.5; line(ctx, -9, -18, 13, -18); for (let x = -8; x <= 13; x += 3) line(ctx, x, -18, x, -15); ctx.restore();
    rect(ctx, 6, -13.2, 1.6, 13.2, C.steelD); line(ctx, -5, -6, 6.5, -13);
    ctx.save(); ctx.globalAlpha = 0.6; rect(ctx, 0, -14.6, 9, 1, "#9fd2ea"); ctx.restore();
  },
  skybridge(ctx) { // 출렁다리·케이블카: a footbridge sagging between two towers over a gorge
    poly(ctx, [-15, 0, -15, -10, -10, -10, -7, 0], C.stoneD); poly(ctx, [15, 0, 15, -10, 10, -10, 7, 0], C.stoneD);
    for (const x of [-12, 12]) { rect(ctx, x - 0.9, -21, 1.8, 11, C.red); }
    ctx.beginPath(); ctx.moveTo(-12, -20); ctx.quadraticCurveTo(0, -9, 12, -20); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-10, -10); ctx.quadraticCurveTo(0, -4, 10, -10); ctx.save(); ctx.strokeStyle = C.wood; ctx.lineWidth *= 2.2; ctx.stroke(); ctx.restore(); ctx.stroke();
    ctx.save(); ctx.lineWidth *= 0.5; for (let x = -8; x <= 8; x += 2.6) { const t = (x + 12) / 24, yt = (1 - t) ** 2 * -20 + 2 * (1 - t) * t * -9 + t * t * -20, u = (x + 10) / 20, yb = (1 - u) ** 2 * -10 + 2 * (1 - u) * u * -4 + u * u * -10; line(ctx, x, yt, x, yb); } ctx.restore();
  },
  lighthouse(ctx) { // 등대·포구: a striped tower on a breakwater
    water(ctx, -16, 16);
    rect(ctx, -12, -3, 24, 3, C.stone);
    poly(ctx, [-3.6, -3, 3.6, -3, 2.4, -18, -2.4, -18], C.wall);
    ctx.save(); path(ctx, [-3.6, -3, 3.6, -3, 2.4, -18, -2.4, -18]); ctx.clip(); ctx.fillStyle = C.red; ctx.fillRect(-4, -8, 8, 2.6); ctx.fillRect(-4, -14, 8, 2.6); ctx.restore();
    poly(ctx, [-3.6, -3, 3.6, -3, 2.4, -18, -2.4, -18], null);
    rect(ctx, -3, -21, 6, 3, C.yellow);
    poly(ctx, [-3.6, -21, 3.6, -21, 0, -24], C.redD);
    ctx.save(); ctx.globalAlpha = 0.45; ctx.fillStyle = "#fff4b0"; path(ctx, [3, -20, 14, -23, 14, -17]); ctx.fill(); ctx.restore();
  },
  // ---- 관문: 항만·공항·역 (부산, scripts/busan.py) ----
  port(ctx) { // 컨테이너 항만: a quay crane reaching out over a box ship, boxes stacked on the apron
    water(ctx, -16, 16);
    rect(ctx, -16, -3, 17, 3, C.stone); // the quay
    poly(ctx, [2, -5, 16, -5, 14.5, -1, 3, -1], "#2f4f6f"); // the ship moored alongside
    for (const [x, c] of [[3.6, C.red], [6.4, C.yellow], [9.2, "#3a7bd5"], [3.6, "#3a7bd5"], [6.4, C.green]]) rect(ctx, x, x < 9 && c !== C.red && c !== C.yellow ? -10.2 : -7.6, 2.6, 2.6, c);
    rect(ctx, 12.2, -10, 2.6, 5, C.wall);
    const box = [C.red, "#3a7bd5", C.green, C.orange, C.yellow, "#3a7bd5"];
    for (let k = 0; k < 3; k++) for (let j = 0; j < 2; j++) rect(ctx, -15.4 + k * 3.3, -6 - j * 3, 3.1, 3, box[(k * 2 + j) % box.length]);
    for (const x of [-3.5, 0.5]) rect(ctx, x - 0.7, -20, 1.4, 17, C.red); // the crane's legs on the rails
    rect(ctx, -4.2, -12.5, 5.4, 1.2, C.wall);
    rect(ctx, -7, -21.6, 22, 1.8, C.red); // the boom, out over the ship
    line(ctx, -1.5, -24.5, -7, -21.6); line(ctx, -1.5, -24.5, 15, -21.6); rect(ctx, -2.1, -24.8, 1.2, 3.4, C.wall);
    rect(ctx, 7, -21, 2.6, 2, C.steelD); ctx.save(); ctx.lineWidth *= 0.6; line(ctx, 8.3, -19, 8.3, -11.5); ctx.restore();
    rect(ctx, 6.9, -11.5, 2.8, 1, C.steelD);
  },
  ferry(ctx) { // 여객선 터미널: a white passenger ship at a pier, the terminal hall behind
    water(ctx, -16, 16);
    rect(ctx, -16, -3, 14, 3, C.stone);
    box(ctx, -15, -12, 11, 9, C.glass, C.glassD);
    poly(ctx, [-16, -12, -3, -12, -5, -14.5, -14, -14.5], C.steel);
    poly(ctx, [-1, -6, 16, -6, 14, -1, 0, -1], C.wall); // hull
    rect(ctx, -1, -6.8, 17, 1.2, "#2f6fd6");
    rect(ctx, 2, -10, 10, 3.2, C.wall); rect(ctx, 4, -12.8, 6, 2.8, C.wall);
    ctx.save(); ctx.fillStyle = C.glassD; for (let x = 3; x < 12; x += 2) ctx.fillRect(x, -9.2, 1.2, 1.2); ctx.restore();
    rect(ctx, 6, -15.5, 2, 2.7, C.red);
  },
  airport(ctx, o) { // 공항: a runway, the terminal, the control tower and a plane climbing away (o.accent "build": still being built)
    const build = o?.accent === "build";
    rect(ctx, -16, -3, 32, 3, build ? "#a58a62" : "#5d6168");
    ctx.save(); ctx.strokeStyle = "#f4f1ea"; ctx.setLineDash([2, 2]); line(ctx, -14, -1.5, 14, -1.5); ctx.restore();
    if (build) { // a tower crane over the half-built terminal
      ctx.save(); ctx.setLineDash([1.5, 1.2]); rect(ctx, -14, -9, 13, 6, null); ctx.restore();
      rect(ctx, -12, -6, 5, 3, C.stone);
      rect(ctx, -3.6, -22, 1.4, 19, C.yellow); rect(ctx, -11, -23, 15, 1.4, C.yellow); line(ctx, 2.5, -21.6, 2.5, -15);
      rect(ctx, -11, -23, 2.4, 2.4, C.stoneD);
    } else {
      rect(ctx, -14, -9, 12, 6, C.glass);
      poly(ctx, [-15, -9, -1, -9, -3, -11, -13, -11], C.steel);
    }
    rect(ctx, 9, -16, 2.4, 13, C.wall);
    poly(ctx, [7.2, -16, 13.2, -16, 12.2, -19.5, 8.2, -19.5], C.glass);
    rect(ctx, 7.6, -20.8, 5.2, 1.3, C.steelD);
    ctx.save(); ctx.translate(build ? 6 : 1, build ? -9 : -16); ctx.rotate(-0.28); // the plane
    ellipse(ctx, 0, 0, 6.2, 1.25, C.wall);
    poly(ctx, [-1.5, 0.3, 2, 0.3, -2.5, 4], C.steel); poly(ctx, [-5.2, -0.4, -3.8, -0.4, -6.2, -3.6], "#2f6fd6");
    ctx.restore();
  },
  station(ctx) { // 고속철도역: an arched glass hall, a KTX at the platform
    rect(ctx, -16, -2, 32, 2, C.stoneD);
    rect(ctx, -12, -12, 18, 10, C.glass);
    ctx.save(); ctx.lineWidth *= 0.6; for (let x = -9; x < 6; x += 3) line(ctx, x, -12, x, -2); ctx.restore();
    ctx.beginPath(); ctx.moveTo(-13.5, -12); ctx.quadraticCurveTo(-3, -21, 7.5, -12); ctx.closePath(); fs(ctx, C.steel);
    poly(ctx, [-16, -2.6, 7, -2.6, 13, -3.8, 15.6, -5.6, 8, -7.6, -16, -7.6], "#eef1f4"); // the train, nose to the right
    ctx.save(); ctx.fillStyle = "#2a5fb0"; ctx.fillRect(-16, -5.2, 24, 1); ctx.fillStyle = C.glassD;
    for (let x = -14; x < 6; x += 3) ctx.fillRect(x, -7, 1.8, 1.3);
    ctx.restore();
  },
  ministry(ctx) { // 정부 청사: an office tower with the flag and an anchor on its face
    box(ctx, -9, -20, 12, 20, C.glass, C.glassD);
    ctx.save(); ctx.lineWidth *= 0.5; for (let y = -17; y < -1; y += 3) line(ctx, -9, y, 3, y); ctx.restore();
    box(ctx, 3, -11, 8, 11, C.wall, C.stone);
    circle(ctx, -3, -14, 2.6, C.wall);
    ctx.save(); ctx.strokeStyle = "#1d4f8a"; ctx.lineWidth *= 0.9; line(ctx, -3, -15.6, -3, -12.2); line(ctx, -4.4, -14.8, -1.6, -14.8);
    ctx.beginPath(); ctx.arc(-3, -13.6, 1.6, 0.2, Math.PI - 0.2); ctx.stroke(); ctx.restore();
    line(ctx, 12.5, -11, 12.5, -24);
    poly(ctx, [12.5, -24, 17, -22.6, 12.5, -21.2], C.wall);
    ctx.save(); ctx.fillStyle = C.red; ctx.beginPath(); ctx.arc(14.4, -22.6, 0.8, Math.PI, 0); ctx.fill(); ctx.fillStyle = "#1d4f8a"; ctx.beginPath(); ctx.arc(14.4, -22.6, 0.8, 0, Math.PI); ctx.fill(); ctx.restore();
  },
  cinema(ctx) { // 영화의전당: a hall under one huge cantilevered roof lit underneath, a red carpet to the door
    box(ctx, -12, -10, 13, 10, C.glass, C.glassD);
    rect(ctx, 6, -11, 1.8, 11, C.stoneD); // the single column
    poly(ctx, [-15, -11, 16, -13.5, 16, -11.2, -15, -9.6], C.steel);
    ctx.save(); const g = ctx.createLinearGradient(-15, 0, 16, 0); g.addColorStop(0, "#ff5fa2"); g.addColorStop(0.5, "#ffd34d"); g.addColorStop(1, "#4fc3f7");
    ctx.fillStyle = g; path(ctx, [-14, -9.6, 15, -11.2, 15, -10.4, -14, -9]); ctx.fill(); ctx.restore();
    poly(ctx, [-6, 0, 0, 0, -1.6, -2, -4.6, -2], C.red);
    circle(ctx, 11, -4.5, 3.6, C.steelD); circle(ctx, 11, -4.5, 1, C.wall);
    for (let k = 0; k < 5; k++) { const a = (k * Math.PI * 2) / 5; circle(ctx, 11 + Math.cos(a) * 2.3, -4.5 + Math.sin(a) * 2.3, 0.6, C.wall); }
  },
};
export const SPRITES = Object.keys(S);
export const isBridge = (key) => key in BRIDGES;

function shade(hex, k) {
  const n = parseInt(String(hex).slice(1), 16);
  if (Number.isNaN(n)) return hex;
  const f = (v) => Math.round(Math.max(0, Math.min(255, k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

// draw sprite `key` standing at (x, y), h px tall; returns false for an unknown key (a plain marker is drawn)
export function drawSprite(ctx, key, x, y, h, opts = {}) {
  const k = h / 24;
  ctx.save();
  ctx.translate(x, y); ctx.scale(k, k);
  // the shadow it casts on its tile
  ctx.fillStyle = "rgba(10,14,18,.35)"; ctx.beginPath(); ctx.ellipse(1.5, 0.6, isBridge(key) ? 17 : 12, 3, 0, 0, Math.PI * 2); ctx.fill();
  // an outline about a pixel wide, but never so heavy that it fills a small sprite's details
  ctx.strokeStyle = INK; ctx.lineWidth = Math.min(1.2, 1.1 / k); ctx.lineJoin = "round"; ctx.lineCap = "round";
  const fn = S[key];
  if (fn) fn(ctx, opts);
  else { ctx.beginPath(); ctx.arc(0, -10, 6, 0, Math.PI * 2); ctx.fillStyle = C.gold; ctx.fill(); ctx.stroke(); }
  ctx.restore();
  return !!fn;
}

// the same sprite on its own canvas, h px tall (and as wide as it needs), standing on the bottom edge's centre
export function spriteCanvas(key, h, opts = {}, dpr = 1) {
  const w = Math.ceil(h * (isBridge(key) ? 1.6 : 1.3)), pad = Math.ceil(h * 0.12);
  const c = document.createElement("canvas");
  c.width = Math.ceil(w * dpr); c.height = Math.ceil((h + pad) * dpr);
  const ctx = c.getContext("2d"); ctx.scale(dpr, dpr);
  drawSprite(ctx, key, w / 2, h, h, opts);
  return c;
}
