// "내 위치로" and 우리 동네: a fixed position (Playwright geolocation) lands on its 동 and city, the place is remembered on
// the device and offered first in the search list on the next visit; refusals and places off the map say why.
const fs = require("fs"), path = require("path");
const { test, expect, openApp } = require("../fixtures");

const YEOKSAM = { latitude: 37.4995, longitude: 127.0366 }; // 강남구 역삼1동 (역삼역 부근)
const SEA = { latitude: 37.6, longitude: 131.5 }; // 동해 한가운데

test("geo.js: 위경도 → 칸 좌표가 역 233곳의 칸 좌표와 맞는다", async ({ page }) => {
  await page.goto("/index.html");
  const st = JSON.parse(fs.readFileSync(path.join(__dirname, "../../../web/data/transport.json"), "utf8")).stations;
  const worst = await page.evaluate(async (st) => {
    const { toGrid } = await import("/js/geo.js");
    return Math.max(...st.map((s) => { const [x, y] = toGrid(s.lon, s.lat); return Math.hypot(x - s.x, y - s.y); }));
  }, st);
  expect(worst).toBeLessThan(0.05); // 50 m
});

test.describe("위치 허용", () => {
  test.use({ geolocation: YEOKSAM, permissions: ["geolocation"] });
  test("내 위치로 → 역삼1동·강남구, 우리 동네로 기억 → 다음 방문 검색 목록 첫 줄", async ({ page, errors }) => {
    await openApp(page);
    await page.locator("#btn-locate").click();
    await expect.poll(() => page.evaluate(() => window.__app.state.selected?.id)).toBe("11680");
    await expect(page.locator("#toast")).toContainText("역삼1동");
    const home = await page.evaluate(() => JSON.parse(localStorage.getItem("kan.home")));
    expect(home).toMatchObject({ city: "11680", name: "역삼1동, 서울 강남구" });
    expect(home.dong).toMatch(/^11680/);
    // next visit: the remembered place heads the search list and opens without asking for the position again
    await page.goto("/index.html#terrain"); await page.waitForFunction(() => window.__app && !document.getElementById("loading"));
    await page.locator("#search").click();
    const first = page.locator("#search-results li").first();
    await expect(first).toContainText("우리 동네 · 역삼1동, 서울 강남구");
    await expect(page.locator("#search-results li").nth(1)).toContainText("내 위치로");
    await first.click();
    await expect.poll(() => page.evaluate(() => window.__app.state.selected?.id)).toBe("11680");
  });
});

test.describe("바다 위", () => {
  test.use({ geolocation: SEA, permissions: ["geolocation"] });
  test("지도 밖 위치는 이유를 말하고 아무 데도 가지 않는다", async ({ page, errors }) => {
    await openApp(page);
    await page.locator("#btn-locate").click();
    await expect(page.locator("#toast")).toContainText("대한민국 땅 밖");
    expect(await page.evaluate(() => window.__app.state.selected)).toBeNull();
    expect(await page.evaluate(() => localStorage.getItem("kan.home"))).toBeNull();
  });
});

test("위치 권한 거절: 설정 안내", async ({ page, errors }) => {
  await page.addInitScript(() => { navigator.geolocation.getCurrentPosition = (_ok, fail) => setTimeout(() => fail({ code: 1 }), 10); });
  await openApp(page);
  await page.locator("#btn-locate").click();
  await expect(page.locator("#toast")).toContainText("위치 권한");
});

test.describe("폰", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, geolocation: { latitude: 35.1796, longitude: 129.0756 }, permissions: ["geolocation"] });
  test("폰에서도 검색창의 위치 단추가 보이고 누르면 부산의 동으로 간다", async ({ page, errors }) => {
    await openApp(page);
    await expect(page.locator("#btn-locate")).toBeVisible();
    await page.locator("#btn-locate").tap();
    await expect.poll(() => page.evaluate(() => window.__app.state.selected?.id?.slice(0, 2))).toBe("26");
  });
});
