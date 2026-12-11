// Step 1 of the intro video: record the live site (https://kankan.seolcoding.com) on a phone-shaped screen,
// 540x960 at 2x = 1080x1920, through the Chrome DevTools screencast (sharper than Playwright's own video).
//   node tools/intro/record.mjs          → tools/intro/.work/clips/<clip>/f00001.jpg … + meta.json
// Each clip keeps the arrival time of every frame and named marks (when a tap or a key happened), so build.mjs can
// cut and time captions and sounds to what happened on screen. Read-only on the site: taps, typing, one 도우미 question.
import fs from "fs";
import path from "path";
import { chromium, newPage, open, settle, southKorea, ROOT } from "./lib.mjs";

const WORK = path.join(ROOT, "tools", "intro", ".work");
const CLIPS = path.join(WORK, "clips");
const PHONE = { viewport: { width: 540, height: 960 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

async function record(page, name, fn) {
  const dir = path.join(CLIPS, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const frames = [], marks = {};
  let t0 = 0, n = 0;
  cdp.on("Page.screencastFrame", ({ data, sessionId }) => {
    const t = (Date.now() - t0) / 1000, file = `f${String(++n).padStart(5, "0")}.jpg`;
    fs.writeFileSync(path.join(dir, file), Buffer.from(data, "base64"));
    frames.push({ file, t });
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  t0 = Date.now();
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1080, maxHeight: 1920, everyNthFrame: 1 });
  const mark = (k) => { marks[k] = (Date.now() - t0) / 1000; };
  await fn(mark);
  const end = (Date.now() - t0) / 1000;
  await cdp.send("Page.stopScreencast");
  await settle(page, 300);
  await cdp.detach();
  fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify({ end, marks, frames }, null, 1));
  console.log(`${name}: ${frames.length} frames, ${end.toFixed(1)} s, marks ${JSON.stringify(marks)}`);
}

const lensTap = async (page, id) => {
  await page.evaluate((id) => document.querySelector(`#lens-dock .lens-btn[data-id="${id}"]`).scrollIntoView({ inline: "center", block: "nearest" }), id);
  await page.locator(`#lens-dock .lens-btn[data-id="${id}"]`).first().tap();
};
// a slow push-in on the map (only the view moves; the same as a slow pinch)
const pushIn = (page, ms, k) => page.evaluate(([ms, k]) => new Promise((done) => {
  const a = window.__app, m = document.getElementById("map"), s0 = a.cam.s, cx = a.cam.x + m.clientWidth / s0 / 2, cy = a.cam.y + m.clientHeight / s0 / 2, t0 = performance.now();
  const step = (now) => {
    const e = Math.min(1, (now - t0) / ms);
    a.cam.s = s0 * k ** e; a.cam.x = cx - m.clientWidth / a.cam.s / 2; a.cam.y = cy - m.clientHeight / a.cam.s / 2; a.draw();
    if (e < 1) requestAnimationFrame(step); else done();
  };
  requestAnimationFrame(step);
}), [ms, k]);

{
  const browser = await chromium.launch();
  const page = await newPage(browser, PHONE);
  try {
    await open(page);

    // 0. hook: the whole country, slowly pushing in
    await southKorea(page, 1.45, 0.02);
    await settle(page, 1200);
    await record(page, "hook", async (mark) => { mark("start"); await pushIn(page, 3600, 1.35); await settle(page, 200); });

    // 1. 우리 동네 찾기
    await record(page, "search", async (mark) => {
      await settle(page, 300);
      await page.locator("#search").tap();
      await settle(page, 400);
      mark("type");
      for (const ch of "해운대구") { await page.keyboard.type(ch); mark("key" + ch); await settle(page, 170); }
      await settle(page, 600);
      mark("pick");
      await page.locator("#search-results li").first().tap();
      await settle(page, 1200);
      mark("panel");
      await settle(page, 2600);
      mark("similar");
      await page.locator("#city-panel button", { hasText: /^닮은 도시$/ }).first().tap();
      await settle(page, 2600);
    });

    // 2. 주제 바꾸기
    await page.keyboard.press("Escape");
    await settle(page, 800);
    await southKorea(page, 1.45, 0.06);
    await settle(page, 1000);
    await record(page, "topics", async (mark) => {
      await settle(page, 300);
      for (const id of ["tfr", "housing", "x_chicken_per10k", "x_er_km"]) { mark(id); await lensTap(page, id); await settle(page, 1700); }
    });

    // 3. 시간 여행
    await lensTap(page, "t_density");
    await settle(page, 1500);
    const range = page.locator("#timebar input[type=range]");
    const [min, max] = [+(await range.getAttribute("min")), +(await range.getAttribute("max"))];
    const setYear = (v) => range.evaluate((r, v) => { r.value = v; r.dispatchEvent(new Event("input")); }, v);
    await setYear(min);
    await southKorea(page, 1.45, 0.06);
    await settle(page, 1200);
    await record(page, "time", async (mark) => {
      await settle(page, 400);
      mark("play");
      for (let v = min; v <= max; v++) { await setYear(v); mark("y" + v); await settle(page, 230); }
      await settle(page, 500);
      mark("change");
      await page.locator("#tb-change").tap();
      await settle(page, 2200);
    });
    await page.locator("#tb-change").tap();

    // 4. 학년 지도와 도우미 (5학년)
    await page.locator("#btn-more").tap();
    await settle(page, 600);
    await page.locator("text=학년별 지도").first().tap();
    const d = page.locator("#profile-dialog");
    await d.waitFor({ state: "visible" });
    await d.locator('label.chip:has(input[name="role"][value="student"])').click();
    await d.locator('label.chip:has(input[name="grade"][value="5"])').click();
    await d.locator(".pf-save").click();
    await settle(page, 1200);
    await southKorea(page, 1.45, 0.06);
    const unit = page.locator('#lens-dock .unit[data-unit="g5-climate"]');
    await record(page, "grade", async (mark) => {
      await settle(page, 300);
      mark("sheet");
      await page.locator("#lens-dock .dock-handle").tap();
      await settle(page, 1300);
      mark("unit");
      await unit.locator(".unit-btn").click();
      await settle(page, 2000);
      mark("sheet2");
      await page.locator("#lens-dock .dock-handle").tap();
      await settle(page, 1400);
      mark("ask");
      await unit.locator(".unit-ask").first().click();
      await settle(page, 1500);
    });
    let ok = false;
    for (let tries = 0; tries < 3 && !ok; tries++) {
      if (tries) { // ask again
        await page.keyboard.press("Escape"); await settle(page, 800);
        await page.locator("#lens-dock .dock-handle").tap(); await settle(page, 1000);
        await unit.locator(".unit-ask").first().click();
      }
      await page.waitForFunction(() => { const m = [...document.querySelectorAll("#chat-dialog .ch-msg.bot")].at(-1); return m && !m.classList.contains("wait"); }, null, { timeout: 60_000 });
      const answer = await page.locator("#chat-dialog .ch-msg.bot").last().innerText();
      ok = !answer.includes("**");
      console.log(`도우미 try ${tries + 1}: ${ok ? "ok" : "has **"} · ${answer.replace(/\s+/g, " ").slice(0, 120)}`);
    }
    await page.evaluate(() => { const l = document.querySelector("#chat-dialog .ch-log, #chat-dialog ol, #chat-dialog ul"); if (l) l.scrollTop = 0; });
    await record(page, "helper", async (mark) => { mark("answer"); await settle(page, 3600); });
    fs.writeFileSync(path.join(CLIPS, "helper", "ok.txt"), String(ok));

    // 5. 틀어 두기 · 이야기 (치킨집이 많은 동네)
    await page.keyboard.press("Escape");
    await settle(page, 800);
    // the topic sheet is still open under the closed 도우미; picking the topic already on screen closes it
    if (await page.locator('#lens-dock .lens-btn[data-id="temp"]').isVisible() && await unit.locator(".unit-ask").first().isVisible()) {
      await page.locator('#lens-dock .lens-btn[data-id="temp"]').first().tap();
      await settle(page, 1000);
    }
    await southKorea(page, 1.45, 0.06);
    await settle(page, 800);
    await record(page, "tour", async (mark) => {
      await settle(page, 300);
      mark("menu");
      await page.locator("#btn-tour").tap();
      await settle(page, 1100);
      mark("story");
      await page.locator('#tour-menu [data-tour="story:chicken"]').tap();
      await settle(page, 2400);
      mark("next");
      await page.locator('#tour [data-tr="next"]').tap();
      await page.waitForFunction(() => window.__app.cityView?.on, null, { timeout: 20_000 }).catch(() => {});
      mark("city");
      await settle(page, 3600);
    });
    await page.keyboard.press("Escape");

  } finally { await browser.close(); }
}
