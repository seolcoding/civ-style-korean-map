// ?embed: for press and municipal pages (iframe). The map alone: no top bar, dock, scenes or first-visit line; the
// legend stays; a link opens the same view on the full site; a city link (/c/<id>/?embed) keeps the embed.
const { test, expect } = require("../fixtures");
const ready = (p) => p.waitForFunction(() => window.__app && !document.getElementById("loading")).then(() => p.waitForLoadState("networkidle"));

test("?embed: 지도만, 범례는 남고, '크게 보기'가 같은 화면으로 간다", async ({ page, errors }) => {
  await page.goto("/index.html?embed#l=density");
  await ready(page);
  for (const sel of ["#topbar", "#lens-dock", "#scene-strip", "#hint", "#minimap"]) await expect(page.locator(sel), sel).toBeHidden();
  await expect(page.locator("#legend")).toBeVisible();
  const cv = await page.locator("#map").boundingBox();
  expect(cv.y).toBeLessThan(2); // the map starts at the top of the frame
  expect(cv.height).toBeGreaterThan(890);
  const open = page.locator("#embed-open");
  await expect(open).toBeVisible();
  await expect(open).toHaveAttribute("target", "_blank");
  await expect.poll(async () => open.getAttribute("href")).toMatch(/\/#(l=)?density\b/);
});

test("iframe 안에서 도시를 누르면 패널이 열리고 링크도 따라간다", async ({ page, errors }) => {
  await page.setContent(`<!doctype html><iframe id="f" src="http://127.0.0.1:${process.env.CIV_PORT || 8799}/index.html?embed#l=terrain&c=11680" style="width:800px;height:520px;border:0"></iframe>`);
  const f = page.frameLocator("#f");
  const fr = page.frame({ url: /embed/ });
  await fr.waitForFunction(() => window.__app && !document.getElementById("loading"));
  await expect.poll(() => fr.evaluate(() => window.__app.state.selected?.id)).toBe("11680");
  await expect(f.locator("#topbar")).toBeHidden();
  await expect.poll(async () => f.locator("#embed-open").getAttribute("href")).toMatch(/c=11680/);
  // Chrome notes (as a console error) every dialog title marked autofocus that a cross-origin frame may not focus;
  // that is the browser keeping the embedding page's focus, as it should, not a fault of the map
  for (let k = errors.length - 1; k >= 0; k--) if (/Blocked autofocusing on a <h2> element in a cross-origin subframe/.test(errors[k])) errors.splice(k, 1);
});

test("embed 없이 열면 평소처럼 상단 막대가 있다", async ({ page, errors }) => {
  await page.goto("/index.html"); await ready(page);
  await expect(page.locator("#topbar")).toBeVisible();
  await expect(page.locator("#embed-open")).toHaveCount(0);
});
