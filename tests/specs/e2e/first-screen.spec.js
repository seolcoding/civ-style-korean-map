// The first screen, pinned down: fixed viewport, fixed clock, seeded Math.random, web fonts stubbed (fixtures.js).
// What a first-time visitor sees must not regress: 부산 in the middle (world.js homeCamera); at 전체 보기 the big cities are named (서울 was once left out because 종묘 took
// its banner's place), the World Heritage icons still show, nothing overlaps, and on a phone the floating cards leave
// most of the map free. A coarse colour fingerprint of the map (24×16 cells) is compared with the committed one, so a
// change that repaints the first screen (palette, camera, layers) is caught; regenerate it on purpose with
//   UPDATE_FINGERPRINT=1 npx playwright test first-screen
const fs = require("fs"), path = require("path");
const { test, expect } = require("../fixtures");

const FIXED_TIME = new Date("2026-12-01T12:00:00+09:00");
const SEED = `(() => { let a = 20261201; Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`;
const FP_FILE = path.join(__dirname, "first-screen.fingerprint.json");

// whole: after the first screen (부산, world.js homeCamera), the whole country as "0" (전체 보기) shows it
async function openFirst(page, whole = false) {
  await page.clock.setFixedTime(FIXED_TIME);
  await page.addInitScript(SEED);
  await page.goto("/index.html");
  await page.waitForFunction(() => window.__app && !document.getElementById("loading"));
  await page.waitForLoadState("networkidle");
  if (whole) await page.evaluate(() => { window.__app.fit(); window.__app.draw(); });
  // settled: the deferred layers (sea depth, surrounding land, emblems) have all landed when two looks 400 ms apart agree
  let last = null;
  for (let k = 0; k < 40; k++) {
    await page.waitForTimeout(400);
    const now = JSON.stringify(await fingerprint(page));
    if (now === last) return;
    last = now;
  }
  throw new Error("the first screen never settled");
}

const layout = (page) => page.evaluate(() => {
  const boxes = window.__app.placer.boxes;
  const named = (k) => boxes.filter((b) => b.kind === k).map((b) => b.name);
  const marks = boxes.filter((b) => ["banner", "selected", "wonder"].includes(b.kind));
  const overlaps = [];
  for (let i = 0; i < marks.length; i++) for (let j = i + 1; j < marks.length; j++) {
    const a = marks[i].box, b = marks[j].box;
    if (a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1) overlaps.push(`${marks[i].name} × ${marks[j].name}`);
  }
  return { banners: named("banner"), wonders: named("wonder"), overlaps };
});

// mean colour of each cell of a cols×rows grid over the map canvas (as drawn, in CSS pixels)
function fingerprint(page, cols = 24, rows = 16) { return page.evaluate(([cols, rows]) => {
  const cv = document.getElementById("map"), w = cols * 4, h = rows * 4;
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(cv, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, out = [];
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
    let R = 0, G = 0, B = 0;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const i = ((r * 4 + y) * w + k * 4 + x) * 4; R += d[i]; G += d[i + 1]; B += d[i + 2]; }
    out.push([R / 16, G / 16, B / 16].map(Math.round));
  }
  return out;
}, [cols, rows]); }

const VIEWS = [
  { id: "desktop-1440", use: { viewport: { width: 1440, height: 900 } }, must: ["서울", "부산", "인천", "대구", "대전", "광주", "울산", "수원시", "창원시", "고양시"], minWonders: 8, near: ["창원시", "양산시"] },
  { id: "desktop-1280", use: { viewport: { width: 1280, height: 800 } }, must: ["서울", "부산", "인천", "대구", "대전", "광주", "울산", "수원시", "창원시"], minWonders: 6, near: ["창원시", "양산시"] },
  { id: "phone-390", use: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true }, must: ["서울", "부산", "인천", "대구", "대전", "광주"], minWonders: 4, phone: true, near: ["창원시", "양산시"] },
];

