// 이달 바뀐 것: tools/data_changes.mjs (pure, checked on fixed inputs) and the 새 소식 button and dialog that show its
// output (data/changes.json stubbed with a fixed edition; the shipped file is empty until the first monthly refresh).
const fs = require("fs"), path = require("path");
const { test, expect, openApp } = require("../fixtures");
const TOOL = path.join(__dirname, "../../../tools/data_changes.mjs");

const prev = { vintages: { population: "2026.09", apt_price_per_m2_manwon: "2026.04~06", wage_avg_manwon: "2023" }, nation: { population: 51080000, jobs: 23669000 },
  cities: [{ id: "a", name: "가시", population: 100, apt_price_per_m2_manwon: 900 }, { id: "b", name: "나시", population: 300, apt_price_per_m2_manwon: 1000 }, { id: "c", name: "다군", population: 200, apt_price_per_m2_manwon: 500 }] };
const cur = { vintages: { population: "2026.10", apt_price_per_m2_manwon: "2026.07~09", wage_avg_manwon: "2023" }, nation: { population: 51072695, jobs: 23669000 },
  cities: [{ id: "a", name: "가시", population: 350, apt_price_per_m2_manwon: 1100 }, { id: "b", name: "나시", population: 300, apt_price_per_m2_manwon: 1000 }, { id: "c", name: "다군", population: 200, apt_price_per_m2_manwon: 500 }] };

test("data_changes: 기준 시점이 바뀐 지표, 전국 증감, 순위가 크게 바뀐 곳", async () => {
  const { computeChanges } = await import(TOOL);
  const ch = computeChanges(prev, cur, { generated: "2026-12-01" });
  expect(ch.updated).toEqual([
    { key: "population", label: "인구", from: "2026.09", to: "2026.10" },
    { key: "apt_price_per_m2_manwon", label: "아파트 ㎡당 거래가", from: "2026.04~06", to: "2026.07~09" },
  ]);
  expect(ch.nation).toEqual([{ key: "population", label: "인구", from: 51080000, to: 51072695, delta: -7305 }]);
  const pop = ch.movers.find((m) => m.key === "population");
  expect(pop.up.map((x) => [x.name, x.from, x.to])).toEqual([["가시", 3, 1]]);
  expect(pop.down.map((x) => [x.name, x.from, x.to])).toEqual([["나시", 1, 2], ["다군", 2, 3]]);
  expect(ch.empty).toBe(false);
  expect(computeChanges(cur, cur, { generated: "x" }).empty).toBe(true);
});

test("배포본의 changes.json 은 첫 갱신 전까지 비어 있고, 그러면 새 소식 단추도 없다", async ({ page, errors }) => {
  const shipped = JSON.parse(fs.readFileSync(path.join(__dirname, "../../../web/data/changes.json"), "utf8"));
  if (!shipped.empty) test.skip(true, "a real edition is in");
  await openApp(page);
  await expect(page.locator("#btn-news")).toBeHidden();
});

test("새 소식: 점이 보이고, 열면 바뀐 목록, 한 번 보면 점이 사라진다", async ({ page, errors }) => {
  const { computeChanges } = await import(TOOL);
  const ch = computeChanges(prev, cur, { generated: "2026-12-01" });
  await page.route(/\/data\/changes\.json$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(ch) }));
  await openApp(page);
  const btn = page.locator("#btn-news");
  await expect(btn).toBeVisible();
  await expect(btn).toHaveClass(/has-news/);
  await btn.click();
  const dlg = page.locator("#changes-dialog");
  await expect(dlg).toBeVisible();
  await expect(dlg.locator("h2")).toContainText("2026년 12월");
  await expect(dlg).toContainText("아파트 ㎡당 거래가 2026.04~06 → 2026.07~09");
  await expect(dlg).toContainText("가시 3위 → 1위");
  await expect(dlg).toContainText("-7,305");
  await page.keyboard.press("Escape");
  await expect(btn).not.toHaveClass(/has-news/);
  await page.reload(); await page.waitForFunction(() => window.__app && !document.getElementById("loading"));
  await expect(page.locator("#btn-news")).toBeVisible();
  await expect(page.locator("#btn-news")).not.toHaveClass(/has-news/);
});

test.describe("폰", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("폰에서는 더 보기 메뉴에 들어가고 더 보기 단추에 점이 붙는다", async ({ page, errors }) => {
    const { computeChanges } = await import(TOOL);
    await page.route(/\/data\/changes\.json$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(computeChanges(prev, cur, { generated: "2026-12-01" })) }));
    await openApp(page);
    await expect(page.locator("#btn-more")).toHaveClass(/has-news/);
    await page.locator("#btn-more").tap();
    await page.locator('#more-menu [data-btn="btn-news"]').tap();
    await expect(page.locator("#changes-dialog")).toBeVisible();
  });
});
