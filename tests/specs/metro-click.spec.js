// 광역시 바로 보기: zoomed out (one banner per 광역시, no 자치구 names), a click on 부산 opens 부산광역시 itself; a second
// click on it reaches the 자치구 under the pointer. Zoomed in, a click opens the 자치구 as before.
const { test, expect, openApp } = require("./fixtures");

const at = (page, id, zs) => page.evaluate(([id, zs]) => {
  const a = window.__app, c = a.cities.find((x) => x.id === id);
  const cv = document.querySelector("#map"), r = cv.getBoundingClientRect();
  const s = zs * a.W.R / 2500;
  a.cam.s = s; a.cam.x = a.G.cx[c.centre] - r.width / s / 2; a.cam.y = a.G.cy[c.centre] - r.height / s / 2;
  a.draw();
  return new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res([r.left + r.width / 2, r.top + r.height / 2]))));
}, [id, zs]);

test("광역시: 멀리서 누르면 광역시 패널, 다시 누르면 자치구", async ({ page, errors }) => {
  await openApp(page);
  const st = () => page.evaluate(() => ({ prov: window.__app.state.province?.name || null, city: window.__app.state.selected?.name || null }));
  const haeundae = await page.evaluate(() => window.__app.cities.find((c) => c.name === "부산 해운대구").id);
  const [x, y] = await at(page, haeundae, 4);
  await page.mouse.click(x, y);
  await expect.poll(st).toEqual({ prov: "부산광역시", city: null });
  await expect(page.locator("#city-panel h2").first()).toContainText("부산");
  await page.mouse.click(x, y);
  await expect.poll(st).toEqual({ prov: null, city: "부산 해운대구" });
  // the 부산 banner, zoomed out: 부산광역시 first, then a second press zooms in to its 자치구
  await page.keyboard.press("Escape");
  await at(page, haeundae, 4);
  const box = await page.evaluate(() => { const b = window.__app.placer.boxes.find((x) => x.kind === "banner" && x.name === "부산"), r = document.querySelector("#map").getBoundingClientRect(); return b && [r.left + (b.box[0] + b.box[2]) / 2, r.top + (b.box[1] + b.box[3]) / 2]; });
  expect(box).toBeTruthy();
  await page.mouse.click(box[0], box[1]);
  await expect.poll(st).toEqual({ prov: "부산광역시", city: null });
  await page.mouse.click(box[0], box[1]);
  await expect.poll(() => page.evaluate(() => window.__app.cam.s / (window.__app.W.R / 2500))).toBeGreaterThan(7);
  // close in, the 자치구 names are on the map: a click opens the 자치구 straight away
  await page.keyboard.press("Escape");
  const [x2, y2] = await at(page, haeundae, 9);
  await page.mouse.click(x2, y2);
  await expect.poll(st).toEqual({ prov: null, city: "부산 해운대구" });
});
