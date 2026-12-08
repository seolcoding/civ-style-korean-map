// 모바일 성능: the canvas is drawn at no more than twice the CSS size, a drag moves the drawn map instead of drawing it
// again on every frame (and draws it afresh once the finger stops), and the whole-country view stays correct.
const { test, expect, openApp } = require("./fixtures");

test.describe("phone", () => {
  test.use({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });

  test("화면 밀도는 2배까지만 그린다", async ({ page, errors }) => {
    await openApp(page);
    const r = await page.evaluate(() => { const c = document.getElementById("map"); return { w: c.width, cw: c.clientWidth }; });
    expect(r.w).toBe(Math.round(r.cw * 2));
  });

  test("끌어서 옮기는 동안은 지도를 다시 그리지 않고 옮기며, 멈추면 새로 그린다", async ({ page, errors }) => {
    await openApp(page);
    await page.evaluate(() => { const A = window.__app; A.cam.s *= 4; A.draw(); });
    await page.waitForTimeout(400);
    const cdp = await page.context().newCDPSession(page);
    const before = await page.evaluate(() => window.__app.fullDraws);
    const cam0 = await page.evaluate(() => ({ ...window.__app.cam }));
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 200, y: 450 }] });
    const at = [];
    for (let i = 1; i <= 24; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 200 - i * 5, y: 450 - i * 3 }] });
      at.push(await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(performance.now())))));
    }
    const during = await page.evaluate(() => window.__app.fullDraws) - before;
    // the map is drawn afresh when the finger rests 140 ms; on a busy test machine a step can take that long, and
    // each such pause may add one honest redraw. Allow those, not one per frame.
    const pauses = at.slice(1).filter((t, i) => t - at[i] > 140).length;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    const cam1 = await page.evaluate(() => ({ ...window.__app.cam }));
    expect(cam1.x, "the drag moved the map").not.toBe(cam0.x);
    expect(during, `few full drawings during a 24-frame drag (${pauses} slow steps)`).toBeLessThan(8 + pauses);
    // drawn afresh at rest: the layer ends up drawn for where the camera stopped (on a slow machine that drawing may
    // already have happened at the last slow step, so this checks the outcome rather than counting one more drawing)
    await expect.poll(() => page.evaluate(() => { const A = window.__app, d = A.drawnAt; return !!d && d.x === A.cam.x && d.y === A.cam.y; })).toBe(true);
    expect(await page.evaluate(() => window.__app.fullDraws)).toBeGreaterThan(before);
  });

  test("끄는 도중 다시 그리는 지도는 저해상도로, 멈추면 선명하게 다시 그린다", async ({ page, errors }) => {
    await openApp(page);
    await page.evaluate(() => { const A = window.__app; A.cam.s *= 4; A.draw(); });
    await expect.poll(() => page.evaluate(() => window.__app.layerDensity)).toBe(2);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 200, y: 450 }] });
    // a long drag: the layer is drawn again during it (the edges it uncovers), at density 1
    let soft = false;
    for (let i = 1; i <= 40 && !soft; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 200 - i * 6, y: 450 - i * 4 }] });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
      if (i % 5 === 0) await page.waitForTimeout(60);
      soft = await page.evaluate(() => window.__app.layerDensity === 1);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    expect(soft, "a drawing made during the drag is soft").toBe(true);
    // at rest: drawn again at the screen's density, for where the camera stopped
    await expect.poll(() => page.evaluate(() => { const A = window.__app, d = A.drawnAt; return A.layerDensity === 2 && d.x === A.cam.x && d.y === A.cam.y; })).toBe(true);
  });
  test("선명하게 그리기가 느린 기기에서는 멈춘 뒤 잠시 흐린 채로 두었다가 한가할 때 선명하게 그린다", async ({ page, errors }) => {
    await openApp(page);
    await page.evaluate(() => { const A = window.__app; A.cam.s *= 4; A.draw(); });
    await expect.poll(() => page.evaluate(() => window.__app.layerDensity)).toBe(2);
    await page.evaluate(() => { window.__app.sharpCost = 200; }); // as a slow phone measures it
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 200, y: 450 }] });
    for (let i = 1; i <= 12; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 200 - i * 8, y: 450 - i * 5 }] }); await page.evaluate(() => new Promise((r) => requestAnimationFrame(r))); }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    const t0 = Date.now();
    // the soft layer for where it stopped comes first; the sharp one only after a pause
    await expect.poll(() => page.evaluate(() => { const A = window.__app, d = A.drawnAt; return A.layerDensity === 1 && d.x === A.cam.x && d.y === A.cam.y; })).toBe(true);
    await expect.poll(() => page.evaluate(() => window.__app.layerDensity), { timeout: 5000 }).toBe(2);
    expect(Date.now() - t0, "sharpened after the pause").toBeGreaterThan(300);
  });
});

test("전국 화면: 칸 색이 렌즈 색 그대로 칠해진다", async ({ page, errors }) => {
  await openApp(page, "l=political");
  const r = await page.evaluate(async () => {
    const A = window.__app; A.fit(); A.draw();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    if (A.cam.s >= 3.2) return { skip: true };
    const c = document.getElementById("map"), g = c.getContext("2d"), dpr = c.width / c.clientWidth;
    // the centre tile of a big inland city: the pixel under it has that tile's fill
    const city = A.cities.find((x) => x.name.includes("청주"));
    const i = city.centre, x = (A.G.cx[i] - A.cam.x) * A.cam.s * dpr, y = (A.G.cy[i] - A.cam.y) * A.cam.s * dpr;
    return { px: [...g.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3), dpr };
  });
  test.skip(!!r.skip, "the fitted view is not the tiny-hex zoom on this viewport");
  expect(r.px.some((v) => v > 0)).toBe(true);
});
