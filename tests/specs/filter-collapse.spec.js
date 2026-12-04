const { test, expect, openApp } = require("./fixtures");

// The topic list and the legend fold out of the map's way: the legend shrinks to a pill (name + colour bar), the
// topic list to one bar naming the lens on screen, the ranking starts folded. Each state is kept in this browser.
const LENS = "t_food";

test("desktop: ranking starts folded and says who is first; opening it is remembered", async ({ page, errors }) => {
  await openApp(page, LENS);
  await page.locator('#legend [data-unit="p"]').click();
  const lb = page.locator("#legend details.lb");
  await expect(lb).not.toHaveAttribute("open", "");
  await expect(page.locator("#legend .lb-rank")).toContainText("1위");
  await expect(page.locator("#legend .lb [data-city]").first()).toBeHidden();
  await lb.locator("summary").click();
  await expect(page.locator("#legend .lb [data-city]").first()).toBeVisible();
  await expect(page.locator("#legend .lb-rank")).not.toContainText("1위");
  await page.reload(); await page.waitForFunction(() => window.__app && !document.getElementById("loading"));
  await expect(page.locator("#legend details.lb")).toHaveAttribute("open", "");
});

test("desktop: the legend shrinks to a pill and back, and stays shrunk after a reload", async ({ page, errors }) => {
  await openApp(page, LENS);
  const legend = page.locator("#legend"), pill = legend.locator(".lg-pill");
  await expect(pill).toBeHidden();
  const tall = (await legend.boundingBox()).height;
  await legend.locator(".lg-min").click();
  await expect(legend).toHaveClass(/\bmin\b/);
  await expect(pill).toBeVisible();
  await expect(pill).toBeFocused();
  await expect(pill.locator(".pl-name")).toHaveText(await page.evaluate(() => window.__app.lenses.find((l) => l.id === window.__app.state.lens).name));
  await expect(pill.locator(".pl-bar i")).toHaveAttribute("style", /linear-gradient/);
  await expect(legend.locator(".ramp")).toBeHidden();
  expect((await legend.boundingBox()).height).toBeLessThan(Math.min(60, tall / 3));
  // the topic list takes the room the legend gave back
  await expect.poll(async () => (await page.locator("#lens-dock").boundingBox()).height).toBeGreaterThan(500);
  // a new lens keeps it shrunk and renames the pill
  await page.evaluate(() => window.__app.setLens("terrain"));
  await expect(pill.locator(".pl-name")).toHaveText("지형");
  await page.reload(); await page.waitForFunction(() => window.__app && !document.getElementById("loading"));
  await expect(page.locator("#legend .lg-pill")).toBeVisible();
  await page.locator("#legend .lg-pill").click();
  await expect(page.locator("#legend")).not.toHaveClass(/\bmin\b/);
  await expect(page.locator("#legend .lg-pill")).toBeHidden();
  await expect(page.locator("#legend .title")).toBeVisible();
});

test("desktop: a kept range shows on the shrunk pill", async ({ page, errors }) => {
  await openApp(page, LENS);
  const h = await page.locator("#legend .hist").boundingBox();
  await page.mouse.move(h.x + h.width * 0.55, h.y + 2); await page.mouse.down();
  await page.mouse.move(h.x + h.width * 0.85, h.y + 2, { steps: 4 }); await page.mouse.up();
  await page.mouse.move(h.x + h.width / 2, h.y - 200);
  await expect(page.locator("#legend .hist-read")).toHaveClass(/pinned/);
  await page.locator("#legend .lg-min").click();
  await expect(page.locator("#legend .pl-flt")).toBeVisible();
  await expect(page.locator("#legend .pl-flt")).toHaveText("범위만");
  await page.locator("#legend .lg-pill").click();
  await page.locator("#legend .hr-clear").click();
  await page.locator("#legend .lg-min").click();
  await expect(page.locator("#legend .pl-flt")).toBeHidden();
});