for (const v of VIEWS) test.describe(v.id, () => {
  test.use(v.use);

  test("첫 화면은 부산이 가운데: 부산 자치구와 이웃 도시 이름표가 있고, 겹치지 않는다", async ({ page, errors }) => {
    await openFirst(page);
    const r = await layout(page);
    expect(r.banners.filter((n) => n.startsWith("부산")).length, `부산 이름표 (있는 것: ${r.banners.join(", ")})`).toBeGreaterThanOrEqual(1);
    expect(v.near.filter((n) => !r.banners.includes(n)), `빠진 이름표 (있는 것: ${r.banners.join(", ")})`).toEqual([]);
    expect(r.overlaps).toEqual([]);
    // the 부산 자치구 sit near the middle of the free map
    const c = await page.evaluate(() => {
      const A = window.__app, p = A.provinces.find((q) => q.id === "26"), cv = document.getElementById("map");
      const xs = A.cities.filter((x) => x.province === "26").map((x) => (A.G.cx[x.centre] - A.cam.x) * A.cam.s), ys = A.cities.filter((x) => x.province === "26").map((x) => (A.G.cy[x.centre] - A.cam.y) * A.cam.s);
      return { x: xs.reduce((a, b) => a + b) / xs.length / cv.clientWidth, y: ys.reduce((a, b) => a + b) / ys.length / cv.clientHeight, p: !!p };
    });
    expect(c.p).toBe(true);
    expect(c.x).toBeGreaterThan(0.3); expect(c.x).toBeLessThan(0.75);
    expect(c.y).toBeGreaterThan(0.25); expect(c.y).toBeLessThan(0.65);
  });

  test("전체 보기: 큰 도시 이름표가 다 있고, 세계유산도 보이고, 겹치지 않는다", async ({ page, errors }) => {
    await openFirst(page, true);
    const r = await layout(page);
    expect(v.must.filter((n) => !r.banners.includes(n)), `빠진 이름표 (있는 것: ${r.banners.join(", ")})`).toEqual([]);
    expect(r.wonders.length, `세계유산 아이콘: ${r.wonders.join(", ")}`).toBeGreaterThanOrEqual(v.minWonders);
    expect(r.overlaps).toEqual([]);
  });

  test("첫 화면 지도 색 지문이 기준과 같다 (칸 평균 색 차이)", async ({ page, errors }) => {
    await openFirst(page);
    const fp = await fingerprint(page);
    let all = {}; try { all = JSON.parse(fs.readFileSync(FP_FILE, "utf8")); } catch { /* first run */ }
    if (process.env.UPDATE_FINGERPRINT || !all[v.id]) {
      all[v.id] = fp; fs.writeFileSync(FP_FILE, JSON.stringify(all, null, 0).replace(/\],"/g, '],\n"') + "\n");
      if (!process.env.UPDATE_FINGERPRINT) throw new Error(`no fingerprint for ${v.id} yet: wrote one, commit it`);
      return;
    }
    const base = all[v.id];
    expect(fp.length).toBe(base.length);
    let sum = 0, far = 0;
    fp.forEach((c, i) => { const d = (Math.abs(c[0] - base[i][0]) + Math.abs(c[1] - base[i][1]) + Math.abs(c[2] - base[i][2])) / 3; sum += d; if (d > 40) far++; });
    // banners, wonders, ferries and fonts may move a little; the map underneath may not
    expect(sum / fp.length, "평균 색 차이").toBeLessThan(6);
    expect(far, "크게 달라진 칸 수").toBeLessThanOrEqual(Math.ceil(fp.length * 0.03));
  });

  if (v.phone) test("폰 첫 화면: 떠 있는 카드가 지도의 30% 넘게 가리지 않는다", async ({ page, errors }) => {
    await openFirst(page);
    const r = await page.evaluate(() => {
      const cv = document.getElementById("map").getBoundingClientRect();
      const rs = ["#lens-dock", "#legend", "#scene-strip", "#minimap", "#timebar", "#hint", "#city-panel", "#compare-tray"].map((s) => document.querySelector(s))
        .filter((e) => e && !e.hidden && getComputedStyle(e).display !== "none").map((e) => e.getBoundingClientRect());
      let cov = 0, tot = 0;
      for (let y = cv.top; y < cv.bottom; y += 4) for (let x = cv.left; x < cv.right; x += 4) { tot++; if (rs.some((q) => x >= q.left && x < q.right && y >= q.top && y < q.bottom)) cov++; }
      return { cov: cov / tot, cards: document.querySelectorAll("#scene-strip .ss-card").length, cardsShown: [...document.querySelectorAll("#scene-strip .ss-card")].some((c) => c.offsetParent) };
    });
    expect(r.cov).toBeLessThan(0.3);
    expect(r.cardsShown, "장면 카드는 접혀 있다").toBe(false);
    await page.locator("#scene-strip [data-ss=more]").click();
    await expect(page.locator("#scene-strip .ss-card").first()).toBeVisible();
    await expect(page.locator("#scene-strip [data-ss=more]")).toHaveAttribute("aria-expanded", "true");
  });
});
