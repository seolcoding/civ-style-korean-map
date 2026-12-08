// Surrounding land and sea names, islands always labelled, camera kept inside the drawn world, banned place names.
const { test, expect, openApp } = require("../fixtures");
const fs = require("fs"), path = require("path");
const BANNED = /일본해|Sea of Japan|Japan Sea|다케시마|竹島|Takeshima|Liancourt|리앙쿠르/i;
const labels = (page) => page.evaluate(() => { const P = window.__app.placer; return ((typeof P.boxes === "function" ? P.boxes() : P.boxes) || []).map((b) => ({ name: b.name || b.label || "", box: b.box })); });
const frame = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

for (const [label, vp] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 375, height: 812 }]]) {
  test(`${label}: 독도·울릉도·백령도가 화면에 들어와 있으면 어느 배율에서나 이름이 붙는다`, async ({ page, request, errors }) => {
    await page.setViewportSize(vp);
    const S = await (await request.get("/data/surround.json")).json();
    const isl = ["독도", "울릉도", "백령도"].map((n) => S.labels.find((l) => l.text === n)).filter(Boolean);
    expect(isl.length).toBe(3);
    await openApp(page, "terrain");
    await page.waitForFunction(() => { const P = window.__app.placer; return ((typeof P.boxes === "function" ? P.boxes() : P.boxes) || []).some((b) => /울릉|독도|백령|동해/.test(b.name || "")); }, null, { timeout: 15_000 }).catch(() => {});
    const box = await page.locator("#map").boundingBox();
    const problems = [];
    const checkNow = async (v) => {
      await frame(page);
      const cam = await page.evaluate(() => ({ ...window.__app.cam }));
      const L = await labels(page);
      let onScreen = 0;
      for (const d of isl) {
        const x = (d.x - cam.x) * cam.s, y = (d.y - cam.y) * cam.s;
        if (x < 10 || y < 10 || x > box.width - 10 || y > box.height - 10) continue;
        onScreen++;
        const stem = { 독도: /독도/, 울릉도: /울릉/, 백령도: /백령/ }[d.text];
        if (!L.some((b) => stem.test(b.name))) problems.push(`${v} (scale ${cam.s.toFixed(2)}): ${d.text} on screen at ${Math.round(x)},${Math.round(y)} but not labelled`);
      }
      return onScreen;
    };
    await page.evaluate(() => window.__app.fit());
    await checkNow("fit");
    // zoom all the way out, then step in towards each island with the wheel
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let k = 0; k < 12; k++) await page.mouse.wheel(0, 2000);
    await checkNow("min");
    for (const d of isl) {
      await page.evaluate(() => window.__app.fit());
      for (let k = 0; k < 6; k++) {
        await frame(page);
        const cam = await page.evaluate(() => ({ ...window.__app.cam }));
        const x = (d.x - cam.x) * cam.s, y = (d.y - cam.y) * cam.s;
        await page.mouse.move(box.x + Math.min(box.width - 20, Math.max(20, x)), box.y + Math.min(box.height - 20, Math.max(20, y)));
        await page.mouse.wheel(0, -700);
        await checkNow(`towards ${d.text} step ${k}`);
      }
    }
    expect(problems.slice(0, 12)).toEqual([]);
  });
}

test("카메라는 그려진 범위 밖으로 못 나간다 (최대 축소·끝까지 끌기)", async ({ page, errors }) => {
  await openApp(page, "terrain");
  const box = await page.locator("#map").boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  for (let k = 0; k < 15; k++) await page.mouse.wheel(0, 2000);
  await frame(page);
  const sMin = await page.evaluate(() => window.__app.cam.s);
  for (let k = 0; k < 5; k++) await page.mouse.wheel(0, 2000);
  await frame(page);
  expect(await page.evaluate(() => window.__app.cam.s), "zoom-out stops").toBeCloseTo(sMin, 3);
  const before = await page.locator("#map").screenshot();
  // drag far in every direction: the map must not turn into empty ocean
  for (const [dx, dy] of [[3000, 0], [-6000, 0], [3000, 3000], [0, -6000]]) {
    await page.mouse.move(cx, cy); await page.mouse.down();
    await page.mouse.move(cx + dx, cy + dy, { steps: 10 }); await page.mouse.up();
    await frame(page);
    const colours = await page.evaluate(() => {
      const c = document.getElementById("map"), g = c.getContext("2d"), seen = new Set();
      for (let y = 0.1; y < 1; y += 0.1) for (let x = 0.1; x < 1; x += 0.1) seen.add(g.getImageData(c.width * x | 0, c.height * y | 0, 1, 1).data.slice(0, 3).join(","));
      return seen.size;
    });
    expect(colours, `after dragging ${dx},${dy} the view still shows land`).toBeGreaterThan(3);
  }
  expect(before.length).toBeGreaterThan(0);
});