test("desktop: the topic list folds to one bar naming the lens, remembered", async ({ page, errors }) => {
  await openApp(page, LENS);
  const dock = page.locator("#lens-dock"), handle = dock.locator(".dock-handle");
  await expect(handle).toBeHidden();
  await dock.locator(".dock-min").click();
  await expect(dock).toHaveClass(/\bmin\b/);
  await expect(handle).toBeVisible();
  await expect(handle).toBeFocused();
  await expect(handle).toHaveAttribute("aria-expanded", "false");
  const name = await page.evaluate(() => window.__app.lenses.find((l) => l.id === window.__app.state.lens).name);
  await expect(dock.locator(".dh-cur")).toHaveText(name);
  await expect(dock.locator(".lens-btn").first()).toBeHidden();
  await expect(dock.locator("#lens-filter")).toBeHidden();
  expect((await dock.boundingBox()).height).toBeLessThan(50);
  await page.evaluate(() => window.__app.setLens("terrain"));
  await expect(dock.locator(".dh-cur")).toHaveText("지형");
  await page.reload(); await page.waitForFunction(() => window.__app && !document.getElementById("loading"));
  await expect(page.locator("#lens-dock")).toHaveClass(/\bmin\b/);
  await page.locator("#lens-dock .dock-handle").click();
  await expect(page.locator("#lens-dock")).not.toHaveClass(/\bmin\b/);
  await expect(page.locator("#lens-filter")).toBeFocused();
  await expect(page.locator("#lens-dock .lens-btn").first()).toBeVisible();
});

test("panels are controls: a drag across the legend selects no text", async ({ page, errors }) => {
  await openApp(page, LENS);
  const t = await page.locator("#legend .title").boundingBox(), f = await page.locator("#legend .lg-unit").boundingBox();
  await page.mouse.move(t.x + 2, t.y + 4); await page.mouse.down();
  await page.mouse.move(f.x + f.width - 4, f.y + f.height - 2, { steps: 6 }); await page.mouse.up();
  expect(await page.evaluate(() => String(window.getSelection()))).toBe("");
  for (const sel of ["#legend", "#lens-dock"]) expect(await page.locator(sel).evaluate((n) => getComputedStyle(n).userSelect)).toBe("none");
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  const swipe = async (page, sel, dy) => {
    const b = await page.locator(sel).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x, y + dy, { steps: 5 }); await page.mouse.up();
  };
  test("legend sheet: swipe steps pill ↔ card ↔ opened, the grip and pill step by press", async ({ page, errors }) => {
    await openApp(page, LENS);
    const legend = page.locator("#legend");
    await expect(legend.locator(".lg-grip")).toBeVisible();
    await expect(legend).not.toHaveClass(/\b(min|open)\b/);
    await expect(legend.locator(".hist")).toBeHidden();
    await swipe(page, "#legend .lg-grip", -60); // up: opened
    await expect(legend).toHaveClass(/\bopen\b/);
    await expect(legend.locator(".hist")).toBeVisible();
    await expect(legend.locator(".lg-more")).toHaveText("접기");
    await swipe(page, "#legend .lg-grip", 60); // down: card
    await expect(legend).not.toHaveClass(/\bopen\b/);
    await expect(legend.locator(".lg-more")).toHaveText("자세히");
    await swipe(page, "#legend .lg-grip", 60); // down: pill
    await expect(legend).toHaveClass(/\bmin\b/);
    await expect(legend.locator(".lg-pill")).toBeVisible();
    const h = (await legend.boundingBox()).height;
    expect(h).toBeLessThan(56);
    await swipe(page, "#legend .lg-pill", 60); // already smallest: stays
    await expect(legend).toHaveClass(/\bmin\b/);
    await swipe(page, "#legend .lg-pill", -60); // up: card, not a press of the pill's own
    await expect(legend).not.toHaveClass(/\b(min|open)\b/);
    await legend.locator(".lg-grip").click(); // a press on the grip opens it a step
    await expect(legend).toHaveClass(/\bopen\b/);
    await legend.locator(".lg-min").click(); // and − goes straight to the pill
    await expect(legend).toHaveClass(/\bmin\b/);
    await expect(legend).not.toHaveClass(/\bopen\b/);
    await legend.locator(".lg-pill").click();
    await expect(legend).not.toHaveClass(/\bmin\b/);
    // the scene strip sits above whatever height the legend has
    await expect(legend.locator(".title")).toBeVisible();
  });
  test("a folded topic list from a wide screen leaves the phone rail alone", async ({ page, errors }) => {
    await page.addInitScript(() => localStorage.setItem("civ.dock.min", "1"));
    await openApp(page, LENS);
    await expect(page.locator("#lens-dock .lens-btn[aria-pressed='true']")).toBeVisible();
    await expect(page.locator("#lens-dock .dh-cur")).toBeHidden();
    await expect(page.locator("#lens-dock .dock-min")).toBeHidden();
    await page.locator("#lens-dock .dock-handle").click();
    await expect(page.locator("#lens-dock")).toHaveClass(/\bopen\b/);
  });
});
