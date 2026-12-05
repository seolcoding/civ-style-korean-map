const { test, expect, openApp, wholeCountry, badTokens } = require("./fixtures");

test("every lens selects, draws a legend without broken values and changes the map", async ({ page, errors }) => {
  test.setTimeout(180_000);
  await openApp(page);
  await wholeCountry(page);
  const ids = await page.locator("#lens-dock .lens-btn[data-id]").evaluateAll((bs) => bs.map((b) => b.dataset.id));
  expect(ids.length).toBeGreaterThanOrEqual(20);
  expect(new Set(ids).size, "duplicate lens ids").toBe(ids.length);
  const snap = () => page.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const c = document.getElementById("map"), g = c.getContext("2d");
    let s = "";
    for (let y = 0.15; y < 0.95; y += 0.07) for (let x = 0.15; x < 0.95; x += 0.07) s += g.getImageData(c.width * x | 0, c.height * y | 0, 1, 1).data.slice(0, 3).join(",") + ";";
    return s;
  });
  const problems = [];
  const seen = new Map();
  for (const id of ids) {
    await page.locator(`#lens-dock .lens-btn[data-id="${id}"]`).click();
    await expect(page.locator(`#lens-dock .lens-btn[data-id="${id}"]`)).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(new RegExp("#" + id + "$"));
    const legend = page.locator("#legend");
    await expect(legend).toBeVisible();
    const txt = await legend.innerText();
    const bad = badTokens(txt);
    if (bad.length) problems.push(`${id}: legend shows ${bad.join(",")} — ${txt.replace(/\s+/g, " ").slice(0, 160)}`);
    const ticks = await legend.locator(".ticks span").allInnerTexts();
    if (ticks.length && new Set(ticks).size === 1) problems.push(`${id}: legend ticks all equal (${ticks[0]})`);
    const s = await snap();
    if (seen.has(s)) problems.push(`${id}: map pixels identical to lens ${seen.get(s)}`);
    else seen.set(s, id);
  }
  expect(problems).toEqual([]);
});

test("roads toggle redraws the map", async ({ page, errors }) => {
  await openApp(page);
  const before = await page.locator("#map").screenshot();
  await page.locator("#tg-roads").uncheck();
  const after = await page.locator("#map").screenshot();
  expect(Buffer.compare(before, after)).not.toBe(0);
});

test("hover over land shows a tooltip without broken values", async ({ page, errors }) => {
  await openApp(page, "density");
  const box = await page.locator("#map").boundingBox();
  let shown = 0;
  for (const [fx, fy] of [[0.5, 0.4], [0.45, 0.5], [0.55, 0.55], [0.5, 0.3], [0.4, 0.6]]) {
    await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy);
    const tip = page.locator("#tooltip");
    if (await tip.isVisible()) {
      shown++;
      expect(badTokens(await tip.innerText())).toEqual([]);
    }
  }
  expect(shown).toBeGreaterThan(0);
});