test("금칙 표기(일본해·다케시마 등)가 배포 파일 어디에도 없다", async () => {
  const root = path.resolve(__dirname, "../../../web"), hits = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) { if (f.name !== "node_modules") walk(p); continue; }
    if (!/\.(html|js|json|xml|css|txt|md|svg)$/.test(f.name)) continue;
    const t = fs.readFileSync(p, "utf8"), m = t.match(BANNED);
    if (m) hits.push(`${path.relative(root, p)}: "${m[0]}"`);
  } };
  walk(root);
  expect(hits).toEqual([]);
});

test("금칙 표기가 화면·참모·연감·장면 어디에도 안 보인다", async ({ page, errors }) => {
  await openApp(page);
  const seen = [];
  const check = async (where) => { const t = await page.evaluate(() => document.body.innerText + " " + [...document.querySelectorAll("[aria-label],[title]")].map((e) => e.getAttribute("aria-label") + " " + e.getAttribute("title")).join(" ")); const m = t.match(BANNED); if (m) seen.push(`${where}: ${m[0]}`); };
  await check("first view");
  for (const b of ["#btn-advisors", "#btn-sources", "#btn-about", "#btn-explorer"]) { await page.locator(b).click().catch(() => {}); await check(b); await page.keyboard.press("Escape"); }
  const L = await labels(page);
  for (const x of L) if (BANNED.test(x.name)) seen.push(`map label ${x.name}`);
  expect(seen).toEqual([]);
});

for (const vp of [{ width: 360, height: 740 }, { width: 375, height: 812 }, { width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`첫 화면 ${vp.width}px: 독도·울릉도·백령도 이름이 화면 안에 온전히 보인다`, async ({ page, errors }) => {
    await page.setViewportSize(vp);
    await openApp(page, "terrain");
    await page.waitForFunction(() => { const P = window.__app.placer; return ((typeof P.boxes === "function" ? P.boxes() : P.boxes) || []).some((b) => /울릉|독도|백령/.test(b.name || "")); }, null, { timeout: 15_000 }).catch(() => {});
    await frame(page);
    const L = await labels(page);
    const problems = [];
    for (const [n, re] of [["독도", /독도/], ["울릉도", /울릉/], ["백령도", /백령/]]) {
      const b = L.find((x) => re.test(x.name));
      if (!b) { problems.push(`${n}: no label (dot off screen?)`); continue; }
      const [x0, y0, x1, y1] = b.box;
      if (x0 < 0 || y0 < 0 || x1 > vp.width || y1 > vp.height) problems.push(`${n}: label box ${b.box.map(Math.round)} not fully on screen`);
    }
    await page.screenshot({ path: `test-results/islands-${vp.width}.png` });
    expect(problems).toEqual([]);
  });
}

test("중국·북한 땅은 그려진 범위의 서쪽·북쪽 끝까지 이어진다 (최대 축소에서 바다로 끊기지 않음)", async ({ request }) => {
  // surround.py cuts the land to the projected rectangle (bounds), not to the lon/lat window: in the map's projection
  // the window's west and north edges are slanted curves, and land cut there left sea west of 산둥 and along the top
  const S = await (await request.get("/data/surround.json")).json();
  const [x0, y0] = S.bounds;
  const area = (r) => Math.abs(r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
  const gaps = [];
  for (const { country, ring } of S.polys) {
    if (!["중국", "북한"].includes(country) || area(ring) < 3000) continue; // big land only (km²): small islands may sit off an edge
    const mx = Math.min(...ring.map((p) => p[0])), my = Math.min(...ring.map((p) => p[1]));
    if (mx - x0 < 60 && mx - x0 > 0.5) gaps.push(`${country}: stops ${Math.round(mx - x0)} km short of the west edge`);
    if (my - y0 < 60 && my - y0 > 0.5) gaps.push(`${country}: stops ${Math.round(my - y0)} km short of the north edge`);
  }
  expect(gaps).toEqual([]);
});
