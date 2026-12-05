// Release gate: performance. Budgets assume a phone on a mid 4G link, the way most SNS visitors arrive.
const { test, expect, openApp, wholeCountry } = require("../fixtures");
const zlib = require("zlib");
const fs = require("fs");

const BUDGET = {
  firstLoadGzipKB: 3000,   // everything the first view fetches from our origin, gzipped
  slow4gTerrainMs: 3000,   // same link: first terrain drawn on the canvas (staged loading goal)
  slow4gReadyMs: 8000,     // Fast-3G-ish link + 4x CPU: map interactive
  lensSwitchMs: 250,       // click → next frame drawn
  heapMB: 300,
};
const report = {};
test.afterAll(() => { fs.mkdirSync("test-results", { recursive: true }); fs.writeFileSync("test-results/perf.json", JSON.stringify(report, null, 2)); });

test("첫 로드 전송량(gzip 기준)이 예산 안", async ({ page, errors }) => {
  const sizes = [];
  page.on("response", async (r) => {
    const u = new URL(r.url());
    if (u.origin !== new URL(page.url() || "http://x").origin && !/127\.0\.0\.1|localhost/.test(u.host) || r.status() !== 200) return;
    const enc = r.headers()["content-encoding"]; if (enc) report.encodings = { ...(report.encodings || {}), [enc]: ((report.encodings || {})[enc] || 0) + 1 };
    try { const b = await r.body(); sizes.push({ path: u.pathname, raw: b.length, gz: zlib.gzipSync(b).length }); } catch { /* redirected or aborted */ }
  });
  await openApp(page);
  await page.waitForLoadState("networkidle");
  const gz = sizes.reduce((s, x) => s + x.gz, 0) / 1024, raw = sizes.reduce((s, x) => s + x.raw, 0) / 1024;
  report.firstLoad = { files: sizes.length, rawKB: Math.round(raw), gzipKB: Math.round(gz), top: sizes.sort((a, b) => b.gz - a.gz).slice(0, 6).map((x) => `${x.path} ${Math.round(x.gz / 1024)}KB gz / ${Math.round(x.raw / 1024)}KB`) };
  console.log("first load", JSON.stringify(report.firstLoad));
  expect(gz, `gzip ${Math.round(gz)}KB; biggest: ${report.firstLoad.top.join(", ")}`).toBeLessThan(BUDGET.firstLoadGzipKB);
});

test.describe("느린 휴대폰", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  test("느린 4G + CPU 4배 느림에서 지도가 예산 안에 뜬다", async ({ page, errors }) => {
    test.setTimeout(120_000);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    // our dev server does not gzip, so throughput is scaled by ~4 to stand in for a compressed production response
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (4 * 1.6e6) / 8, uploadThroughput: 750e3 / 8 });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const t0 = Date.now();
    await page.goto("/index.html");
    const firstText = await page.locator("#loading, #topbar").first().isVisible();
    // terrain drawn: the canvas shows more than a few colours in its middle
    await page.waitForFunction(() => {
      const c = document.getElementById("map"); if (!c || !c.width) return false;
      const g = c.getContext("2d"), seen = new Set();
      for (let y = 0.3; y < 0.8; y += 0.1) for (let x = 0.3; x < 0.8; x += 0.1) seen.add(g.getImageData(c.width * x | 0, c.height * y | 0, 1, 1).data.slice(0, 3).join(","));
      return seen.size > 4;
    }, null, { timeout: 60_000, polling: 100 });
    const terrainMs = Date.now() - t0;
    await page.waitForFunction(() => window.__app && !document.getElementById("loading"), null, { timeout: 60_000 });
    const ms = Date.now() - t0;
    report.slow4gTerrainMs = terrainMs; report.slow4gReadyMs = ms;
    console.log("slow 4G terrain", terrainMs, "ms, ready", ms, "ms");
    expect(firstText, "something is on screen while loading").toBe(true);
    expect.soft(terrainMs, "first terrain paint").toBeLessThan(BUDGET.slow4gTerrainMs);
    expect(ms).toBeLessThan(BUDGET.slow4gReadyMs);
  });
});

test("렌즈 전환이 빠르다 (클릭 → 다음 그림)", async ({ page, errors }) => {
  await openApp(page);
  await wholeCountry(page);
  const ids = await page.locator("#lens-dock .lens-btn[data-id]").evaluateAll((bs) => bs.map((b) => b.dataset.id));
  const times = [];
  for (const id of ids) {
    const ms = await page.evaluate((id) => new Promise((res) => {
      const b = document.querySelector(`#lens-dock .lens-btn[data-id="${id}"]`), t = performance.now();
      b.click(); requestAnimationFrame(() => requestAnimationFrame(() => res(performance.now() - t)));
    }), id);
    times.push([id, Math.round(ms)]);
  }
  times.sort((a, b) => b[1] - a[1]);
  const p90 = times[Math.floor(times.length * 0.1)][1];
  report.lensSwitch = { lenses: times.length, p90ms: p90, slowest: times.slice(0, 5) };
  console.log("lens switch", JSON.stringify(report.lensSwitch));
  expect(p90, `slowest: ${times.slice(0, 5).map((t) => t.join(" ")).join(", ")}`).toBeLessThan(BUDGET.lensSwitchMs);
});

test("메모리: 렌즈를 다 돌고 장면을 다 봐도 힙이 예산 안", async ({ page, errors }) => {
  test.setTimeout(120_000);
  await openApp(page);
  const cdp = await page.context().newCDPSession(page);
  await page.evaluate(async () => {
    const a = window.__app;
    for (const b of document.querySelectorAll("#lens-dock .lens-btn[data-id]")) { b.click(); await new Promise((r) => requestAnimationFrame(r)); }
    for (const s of a.scenes || []) { a.openScene(s.id); await new Promise((r) => setTimeout(r, 50)); }
    for (const c of a.cities.slice(0, 60)) { a.flyTo(c); await new Promise((r) => requestAnimationFrame(r)); }
  });
  await cdp.send("HeapProfiler.collectGarbage");
  const { usedSize } = await cdp.send("Runtime.getHeapUsage");
  report.heapMB = Math.round(usedSize / 1e6);
  console.log("heap", report.heapMB, "MB");
  expect(usedSize / 1e6).toBeLessThan(BUDGET.heapMB);
});

test.describe("느린 휴대폰: 지도가 뜬 직후 누른 버튼", () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  test("지도가 보이자마자 ‘도시 일람’을 한 번 누르면 열린다 (늦게 오는 자료를 기다리더라도)", async ({ page, errors }) => {
    test.setTimeout(90_000);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (4 * 1.6e6) / 8, uploadThroughput: 750e3 / 8 });
    await page.goto("/index.html");
    await page.waitForFunction(() => window.__app && !document.getElementById("loading"), null, { timeout: 60_000 });
    await page.locator("#btn-explorer").click();
    await expect(page.locator("#explorer-dialog"), "one click on 도시 일람 right after the map appears").toBeVisible({ timeout: 15_000 });
  });
});
