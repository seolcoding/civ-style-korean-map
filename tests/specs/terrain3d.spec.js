// 3D 지형 타일 (terrain3d.js): zoomed in on the terrain lens, land hexes get side walls and a hillshade; the "3D" switch
// turns them off and writes t3=0 into the link.
const { test, expect, openApp } = require("./fixtures");

// put the camera on 평창 (mountains) at a zoom where the tiles are raised, and return a hash of the drawn pixels
async function zoomIn(page, s = 18) {
  return page.evaluate(async (s) => {
    const A = window.__app, c = A.cities.find((x) => x.name.includes("평창"));
    let x = 0, y = 0; for (const i of c.cells) { x += A.G.cx[i]; y += A.G.cy[i]; }
    A.cam.s = s; A.cam.x = x / c.cells.length - innerWidth / 2 / s; A.cam.y = y / c.cells.length - innerHeight / 2 / s; A.draw();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, s);
}
const sample = (page) => page.evaluate(() => {
  const cv = document.getElementById("map"), g = cv.getContext("2d"), d = g.getImageData(cv.width * 0.3 | 0, cv.height * 0.3 | 0, cv.width * 0.4 | 0, cv.height * 0.4 | 0).data;
  let h = 0; for (let k = 0; k < d.length; k += 16) h = (h * 31 + d[k] + d[k + 1] * 3 + d[k + 2] * 7) >>> 0;
  return h;
});

test("확대한 지형 렌즈에 입체 타일이 켜지고 3D 스위치로 끈다", async ({ page, errors }) => {
  await openApp(page, "l=terrain");
  const btn = page.locator("#btn-3d");
  await expect(btn).toBeVisible();
  await expect(btn).toHaveAttribute("aria-pressed", "true");
  await zoomIn(page);
  const on = await sample(page);
  await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", "false");
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect(await sample(page), "walls and hillshade change the picture").not.toBe(on);
  await expect.poll(() => page.evaluate(() => location.hash)).toContain("t3=0");
  await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.evaluate(() => location.hash)).not.toContain("t3=0");
});

test("t3=0 링크는 평면 지도로 열리고, 다른 렌즈에서는 스위치가 숨는다", async ({ page, errors }) => {
  await openApp(page, "l=terrain&t3=0");
  await expect(page.locator("#btn-3d")).toHaveAttribute("aria-pressed", "false");
  await page.evaluate(() => window.__app.setLens("political"));
  await expect(page.locator("#btn-3d")).toBeHidden();
});
