// 독도 특집 (dokdo.js, dokdosong.js, data/dokdo.json): 독도 has its own mark on the map; clicking it opens the
// encyclopedia-style page with the government's position, infobox, contents, sections, photos with credits and
// sources, and starts the original instrumental. 울릉군's panel opens the same page.
const { test, expect, openApp, wholeCountry } = require("./fixtures");

async function dokdoBox(page) {
  await page.waitForFunction(() => window.__app.placer.boxes.some((b) => b.kind === "landmark" && b.name === "독도"), null, { timeout: 15_000 });
  const b = await page.evaluate(() => window.__app.placer.boxes.find((x) => x.kind === "landmark" && x.name === "독도").box);
  const m = await page.locator("#map").boundingBox();
  return [m.x + (b[0] + b[2]) / 2, m.y + (b[1] + b[3]) / 2];
}

test("독도 on the map opens its page and the music starts", async ({ page, errors }) => {
  await openApp(page);
  await wholeCountry(page);
  const [x, y] = await dokdoBox(page);
  await page.mouse.move(x, y);
  await expect(page.locator("#tooltip")).toContainText("독도 이야기");
  await page.mouse.down(); await page.mouse.up();
  const dlg = page.locator("#dokdo-dialog");
  await expect(dlg).toBeVisible();
  await expect(dlg.locator("#dk-name")).toContainText("독도");
  await expect(dlg.locator(".dk-quote")).toContainText("영유권 분쟁은 존재하지 않으며");
  await expect(dlg.locator(".dk-info")).toContainText("187,554㎡");
  await expect(dlg.locator(".dk-timeline li")).toHaveCount(await page.evaluate(() => fetch("data/dokdo.json").then((r) => r.json()).then((d) => d.sections.find((s) => s.timeline).timeline.length)));
  await expect(dlg.locator(".dk-toc li")).toHaveCount(12);
  // every photo is there and credited
  const photos = await page.evaluate(async () => {
    const d = await fetch("data/dokdo.json").then((r) => r.json());
    const bad = [];
    for (const p of d.photos) { const r = await fetch(`media/dokdo/${p.f}.webp`); if (!r.ok) bad.push(p.f); if (!p.by || !p.lic || !p.src) bad.push(p.f + " credit"); }
    return bad;
  });
  expect(photos).toEqual([]);
  await expect(dlg.locator(".dk-fig small").first()).toContainText("CC BY-SA");
  // music: the instrumental is playing, the button turns it off and the choice is remembered
  await expect(dlg.locator(".dk-music")).toHaveAttribute("aria-pressed", "true");
  await expect(dlg.locator(".dk-songline")).toContainText("동쪽 끝 바다");
  await dlg.locator(".dk-music").click();
  await expect(dlg.locator(".dk-music")).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => localStorage.getItem("kan.dokdo.music"))).toBe("off");
  // a gallery photo opens large; Escape closes it first, then the page
  await dlg.locator(".dk-zoom").first().click();
  await expect(dlg.locator(".dk-lightbox")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dlg.locator(".dk-lightbox")).toBeHidden();
  await expect(dlg).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dlg).not.toBeVisible();
});

test("울릉군's panel opens the 독도 page", async ({ page, errors }) => {
  await openApp(page, "c=47940");
  await page.locator("[data-dokdo]").click();
  await expect(page.locator("#dokdo-dialog")).toBeVisible();
  await expect(page.locator("#dokdo-dialog .dk-sec#dk-history")).toContainText("칙령 제41호");
});

test("독도 page on a phone: one column, no sideways scroll", async ({ page, errors }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page, "c=47940");
  await page.locator("[data-dokdo]").click();
  const dlg = page.locator("#dokdo-dialog");
  await expect(dlg).toBeVisible();
  expect(await dlg.evaluate((d) => d.scrollWidth <= d.clientWidth + 1)).toBe(true);
});
