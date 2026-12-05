// X에 올리기: the share menu opens https://x.com/intent/post with the view title and the share link.
// The popup is intercepted so the test never talks to X.
const { test, expect, openApp } = require("../fixtures");

const openMenu = async (page) => { await page.locator("#btn-share-more").click(); await expect(page.locator("#share-menu")).toBeVisible(); };

test("X에 올리기는 도시·주제와 해시 공유 링크로 intent 를 연다", async ({ page, context, errors }) => {
  await context.route(/https:\/\/(x|twitter)\.com\//, (r) => r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: "<!doctype html><title>x blocked</title>" }));
  await openApp(page, "l=density&c=11680");
  const city = (await page.locator("#city-panel h2").innerText()).trim();
  expect(city).toContain("강남구");
  await openMenu(page);
  const item = page.locator("#share-menu [data-x]");
  await expect(item).toHaveText("X에 올리기");
  const popupP = page.waitForEvent("popup");
  await item.click();
  const popup = await popupP;
  await popup.waitForURL(/x\.com\/intent\/post/);
  const intent = new URL(popup.url());
  expect(intent.origin + intent.pathname).toBe("https://x.com/intent/post");
  expect([...intent.searchParams.keys()].sort()).toEqual(["text", "url"]);
  const text = intent.searchParams.get("text");
  expect(text).toBe(`${city} · 인구밀도 #칸칸대한민국`);
  const shared = intent.searchParams.get("url");
  const here = await page.evaluate(() => location.href);
  expect(shared).toBe(here);
  expect(shared).toMatch(/#.*l=density/);
  expect(shared).toMatch(/[#&]c=11680/);
  expect(shared).not.toMatch(/utm_|fbclid|gclid|via=/);
  expect(intent.search).not.toMatch(/utm_|fbclid|gclid|\bvia=/);
  await expect(page.locator("#share-menu")).toBeHidden();
});
