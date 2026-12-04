const { test, expect, openApp, badTokens } = require("./fixtures");

async function openExplorer(page) {
  await openApp(page);
  await page.click("#btn-explorer");
  const ex = page.locator("#explorer-dialog");
  await expect(ex).toBeVisible();
  return ex;
}

test("table lists every city, sorted by population", async ({ page, errors }) => {
  const ex = await openExplorer(page);
  const n = await page.evaluate(() => window.__app.cities.length);
  await expect(ex.locator(".count")).toHaveText(`${n}개 도시`);
  await expect(ex.locator("tbody tr")).toHaveCount(n);
  expect(badTokens(await ex.locator("table").innerText())).toEqual([]);
  const pops = await ex.locator("tbody tr").evaluateAll((rows) => rows.map((r) => r.dataset.city));
  const expected = await page.evaluate(() => [...window.__app.cities].sort((a, b) => b.population - a.population).map((c) => c.id));
  expect(pops).toEqual(expected);
});

test("each column sorts both ways without breaking", async ({ page, errors }) => {
  test.setTimeout(120_000);
  const ex = await openExplorer(page);
  const keys = await ex.locator("th[data-k]").evaluateAll((ths) => ths.map((t) => t.dataset.k));
  for (const k of keys) {
    for (let i = 0; i < 2; i++) {
      await ex.locator(`th[data-k="${k}"]`).click();
      const sort = await ex.locator(`th[data-k="${k}"]`).getAttribute("aria-sort");
      expect(["ascending", "descending"], k).toContain(sort);
    }
  }
  expect(badTokens(await ex.locator("table").innerText())).toEqual([]);
});

test("province and name filters", async ({ page, errors }) => {
  const ex = await openExplorer(page);
  await ex.locator(".ex-tools select").selectOption({ label: "서울특별시" }).catch(() => ex.locator(".ex-tools select").selectOption({ index: 1 }));
  const c1 = await ex.locator("tbody tr").count();
  expect(c1).toBeGreaterThanOrEqual(1);
  await ex.locator(".ex-tools select").selectOption("");
  await ex.locator(".ex-tools input").fill("군");
  const c2 = await ex.locator("tbody tr").count();
  expect(c2).toBeGreaterThan(50);
  await ex.locator(".ex-tools input").fill("없는도시이름");
  await expect(ex.locator("tbody tr")).toHaveCount(0);
  await expect(ex.locator(".count")).toHaveText("0개 도시");
});

test("row click closes dialog and opens city", async ({ page, errors }) => {
  const ex = await openExplorer(page);
  const row = ex.locator("tbody tr").nth(3);
  const name = await row.locator("td").nth(1).innerText();
  await row.click();
  await expect(ex).toBeHidden();
  await expect(page.locator("#city-panel h2")).toHaveText(name);
});

test("scatter: every axis choice draws finite points and a correlation", async ({ page, errors }) => {
  test.setTimeout(180_000);
  const ex = await openExplorer(page);
  const opts = await ex.locator("#sc-x option").evaluateAll((os) => os.map((o) => o.value));
  const problems = [];
  const check = async (label) => {
    const r = await page.evaluate(() => {
      const svg = document.querySelector("#explorer-dialog svg.scatter");
      const html = svg.innerHTML;
      return { n: svg.querySelectorAll("circle").length, bad: /NaN|Infinity|undefined/.test(html), cap: document.querySelector("#explorer-dialog .sc-r").textContent };
    });
    if (r.bad) problems.push(`${label}: NaN/Infinity in svg`);
    if (r.n < 2) problems.push(`${label}: ${r.n} points`);
    if (!/r = -?\d\.\d\d/.test(r.cap) && r.n > 2) problems.push(`${label}: caption "${r.cap}"`);
  };
  for (const log of [false, true]) {
    await ex.locator("#sc-log").setChecked(log);
    await ex.locator("#sc-x").selectOption("population");
    for (const y of opts) { if (y === "population") continue; await ex.locator("#sc-y").selectOption(y); await check(`log=${log} x=population y=${y}`); }
  }
  await ex.locator("#sc-y").selectOption(opts[0]);
  await ex.locator("#sc-x").selectOption(opts[0]);
  await check("x=y same column");
  expect(problems).toEqual([]);
});

test("scatter point click flies to the city", async ({ page, errors }) => {
  const ex = await openExplorer(page);
  const dot = ex.locator("svg.scatter circle").first();
  const id = await dot.getAttribute("data-city");
  await dot.dispatchEvent("click");
  await expect(ex).toBeHidden();
  const name = await page.evaluate((id) => window.__app.cities.find((c) => c.id === id).name, id);
  await expect(page.locator("#city-panel h2")).toHaveText(name);
});

test("CSV download holds the rows as filtered, with raw numbers", async ({ page, errors }) => {
  const ex = await openExplorer(page);
  await ex.locator(".ex-tools select").selectOption({ index: 1 });
  const n = await ex.locator("tbody tr").count();
  const [dl] = await Promise.all([page.waitForEvent("download"), ex.locator(".ex-csv").click()]);
  expect(dl.suggestedFilename()).toMatch(/^kankan-cities-.+\.csv$/);
  const text = require("fs").readFileSync(await dl.path(), "utf8");
  expect(text.charCodeAt(0)).toBe(0xfeff);
  const lines = text.slice(1).trim().split("\r\n");
  expect(lines[0].startsWith("행정구역코드,도시,시도,인구")).toBe(true);
  expect(lines).toHaveLength(n + 1);
  expect(lines[1]).toMatch(/^\d{5},/);
  expect(badTokens(text)).toEqual([]);
});
