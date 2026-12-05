// 실사 3D (real3d.js, data/real3d/<spot>.json from scripts/real3d.py): 해운대구's panel opens 해운대 in 브이월드's real
// 3D buildings over a painted OSM ground with its DEM heights. The tests stand in an empty tileset for cdn.vworld.kr
// (its tiles answer from Korea only, and are not ours to test); what they check is the ground, the dialog and the
// wiring. The real buildings were checked by eye in a browser in Korea (PR description).
const { test, expect, openApp } = require("./fixtures");

const EMPTY_TILESET = { asset: { version: "1.0" }, geometricError: 0, root: { boundingVolume: { region: [2.2538, 0.6132, 2.2549, 0.6141, -10, 500] }, geometricError: 0, refine: "ADD" } };
const stubVworld = (page) => page.route("https://cdn.vworld.kr/**", (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(EMPTY_TILESET) }));

test("haeundae.json: the ground is whole — land, beach, heights on land and drowned at sea, labels inside", async ({ page, errors }) => {
  await openApp(page);
  const problems = await page.evaluate(async () => {
    const d = await fetch("data/real3d/haeundae.json").then((r) => r.json()), out = [], p = (m) => out.push(m);
    const [x0, y0, x1, y1] = d.extent, D = d.dem;
    if (!(x1 - x0 > 3000 && y1 - y0 > 1500)) p(`extent ${d.extent}`);
    if (!d.land.length || !d.beach.length || d.roads.length < 300) p("ground layers missing");
    if (D.z.length !== D.w * D.h) p(`dem ${D.z.length} != ${D.w}×${D.h}`);
    const h = (x, y) => D.z[Math.round((D.y1 - y) / D.step) * D.w + Math.round((x - D.x0) / D.step)] * D.unit;
    const L = Object.fromEntries(d.labels.map((l) => [l.name, l]));
    for (const l of d.labels) if (l.x < x0 || l.x > x1 || l.y < y0 || l.y > y1) p(`${l.name} outside`);
    for (const n of ["해운대해수욕장", "동백섬", "마린시티", "엘시티", "해운대역"]) if (!L[n]) p(`label ${n} missing`); else if (!(h(L[n].x, L[n].y) > 0)) p(`${n} not on land (${h(L[n].x, L[n].y)})`);
    if (!(h(L["해운대해수욕장"].x, L["해운대해수욕장"].y - 300) < 0)) p("the sea off the beach is not drowned");
    if (Math.max(...D.z) * D.unit < 80) p("no hills in the dem");
    if (!/브이월드/.test(d.attribution.buildings) || !/OpenStreetMap/.test(d.attribution.ground)) p("attribution");
    if (d.labels.filter((l) => l.view).length < 3) p("too few preset views");
    return out;
  });
  expect(problems).toEqual([]);
});

test("해운대구 panel opens 실사 3D; the dialog has the place, its views and its credits, and closes clean", async ({ page, errors }) => {
  await stubVworld(page);
  await openApp(page, "c=26350");
  const btn = page.locator("#city-panel [data-real3d]");
  await expect(btn).toHaveText(/실사 3D/);
  await btn.click();
  const dlg = page.locator("#real3d-dialog");
  await expect(dlg).toBeVisible();
  await expect(dlg.locator("#r3-name")).toHaveText("해운대 실사 3D", { timeout: 20000 });
  await expect(dlg.locator("canvas.r3-canvas")).toHaveCount(1);
  await expect(dlg.locator(".r3-credit")).toContainText("브이월드");
  await expect(dlg.locator(".r3-credit")).toContainText("OpenStreetMap");
  const views = dlg.locator(".r3-views button");
  expect(await views.count()).toBeGreaterThanOrEqual(5);
  // the ground was built: the camera looks at land, and a preset flies the camera somewhere else
  await page.waitForFunction(() => window.__real3d && window.__real3d.heightAt(0, 400) > 0);
  const before = await page.evaluate(() => window.__real3d.camera.position.toArray());
  await views.filter({ hasText: "동백섬" }).click();
  await expect(views.filter({ hasText: "동백섬" })).toHaveAttribute("aria-pressed", "true");
  await page.waitForFunction((b) => window.__real3d.camera.position.distanceTo({ x: b[0], y: b[1], z: b[2] }) > 200, before);
  // the tileset was asked for (stubbed empty here), and nothing failed
  expect(await page.evaluate(() => window.__real3d.failed)).toBe(0);
  // labels sit over the canvas
  await expect(dlg.locator(".r3-label", { hasText: "해운대해수욕장" })).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(dlg).toBeHidden();
  await expect(dlg.locator("canvas")).toHaveCount(0);
});

test("other 시군구 have no 실사 3D button; #real3d=haeundae opens it straight away", async ({ page, errors }) => {
  await stubVworld(page);
  await openApp(page, "c=26230"); // 부산진구
  await expect(page.locator("#city-panel .cp-actions")).toBeVisible();
  await expect(page.locator("#city-panel [data-real3d]")).toHaveCount(0);
  await page.goto("about:blank");
  await openApp(page, "real3d=haeundae");
  await expect(page.locator("#real3d-dialog #r3-name")).toHaveText("해운대 실사 3D", { timeout: 20000 });
});
