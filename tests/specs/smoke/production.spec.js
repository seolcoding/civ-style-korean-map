// @smoke — run against a deployed site right after each deploy (ci.yml "배포 후 스모크 테스트"):
//   CIV_URL=https://kankan-korea.pages.dev CIV_BUILD=<hash> npx playwright test --grep @smoke
// Excluded from the normal run (playwright.config.js grepInvert). Reads only; no network mocks.
const { test, expect, wholeCountry } = require("../fixtures");
const BASE = process.env.CIV_URL, BUILD = process.env.CIV_BUILD;

test.describe("@smoke 운영 사이트", () => {
  test.skip(!BASE, "CIV_URL 이 없으면 건너뜀");

  test("@smoke 첫 화면: 새 빌드, 콘솔 오류 없음, 부산 이름표 (전체 보기: 서울·부산)", async ({ page, errors }) => {
    await page.goto("/?smoke=1");
    await page.waitForFunction(() => window.__app && !document.getElementById("loading"), null, { timeout: 30_000 });
    if (BUILD) expect(await page.evaluate(() => document.documentElement.dataset.build)).toBe(BUILD);
    await page.waitForLoadState("networkidle"); await page.waitForTimeout(800);
    const banners = () => page.evaluate(() => window.__app.placer.boxes.filter((b) => b.kind === "banner").map((b) => b.name));
    // the first screen is 부산 (world.js homeCamera); 전체 보기 names the big cities
    expect((await banners()).filter((n) => n.startsWith("부산")).length).toBeGreaterThan(0);
    await wholeCountry(page);
    await expect.poll(banners, { timeout: 5000 }).toEqual(expect.arrayContaining(["서울", "부산"]));
    expect(await page.evaluate(() => window.__app.cities.length)).toBeGreaterThan(200);
  });

  test("@smoke 캐시 헤더: 해시 붙은 스크립트는 1년, 페이지는 no-cache", async ({ request }) => {
    const home = await request.get("/");
    expect(home.status()).toBe(200);
    expect(home.headers()["cache-control"] || "").toMatch(/no-cache/);
    const build = (await home.text()).match(/data-build="([0-9a-f]+)"/)?.[1];
    expect(build).toBeTruthy();
    const js = await request.get(`/js/app.js?v=${build}`);
    expect(js.status()).toBe(200);
    expect(js.headers()["cache-control"]).toMatch(/immutable/);
    const sw = await request.get("/sw.js");
    expect(await sw.text()).toContain(`"${build}"`);
  });

  test("@smoke 도시·동 페이지, 사이트맵, 매니페스트, 지도 데이터", async ({ request }) => {
    for (const [p, want] of [["/c/11680/", "강남구"], ["/sitemap.xml", "<urlset"], ["/manifest.webmanifest", "칸칸대한민국"], ["/data/cities.json", "11680"], ["/robots.txt", "Sitemap"]]) {
      const r = await request.get(p);
      expect(r.status(), p).toBe(200);
      expect(await r.text(), p).toContain(want);
    }
  });
});
