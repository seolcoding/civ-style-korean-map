const { test, expect, openApp, badTokens } = require("./fixtures");

async function timeLenses(page) {
  return page.locator("#lens-dock .lens-btn[data-id]").evaluateAll((bs) => bs.map((b) => b.dataset.id).filter((id) => id.startsWith("t_")));
}

test("timebar hidden on normal lenses, shown on time lenses", async ({ page, errors }) => {
  await openApp(page, "terrain");
  await expect(page.locator("#timebar")).toBeHidden();
  const ids = await timeLenses(page);
  expect(ids.length).toBeGreaterThan(3);
  await page.locator(`.lens-btn[data-id="${ids[0]}"]`).click();
  await expect(page.locator("#timebar")).toBeVisible();
});

test("every time lens: slider ends move the year label and legend year, map changes", async ({ page, errors }) => {
  test.setTimeout(180_000);
  await openApp(page);
  const problems = [];
  for (const id of await timeLenses(page)) {
    await page.locator(`.lens-btn[data-id="${id}"]`).click();
    const range = page.locator("#timebar input[type=range]");
    const [min, max] = [+(await range.getAttribute("min")), +(await range.getAttribute("max"))];
    if (!(max > min)) { problems.push(`${id}: slider range ${min}..${max}`); continue; }
    const setYi = async (v) => range.evaluate((r, v) => { r.value = v; r.dispatchEvent(new Event("input")); }, v);
    await setYi(min);
    const y0 = await page.locator("#timebar .year").innerText();
    const lg0 = await page.locator("#legend .lg-year").innerText();
    const shot0 = await page.locator("#map").screenshot();
    await setYi(max);
    const y1 = await page.locator("#timebar .year").innerText();
    const lg1 = await page.locator("#legend .lg-year").innerText();
    const shot1 = await page.locator("#map").screenshot();
    if (y0 === y1) problems.push(`${id}: year label did not change (${y0})`);
    if (y0 !== lg0 || y1 !== lg1) problems.push(`${id}: timebar year ${y0}/${y1} vs legend year ${lg0}/${lg1}`);
    if (!/^\d{4}$/.test(y0) || !/^\d{4}$/.test(y1)) problems.push(`${id}: year label ${y0}/${y1}`);
    if (Buffer.compare(shot0, shot1) === 0) problems.push(`${id}: map identical in ${y0} and ${y1}`);
    const bad = badTokens(await page.locator("#legend").innerText() + (await page.locator("#timebar").innerText()));
    if (bad.length) problems.push(`${id}: ${bad.join(",")}`);
  }
  expect(problems).toEqual([]);
});

test("change mode: diverging legend, signed ticks, sub label, toggles back", async ({ page, errors }) => {
  await openApp(page, "t_density");
  await page.locator("#tb-change").check();
  await expect(page.locator("#timebar .sub")).toContainText("대비");
  const ticks = await page.locator("#legend .ticks span").allInnerTexts();
  expect(ticks.length).toBe(3);
  expect(ticks.join(" ")).toMatch(/[-−+]/);
  expect(badTokens(await page.locator("#legend").innerText())).toEqual([]);
  for (const id of await timeLenses(page)) {
    await page.locator(`.lens-btn[data-id="${id}"]`).click();
    expect(badTokens(await page.locator("#legend").innerText()), id).toEqual([]);
  }
  await page.locator("#tb-change").uncheck();
  await expect(page.locator("#timebar .sub")).not.toContainText("대비");
});

test("play advances the year and stops at the end", async ({ page, errors }) => {
  await openApp(page, "t_density");
  const range = page.locator("#timebar input[type=range]");
  const play = page.locator("#timebar .play");
  await play.click(); // at max → rewinds to min and starts
  await expect(play).toHaveAttribute("aria-label", "멈춤");
  const first = +(await range.inputValue());
  await page.waitForTimeout(1500);
  const later = +(await range.inputValue());
  expect(later).toBeGreaterThan(first);
  await play.click();
  await expect(play).toHaveAttribute("aria-label", "재생");
  const stopped = +(await range.inputValue());
  await page.waitForTimeout(1000);
  expect(+(await range.inputValue())).toBe(stopped);
  // switching to a non-time lens while playing stops playback and hides the bar
  await play.click();
  await page.locator('.lens-btn[data-id="terrain"]').click();
  await expect(page.locator("#timebar")).toBeHidden();
  await page.locator('.lens-btn[data-id="t_density"]').click();
  await expect(play).toHaveAttribute("aria-label", "재생");
});

test("play runs through to the last year", async ({ page, errors }) => {
  test.setTimeout(60_000);
  await openApp(page, "t_grdp");
  const range = page.locator("#timebar input[type=range]");
  const max = await range.getAttribute("max");
  await page.locator("#timebar .play").click();
  await expect(page.locator("#timebar .play")).toHaveAttribute("aria-label", "재생", { timeout: 30_000 });
  expect(await range.inputValue()).toBe(max);
});
