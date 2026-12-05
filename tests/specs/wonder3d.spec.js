// 세계유산 3D 공개 화면 (wonder3d.js, models in wondermodels.js baked by tools/bake_wonders.mjs): every wonder on the map
// has a model and a baked turntable sheet, clicking a wonder on the map or its name in a city panel opens the reveal.
const { test, expect, openApp } = require("./fixtures");

test("every 세계유산 has a model and a baked sheet", async ({ page, errors }) => {
  await openApp(page);
  const problems = await page.evaluate(async () => {
    const [layers, man, { SLUG, SLUGS }] = await Promise.all([fetch("data/layers.json").then((r) => r.json()), fetch("data/wonders3d.json").then((r) => r.json()), import("./js/wondermodels.js")]);
    const out = [];
    if (!(man.frames > 8 && man.cols > 0 && man.w > 0 && man.h > 0)) out.push("manifest layout");
    for (const w of layers.wonders) {
      const s = SLUG[w.name];
      if (!s) { out.push(`${w.name}: no model`); continue; }
      if (!SLUGS.includes(s)) out.push(`${w.name}: slug ${s} has no builder`);
      const e = man.sites[s];
      if (!e) { out.push(`${w.name}: not baked`); continue; }
      const r = await fetch(e.file);
      if (!r.ok || !/webp/.test(r.headers.get("content-type") || "") && !e.file.includes(".webp")) out.push(`${w.name}: ${e.file} ${r.status}`);
    }
    return out;
  });
  expect(problems).toEqual([]);
});

test("clicking a wonder on the map opens its reveal; the city panel name does too", async ({ page, errors }) => {
  await openApp(page, "l=terrain&c=47130"); // 경주시: 석굴암과 불국사, 경주역사유적지구
  await page.waitForFunction(() => window.__app.placer.boxes.some((b) => b.kind === "wonder"));
  const wb = await page.evaluate(() => window.__app.placer.boxes.find((b) => b.kind === "wonder"));
  const box = await page.locator("#map").boundingBox();
  const [x, y] = [box.x + (wb.box[0] + wb.box[2]) / 2, box.y + wb.box[1] + (wb.box[3] - wb.box[1]) * 0.55];
  await page.mouse.move(x, y);
  await expect(page.locator("#tooltip")).toContainText("3D 모형");
  await page.mouse.down(); await page.mouse.up();
  const dlg = page.locator("#wonder-dialog");
  await expect(dlg).toHaveClass(/is-ready/);
  await expect(dlg.locator("#wr-name")).toHaveText(wb.name);
  const bg = await dlg.locator(".wr-turn").evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(bg).toMatch(/assets\/wonders\/[a-z]+\.webp/);
  // drag steps through the frames
  const before = await dlg.locator(".wr-turn").evaluate((el) => el.style.backgroundPosition);
  const t = await dlg.locator(".wr-turn").boundingBox();
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2); await page.mouse.down();
  await page.mouse.move(t.x + t.width / 2 + 120, t.y + t.height / 2, { steps: 6 }); await page.mouse.up();
  expect(await dlg.locator(".wr-turn").evaluate((el) => el.style.backgroundPosition)).not.toBe(before);
  await page.keyboard.press("Escape");
  await expect(dlg).not.toBeVisible();
  // the city panel lists the city's wonders as buttons that open the same reveal
  const name = await page.locator("[data-wonder]").first().getAttribute("data-wonder");
  await page.locator("[data-wonder]").first().click();
  await expect(dlg.locator("#wr-name")).toHaveText(name);
  await expect(dlg).toHaveClass(/is-ready/);
});

// 쌓아 올리기 (wonderbuild.js BUILD): blocks stack up into the model, then the turntable takes over on the same view
test("a wonder with a build intro stacks blocks first, then turns; a tap skips it", async ({ page, errors }) => {
  await openApp(page);
  const { BUILD } = await page.evaluate(() => import("./js/wonderbuild.js"));
  const man = await page.evaluate(() => fetch("data/wonders3d.json").then((r) => r.json()));
  expect(BUILD.length).toBeGreaterThan(0);
  for (const s of BUILD) expect(man.build.sites[s]?.file, s).toMatch(new RegExp(`assets/wonders/${s}-build\\.webp`));
  const name = await page.evaluate(async (slug) => { const { SLUG } = await import("./js/wondermodels.js"); return Object.keys(SLUG).find((k) => SLUG[k] === slug); }, BUILD[0]);
  const open = (n) => page.evaluate((n) => import("./js/wonder3d.js").then((m) => { m.openWonder({ name: n, year: 1995 }); }), n); // not awaited: the intro is what is tested
  await open(name);
  const dlg = page.locator("#wonder-dialog"), turn = dlg.locator(".wr-turn");
  await expect(dlg).toHaveClass(/is-building/);
  expect(await turn.evaluate((el) => el.style.backgroundImage)).toMatch(/-build\.webp/);
  await expect(dlg).toHaveClass(/is-ready/, { timeout: 15_000 });
  await expect(dlg).toHaveClass(/is-built/);
  expect(await turn.evaluate((el) => el.style.backgroundImage)).not.toMatch(/-build\.webp/);
  // opening again and tapping skips straight to the turntable
  await page.keyboard.press("Escape");
  await open(name);
  await expect(dlg).toHaveClass(/is-building/);
  await turn.click();
  await expect(dlg).toHaveClass(/is-ready/, { timeout: 3_000 });
});

// 랜드마크·문화재 모형 (landmarks.js MODELED ↔ wondermodels.js LANDMARK_SLUG): baked with the build intro, opened
// from the landmark's card in its city panel
test("modelled landmarks are baked and open the same reveal from their city panel", async ({ page, errors }) => {
  await openApp(page, "c=11140"); // 서울 중구: 숭례문
  const r = await page.evaluate(async () => {
    const [{ MODELED }, { LANDMARK_SLUG, SLUGS }, { BUILD }, man] = await Promise.all([import("./js/landmarks.js"), import("./js/wondermodels.js"), import("./js/wonderbuild.js"), fetch("data/wonders3d.json").then((x) => x.json())]);
    return { modeled: [...MODELED].sort(), slugs: Object.keys(LANDMARK_SLUG).sort(), missing: Object.values(LANDMARK_SLUG).filter((s) => !SLUGS.includes(s) || !BUILD.includes(s) || !man.sites[s] || !man.build.sites[s]) };
  });
  expect(r.modeled).toEqual(r.slugs);
  expect(r.missing).toEqual([]);
  const btn = page.locator('#sec-landmarks [data-lm3d]').first();
  await expect(btn).toBeVisible();
  await btn.click();
  const dlg = page.locator("#wonder-dialog");
  await expect(dlg.locator("#wr-name")).toHaveText("숭례문");
  await expect(dlg.locator(".wr-eyebrow")).toContainText("중구");
  await expect(dlg).toHaveClass(/is-ready/, { timeout: 15_000 });
});
