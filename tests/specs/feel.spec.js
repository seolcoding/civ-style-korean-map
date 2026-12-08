// 손맛 (feel.js): small physical answers from the map at the end of a gesture
const { test, expect, openApp } = require("./fixtures");

// counts the bumps the map gives (feel.js fires "zoomlimit" on #stage with each)
const watchBumps = (page) => page.evaluate(() => { window.__bumps = []; document.getElementById("stage").addEventListener("zoomlimit", (e) => window.__bumps.push(e.detail.dir)); });
const bumps = (page) => page.evaluate(() => window.__bumps);
// the camera's scale once it has stopped gliding (a wheel notch eases over a few frames)
const settled = async (page) => { let a = -1, b = await page.evaluate(() => window.__app.cam.s); while (a !== b) { a = b; await page.waitForTimeout(80); b = await page.evaluate(() => window.__app.cam.s); } return b; };

test("확대 한계: 끝까지 확대한 뒤 더 굴리면 지도가 살짝 흔들리고(한 번), 축소 끝도 마찬가지", async ({ page, errors }) => {
  await openApp(page);
  await watchBumps(page);
  await page.mouse.move(700, 450);
  // on the way in nothing; at the end (60) one more push bumps the map
  for (let i = 0; i < 30 && (await settled(page)) < 59.99; i++) await page.mouse.wheel(0, -400);
  expect(await page.evaluate(() => window.__app.cam.s)).toBeCloseTo(60, 3);
  await page.waitForTimeout(500);
  expect(await bumps(page)).toEqual([]);
  await page.mouse.wheel(0, -200);
  await expect.poll(() => bumps(page)).toEqual(["in"]);
  await expect(page.locator("#stage")).toHaveClass(/bump-in/);
  // more ticks in the same push do not pile up
  await page.mouse.wheel(0, -200);
  expect(await bumps(page)).toEqual(["in"]);
  await expect(page.locator("#stage")).not.toHaveClass(/bump-in/, { timeout: 2000 });
  // all the way out: the whole map on screen, then a step back
  await page.waitForTimeout(700);
  for (let i = 0; i < 40; i++) await page.mouse.wheel(0, 600);
  await expect.poll(() => bumps(page)).toEqual(["in", "out"]);
});

test("확대 한계: 움직임 줄이기 설정이면 흔들지 않는다", async ({ page, errors }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openApp(page);
  await watchBumps(page);
  await page.mouse.move(700, 450);
  for (let i = 0; i < 30; i++) await page.mouse.wheel(0, -400);
  await expect.poll(() => bumps(page)).toEqual(["in"]);
  await expect(page.locator("#stage")).not.toHaveClass(/bump-in/);
});

test("확대 한계: 지도 최대 확대에 처음 닿으면 도시 뷰로 더 가까이 볼 수 있다고 한 번만 알려 준다", async ({ page, errors }) => {
  await openApp(page);
  await page.mouse.move(700, 450);
  for (let i = 0; i < 30; i++) await page.mouse.wheel(0, -400);
  await expect(page.locator("#toast")).toHaveText(/두 번 클릭해 도시 뷰/);
  // once per browser
  await page.evaluate(() => { document.getElementById("toast").hidden = true; });
  await page.waitForTimeout(600);
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(300);
  await expect(page.locator("#toast")).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("kan.hint.cityview-zoom"))).toBe("1");
});

test("지도 끝: 끝을 넘어 끌면 고무줄처럼 조금만 따라오다가, 놓으면 제자리로 돌아온다", async ({ page, errors }) => {
  await openApp(page);
  // all the way out: the drawn world just fills the screen, so any drag runs into its edge
  await page.mouse.move(700, 450);
  for (let i = 0; i < 40; i++) await page.mouse.wheel(0, 600);
  await page.waitForTimeout(500);
  const cam0 = await page.evaluate(() => ({ ...window.__app.cam }));
  await page.mouse.move(700, 450); await page.mouse.down();
  for (let k = 1; k <= 10; k++) await page.mouse.move(700 + k * 40, 450);
  const mid = await page.evaluate(() => ({ cls: document.getElementById("stage").className, x: parseFloat(getComputedStyle(document.getElementById("stage")).getPropertyValue("--rb-x")), cam: { ...window.__app.cam } }));
  expect(mid.cls).toMatch(/rubber/);
  expect(mid.x).toBeGreaterThan(10);
  expect(mid.x).toBeLessThan(70); // much less than the 400 px the mouse went
  expect(mid.cam.x).toBeCloseTo(cam0.x, 3); // the camera itself stays at the edge
  await page.mouse.up();
  await expect(page.locator("#stage")).not.toHaveClass(/rubber/, { timeout: 2000 });
});

