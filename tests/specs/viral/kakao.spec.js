// 카카오톡 공유: hidden without a key; with a key (site.json, stubbed here) the menu item loads the SDK (stubbed: no
// network) and sends a feed card with the view's own title, preview image and link.
const fs = require("fs"), path = require("path");
const { test, expect, openApp } = require("../fixtures");
const SITE = JSON.parse(fs.readFileSync(path.join(__dirname, "../../../web/site.json"), "utf8"));
const STUB = `window.Kakao = { _key: null, calls: [], isInitialized() { return !!this._key; }, init(k) { this._key = k; }, Share: { sendDefault(p) { window.Kakao.calls.push(p); } } };`;

async function withKey(page) {
  await page.route(/\/site\.json$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ ...SITE, kakao_js_key: "test-js-key" }) }));
  await page.route(/t1\.kakaocdn\.net\/kakao_js_sdk\//, (r) => r.fulfill({ contentType: "text/javascript", body: STUB }));
}
const openMenu = async (page) => { await page.locator("#btn-share-more").click(); await expect(page.locator("#share-menu")).toBeVisible(); };

test("키가 없으면 카카오톡 메뉴가 없다", async ({ page, errors }) => {
  expect(SITE).toHaveProperty("kakao_js_key");
  await openApp(page);
  await openMenu(page);
  await expect(page.locator("#share-menu [data-kakao]")).toHaveCount(0);
});

test("키가 있으면 도시 화면을 피드 카드로 보낸다 (도시 미리보기 그림, 같은 화면 링크)", async ({ page, errors }) => {
  await withKey(page);
  // (the stub SDK carries no SRI hash: the integrity check is the browser's, tested by loading the real file in release)
  await page.addInitScript(() => { Object.defineProperty(HTMLScriptElement.prototype, "integrity", { set() {}, get() { return ""; } }); });
  await openApp(page, "l=terrain&c=11680");
  await openMenu(page);
  await page.locator("#share-menu [data-kakao]").click();
  await expect.poll(() => page.evaluate(() => window.Kakao?.calls.length)).toBe(1);
  const [p, key] = await page.evaluate(() => [window.Kakao.calls[0], window.Kakao._key]);
  expect(key).toBe("test-js-key");
  expect(p.objectType).toBe("feed");
  expect(p.content.title).toContain("강남구");
  expect(p.content.imageUrl).toBe(`${SITE.base_url}/og/c/11680.png`);
  expect(p.content.link.webUrl).toBe(`${SITE.base_url}/c/11680/`);
  expect(p.buttons[0].link.mobileWebUrl).toBe(p.content.link.webUrl);
  expect(fs.existsSync(path.join(__dirname, "../../../web/og/c/11680.png"))).toBe(true);
});

test("SDK를 못 불러오면 링크 복사로 안내한다", async ({ page, errors }) => {
  await page.route(/\/site\.json$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ ...SITE, kakao_js_key: "test-js-key" }) }));
  await page.route(/t1\.kakaocdn\.net\/kakao_js_sdk\//, (r) => r.abort());
  await openApp(page);
  await openMenu(page);
  await page.locator("#share-menu [data-kakao]").click();
  await expect(page.locator("#toast")).toContainText("링크 복사");
  // (the blocked SDK request itself is the console line this test causes on purpose)
  for (let k = errors.length - 1; k >= 0; k--) if (/Failed to load resource: net::ERR_FAILED/.test(errors[k])) errors.splice(k, 1);
});
