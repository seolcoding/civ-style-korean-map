const { test, expect, openApp, badTokens } = require("./fixtures");

test("search → Enter opens city panel; Esc closes", async ({ page, errors }) => {
  await openApp(page);
  await page.keyboard.press("/");
  await expect(page.locator("#search")).toBeFocused();
  await page.keyboard.type("수원");
  await expect(page.locator("#search-results li").first()).toContainText("수원");
  await page.keyboard.press("Enter");
  await expect(page.locator("#city-panel")).toBeVisible();
  await expect(page.locator("#city-panel h2")).toHaveText("수원시");
  await page.keyboard.press("Escape");
  await expect(page.locator("#city-panel")).toBeHidden();
});

test("search by district name finds the parent city", async ({ page, errors }) => {
  await openApp(page);
  await page.fill("#search", "해운대");
  await expect(page.locator("#search-results li").first()).toContainText("부산");
  await page.locator("#search-results li").first().click();
  await expect(page.locator("#city-panel h2")).toContainText("부산");
});

test("clicking the map opens a city; close button closes it", async ({ page, errors }) => {
  await openApp(page);
  await page.evaluate(() => { const a = window.__app; a.flyTo(a.cities.find((c) => c.name.startsWith("대전"))); });
  await page.locator("#city-panel .cp-close").click();
  await expect(page.locator("#city-panel")).toBeHidden();
  const box = await page.locator("#map").boundingBox();
  await page.mouse.click(box.x + box.width / 2 - 196 + 196, box.y + box.height / 2);
  await expect(page.locator("#city-panel")).toBeVisible();
});

test("every city panel renders without broken values", async ({ page, errors }) => {
  test.setTimeout(240_000);
  await openApp(page);
  const problems = await page.evaluate(async () => {
    const a = window.__app, out = [];
    const re = /NaN|undefined|Infinity|\bnull\b|\[object Object\]/g;
    for (const c of a.cities) {
      a.flyTo(c);
      const p = document.getElementById("city-panel");
      if (p.hidden) { out.push(`${c.name}: panel hidden`); continue; }
      if (p.querySelector("h2")?.textContent !== c.name) out.push(`${c.name}: header ${p.querySelector("h2")?.textContent}`);
      const bad = p.innerText.match(re);
      if (bad) {
        const lines = p.innerText.split("\n").filter((l) => re.test(l)).slice(0, 3);
        out.push(`${c.name}: ${[...new Set(bad)].join(",")} in "${lines.join(" | ")}"`);
      }
      for (const el of p.querySelectorAll("[style]")) if (/NaN|Infinity|undefined/.test(el.getAttribute("style"))) { out.push(`${c.name}: bad style ${el.getAttribute("style")}`); break; }
      for (const path of p.querySelectorAll("svg path")) if (/NaN|Infinity/.test(path.getAttribute("d") || "")) { out.push(`${c.name}: bad sparkline path`); break; }
      if (p.querySelectorAll(".yield-row").length !== 5) out.push(`${c.name}: ${p.querySelectorAll(".yield-row").length} yield rows`);
    }
    return out;
  });
  expect(problems).toEqual([]);
});

test("닮은 도시: five peers, each flies to its city, and the compare button fills 비교", async ({ page, errors }) => {
  await openApp(page);
  await page.evaluate(() => { const a = window.__app; a.flyTo(a.cities.find((c) => c.name === "경북 의성군" || c.name.endsWith("의성군"))); });
  const sec = page.locator("#city-panel #sec-similar");
  await expect(sec).toBeVisible();
  await expect(sec.locator(".sim-go")).toHaveCount(5);
  expect(badTokens(await sec.innerText())).toEqual([]);
  await expect(page.locator("#city-panel .cp-nav [data-to=sec-similar]")).toHaveCount(1);
  const first = await sec.locator(".sim-go").first().getAttribute("data-go");
  await sec.locator(".sim-cmp").click();
  await expect(page.locator("#compare-dialog")).toBeVisible();
  await expect(page.locator("#compare-dialog .cmp-city")).toHaveCount(4);
  await page.keyboard.press("Escape");
  await page.locator("#city-panel #sec-similar .sim-go").first().click();
  await expect.poll(() => page.evaluate(() => window.__app.state?.selected?.id ?? null)).toBe(first);
});