test("관성: 빠르게 밀고 놓으면 조금 더 미끄러지다 멈추고, 멈췄다 놓으면 그 자리", async ({ page, errors }) => {
  await openApp(page);
  const camX = () => page.evaluate(() => window.__app.cam.x);
  // a quick flick to the left: the map keeps sliding left (the camera east) after the button is up. The pointer events
  // are sent from the page, a few ms apart.
  const flick = (hold) => page.evaluate(async (hold) => {
    // (a spin, not a timer: on a busy machine a timer can come back far later than asked, and turn the flick into a hold)
    const c = document.getElementById("map"), r = c.getBoundingClientRect(), wait = async (ms) => { const t = performance.now() + ms; while (performance.now() < t); };
    const ev = (type, x) => c.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: "mouse", isPrimary: true, clientX: r.left + x, clientY: r.top + 400, buttons: type === "pointerup" ? 0 : 1, bubbles: true }));
    ev("pointerdown", 900);
    for (let k = 1; k <= 6; k++) { await wait(10); ev("pointermove", 900 - k * 30); }
    if (hold) await wait(200);
    ev("pointerup", 720);
    return window.__app.cam.x;
  }, hold);
  const up = await flick(false);
  await page.waitForTimeout(400);
  const later = await camX();
  expect(later).toBeGreaterThan(up + 0.5);
  // and it comes to rest
  let prev = NaN;
  await expect.poll(async () => { const x = await camX(), still = x === prev; prev = x; await page.waitForTimeout(250); return still; }, { timeout: 15_000 }).toBe(true);
  // held still before letting go: no slide
  const held = await flick(true);
  await page.waitForTimeout(300);
  expect(await camX()).toBe(held);
});

test("부드러운 확대: 휠 한 칸·+ 키는 한 번에 뛰지 않고 짧게 미끄러지듯 확대된다 (트랙패드는 그대로)", async ({ page, errors }) => {
  await openApp(page);
  await page.mouse.move(700, 450);
  const s0 = await page.evaluate(() => window.__app.cam.s);
  // the scales the camera passes through in the frames after one notch
  const seen = await page.evaluate(async () => {
    const out = [], c = document.getElementById("map"), r = c.getBoundingClientRect();
    c.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, clientX: r.left + 600, clientY: r.top + 400, bubbles: true, cancelable: true }));
    out.push(window.__app.cam.s);
    for (let i = 0; i < 20; i++) { await new Promise((ok) => requestAnimationFrame(ok)); out.push(window.__app.cam.s); }
    return out;
  });
  expect(seen[0]).toBe(s0); // not at once
  const end = seen[seen.length - 1];
  expect(end).toBeCloseTo(s0 * Math.exp(0.15), 3);
  expect(seen.filter((v) => v > s0 + 1e-6 && v < end - 1e-6).length).toBeGreaterThan(0); // in between for a frame or more
  // a trackpad's small delta moves at once
  const tp = await page.evaluate(() => {
    const c = document.getElementById("map"), r = c.getBoundingClientRect(), before = window.__app.cam.s;
    c.dispatchEvent(new WheelEvent("wheel", { deltaY: -12.5, clientX: r.left + 600, clientY: r.top + 400, bubbles: true, cancelable: true }));
    return [before, window.__app.cam.s];
  });
  expect(tp[1]).toBeGreaterThan(tp[0]);
  // the + key glides too
  await page.locator("#map").focus();
  const k0 = await page.evaluate(() => window.__app.cam.s);
  await page.keyboard.press("+");
  await expect.poll(() => page.evaluate(() => window.__app.cam.s)).toBeCloseTo(k0 * 1.3, 3);
});

test("미니맵: 누르면 그곳으로 부드럽게 옮겨 가고, 끌면 보는 곳이 포인터를 따라간다", async ({ page, errors }) => {
  await openApp(page);
  const mm = page.locator("#minimap"), b = await mm.boundingBox();
  const centre = () => page.evaluate(() => { const a = window.__app, c = a.cam, r = document.getElementById("map").getBoundingClientRect(); return [c.x + r.width / c.s / 2, c.y + r.height / c.s / 2]; });
  const c0 = await centre();
  // a click: not a jump, a short glide
  await page.mouse.click(b.x + b.width * 0.3, b.y + b.height * 0.3);
  const right = await centre();
  await expect.poll(async () => (await centre())[0]).not.toBeCloseTo(right[0], 2);
  await page.waitForTimeout(400);
  const c1 = await centre();
  expect(c1[0]).toBeLessThan(c0[0]); // went north-west
  // a drag: the view follows the pointer
  await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.3); await page.mouse.down();
  const seen = [];
  for (let k = 1; k <= 5; k++) { await page.mouse.move(b.x + b.width * (0.3 + k * 0.08), b.y + b.height * 0.3); seen.push((await centre())[0]); }
  await page.mouse.up();
  for (let k = 1; k < seen.length; k++) expect(seen[k]).toBeGreaterThan(seen[k - 1]);
  await expect(mm).not.toHaveClass(/dragging/);
});
