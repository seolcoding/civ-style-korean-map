// 지역 고르기: an empty search box browses 시도 → 시군구 → 행정동 in its list, so a place can be found without knowing
// how to spell it.
const { test, expect, openApp } = require("../fixtures");

const rows = (page) => page.locator("#search-results li");

test("빈 검색창을 누르면 시도 → 시군구 → 동 순서로 골라 들어간다", async ({ page, errors }) => {
  await openApp(page);
  await page.locator("#search").click();
  await expect(rows(page)).toHaveCount(17); // 내 위치로, then the 16 시도 (locate.spec.js: 우리 동네 goes first once remembered)
  await expect(rows(page).first()).toContainText("내 위치로");
  await expect(rows(page).nth(1)).toContainText("경기도");
  await rows(page).filter({ hasText: "부산광역시" }).click();
  await expect(rows(page).first()).toContainText("시도 전체");
  await expect(rows(page).nth(1)).toContainText("부산광역시 전체");
  await expect(rows(page).filter({ hasText: "해운대구" })).toHaveCount(1);
  await rows(page).filter({ hasText: "해운대구" }).click();
  await expect(rows(page).nth(1)).toContainText("해운대구 전체");
  await expect.poll(() => rows(page).count(), { timeout: 15_000 }).toBeGreaterThan(5); // its 행정동
  await page.locator("#search").press("Backspace"); // a level up
  await expect(rows(page).nth(1)).toContainText("부산광역시 전체");
  await rows(page).filter({ hasText: "해운대구" }).click();
  await rows(page).nth(1).click(); // the 시군구 itself
  await expect(page.locator("#city-panel h2")).toContainText("해운대구");
  await expect(rows(page)).toHaveCount(0);
});

test("시도 행에서 시도 패널을 바로 연다", async ({ page, errors }) => {
  await openApp(page);
  await page.locator("#search").click();
  await rows(page).filter({ hasText: "강원" }).click();
  await page.keyboard.press("Enter"); // the selected row is the 시도 itself
  await expect(page.locator("#city-panel h2")).toContainText("강원");
});

test("동 이름을 골라 들어가면 그 동이 열린다", async ({ page, errors }) => {
  await openApp(page);
  await page.locator("#search").click();
  await rows(page).filter({ hasText: "서울특별시" }).click();
  await rows(page).filter({ hasText: "마포구" }).click();
  const dong = rows(page).filter({ hasText: "서교동" });
  await expect(dong).toHaveCount(1, { timeout: 15_000 });
  await dong.click();
  await expect(page).toHaveURL(/d=\d+/);
});

test("검색창 밖을 누르면 목록이 닫힌다", async ({ page, errors }) => {
  await openApp(page);
  await page.locator("#search").click();
  await expect(rows(page)).toHaveCount(17);
  await page.mouse.click(700, 500);
  await expect(rows(page)).toHaveCount(0);
});
