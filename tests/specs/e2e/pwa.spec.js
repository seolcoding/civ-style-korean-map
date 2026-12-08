// Hashed caching + PWA, on the built site (tools/build_web.mjs; the suite serves dist/).
//  - every script and stylesheet is asked for with ?v=<build>, each module exactly once (one address = one instance)
//  - _headers lets those be cached for a year and keeps the page and sw.js fresh
//  - the manifest and its icons are valid; the service worker installs and the map opens offline on the next visit
const fs = require("fs"), path = require("path");
const { test, expect, openApp } = require("../fixtures");
const WEB = path.join(__dirname, "../../../web");
const pngSize = (f) => { const b = fs.readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

test("모든 스크립트·스타일 주소에 같은 빌드 해시가 붙고, 모듈은 한 번씩만 받는다", async ({ page, errors }) => {
  const asked = [];
  page.on("request", (r) => { const u = new URL(r.url()); if (/^\/(js|css)\//.test(u.pathname)) asked.push(u.pathname + u.search); });
  await openApp(page);
  const build = await page.evaluate(() => document.documentElement.dataset.build);
  if (process.env.CIV_SRC) test.skip(true, "unbuilt web/ (CIV_SRC=1) has no build hash");
  expect(build).toMatch(/^[0-9a-f]{10}$/);
  // open a few lazily loaded modules too
  await page.locator("#btn-sources").click(); await page.keyboard.press("Escape");
  await page.locator("#btn-quiz").click(); await page.keyboard.press("Escape");
  await page.waitForLoadState("networkidle");
  const bad = asked.filter((a) => !a.endsWith(`?v=${build}`));
  expect(bad, "주소에 해시가 없거나 다르다").toEqual([]);
  const paths = asked.map((a) => a.split("?")[0]), dup = paths.filter((p, k) => paths.indexOf(p) !== k);
  expect(dup, "같은 모듈을 두 번 받았다 (두 벌이 된다)").toEqual([]);
  expect(paths).toEqual(expect.arrayContaining(["/js/boot.js", "/js/app.js", "/css/style.css"]));
});

test("_headers: js·css 1년 immutable, 페이지·sw.js 는 no-cache", () => {
  const h = fs.readFileSync(path.join(WEB, "_headers"), "utf8");
  const rule = (p) => { const m = h.match(new RegExp(`^${p.replace(/[*/.]/g, "\\$&")}\\n((?:[ \\t]+.+\\n?)+)`, "m")); return m ? m[1] : ""; };
  expect(rule("/js/*")).toMatch(/max-age=31536000, immutable/);
  expect(rule("/css/*")).toMatch(/max-age=31536000, immutable/);
  for (const p of ["/sw.js", "/", "/index.html"]) expect(rule(p), p).toMatch(/no-cache/);
});

test("매니페스트와 아이콘", () => {
  const m = JSON.parse(fs.readFileSync(path.join(WEB, "manifest.webmanifest"), "utf8"));
  expect(m).toMatchObject({ short_name: "칸칸대한민국", display: "standalone", start_url: expect.stringMatching(/^\//), lang: "ko" });
  const sizes = m.icons.map((i) => { const [w, h] = pngSize(path.join(WEB, i.src)); expect(`${w}x${h}`).toBe(i.sizes); return i.sizes; });
  expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  expect(m.icons.some((i) => i.purpose === "maskable")).toBe(true);
  expect(fs.readFileSync(path.join(WEB, "index.html"), "utf8")).toContain('rel="manifest" href="manifest.webmanifest"');
});

test.describe("서비스 워커", () => {
  test.use({ serviceWorkers: "allow" });
  test("설치되고, 다음 방문은 오프라인에서도 지도가 뜬다", async ({ page, context, errors }) => {
    test.skip(!!process.env.CIV_SRC, "the service worker is registered on a built site only");
    await openApp(page);
    await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.active), { timeout: 20_000 }).toBe(true);
    await page.reload(); await page.waitForFunction(() => window.__app && !document.getElementById("loading")); await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    const caches = await page.evaluate(async () => (await caches.keys()).sort());
    expect(caches).toEqual(expect.arrayContaining([expect.stringMatching(/^kan-shell-[0-9a-f]{10}$/), expect.stringMatching(/^kan-data-[0-9a-f]{10}$/)]));
    await context.setOffline(true);
    await page.reload();
    await page.waitForFunction(() => window.__app && !document.getElementById("loading"), null, { timeout: 20_000 });
    expect(await page.evaluate(() => window.__app.cities.length)).toBeGreaterThan(200);
    await context.setOffline(false);
    // offline, what was never fetched online (the web fonts, layers asked for only when the page is idle) cannot load:
    // that is what offline means, and the map does without them
    for (let k = errors.length - 1; k >= 0; k--) if (/ERR_INTERNET_DISCONNECTED|ERR_FAILED|Failed to load resource|Failed to fetch/.test(errors[k])) errors.splice(k, 1);
  });
});

test("서비스 워커의 데이터 캐시 이름은 data/ 해시: 데이터만 바뀐 배포도 옛 데이터를 버린다", async ({ request }) => {
  test.skip(!!process.env.CIV_SRC, "unbuilt web/ has no stamped sw.js");
  const sw = await (await request.get("/sw.js")).text();
  expect(sw).not.toContain("__DATA__");
  const { createHash } = require("crypto");
  const walk = (d) => fs.readdirSync(d).flatMap((f) => { const p = path.join(d, f); return fs.statSync(p).isDirectory() ? walk(p) : [p]; });
  const h = createHash("sha256");
  for (const p of walk(path.join(WEB, "data")).sort()) { h.update(path.relative(WEB, p)); h.update(fs.readFileSync(p)); }
  expect(sw).toContain(`kan-data-${h.digest("hex").slice(0, 10)}`);
});
