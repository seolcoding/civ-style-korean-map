// Screenshots for the intro kit (docs/launch/intro-kit.md), taken from the live site https://kankan.seolcoding.com.
//   node tools/intro/shoot.mjs                 every feature, desktop (1600x900) and mobile (390 wide, 2x)
//   node tools/intro/shoot.mjs search mobile   one feature, one size (features: search topics time grade tour)
// Output: docs/media/intro/<nn>-<feature>-<what>-<desktop|mobile>.png. Read-only on the site: it only clicks, types
// and asks the 도우미 one question per size (the answer is retried if it shows raw ** marks, and skipped if it keeps them).
import fs from "fs";
import path from "path";
import { chromium, newPage, open, settle, southKorea as whole, DESKTOP, MOBILE, OUT } from "./lib.mjs";

const [onlyFeature, onlySize] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const shot = async (page, name, size) => { const f = path.join(OUT, `${name}-${size}.png`); await page.screenshot({ path: f }); console.log("  " + path.relative(process.cwd(), f)); };
const mobile = (size) => size === "mobile";
const tap = (page, sel, size) => (mobile(size) ? page.locator(sel).first().tap() : page.locator(sel).first().click());

// the topic list: on a phone it is a bar along the bottom that opens as a sheet from the 주제 handle
async function pickLens(page, id, size) {
  if (mobile(size)) await page.evaluate((id) => document.querySelector(`#lens-dock .lens-btn[data-id="${id}"]`).scrollIntoView({ inline: "center", block: "nearest" }), id);
  await tap(page, `#lens-dock .lens-btn[data-id="${id}"]`, size);
  await settle(page, 2200);
}

async function cityTab(page, label) {
  await page.locator("#city-panel button", { hasText: new RegExp(`^${label}$`) }).first().click();
  await settle(page, 1200);
}

const FEATURES = {
  // 1. 우리 동네 찾기: 해운대구 → 도시 패널 (순위, 닮은 도시, 인구 피라미드)
  async search(page, size) {
    await open(page);
    await tap(page, "#search", size);
    await page.keyboard.type("해운대구", { delay: 60 });
    await settle(page, 900);
    if (mobile(size)) await shot(page, "01-search-typing", size);
    await tap(page, "#search-results li", size);
    await settle(page, 3000);
    await shot(page, "01-search-city", size);
    await cityTab(page, "닮은 도시");
    await shot(page, "01-search-similar", size);
    await cityTab(page, "연령");
    await shot(page, "01-search-pyramid", size);
  },
  // 2. 주제 바꾸기: 전국 지도에서 출산율, 아파트값, 치킨집, 응급실 거리
  async topics(page, size) {
    await open(page);
    await whole(page);
    for (const [id, name] of [["tfr", "births"], ["housing", "apartment"], ["x_chicken_per10k", "chicken"], ["x_er_km", "er"]]) {
      await pickLens(page, id, size);
      await whole(page);
      await settle(page, 1200);
      await shot(page, `02-topics-${name}`, size);
    }
    if (mobile(size)) { // the sheet with the whole list
      await tap(page, "#lens-dock .dock-handle", size);
      await settle(page, 1200);
      await shot(page, "02-topics-list", size);
    }
  },
  // 3. 시간 여행: 시간 여행 > 인구밀도, 연도 슬라이더, 변화 켜기
  async time(page, size) {
    await open(page);
    await whole(page);
    await pickLens(page, "t_density", size);
    const range = page.locator("#timebar input[type=range]");
    const min = await range.getAttribute("min");
    await range.evaluate((r, v) => { r.value = v; r.dispatchEvent(new Event("input")); }, min);
    await whole(page);
    await settle(page, 1500);
    await shot(page, "03-time-2008", size);
    const max = await range.getAttribute("max");
    await range.evaluate((r, v) => { r.value = v; r.dispatchEvent(new Event("input")); }, max);
    await settle(page, 1500);
    await tap(page, "#tb-change", size);
    await settle(page, 1800);
    await shot(page, "03-time-change", size);
  },
  // 4. 학년 지도와 도우미: 5학년 → 교과서 단원, 단원의 질문을 도우미에게
  async grade(page, size) {
    await open(page);
    await whole(page);
    if (mobile(size)) { await tap(page, "#btn-more", size); await settle(page, 600); await page.locator("text=학년별 지도").first().tap(); }
    else await page.click("#btn-grade");
    const d = page.locator("#profile-dialog");
    await d.waitFor({ state: "visible" });
    await d.locator('label.chip:has(input[name="role"][value="student"])').click();
    await d.locator('label.chip:has(input[name="grade"][value="5"])').click();
    await settle(page, 500);
    await shot(page, "04-grade-pick", size);
    await d.locator(".pf-save").click();
    await settle(page, 1200);
    if (mobile(size)) { await tap(page, "#lens-dock .dock-handle", size); await settle(page, 1000); }
    const unit = page.locator('#lens-dock .unit[data-unit="g5-climate"]');
    // on a phone the sheet closes once a topic is picked; open it again to show the unit
    const sheet = async () => { if (mobile(size) && !(await unit.locator(".unit-ask").first().isVisible())) { await tap(page, "#lens-dock .dock-handle", size); await settle(page, 1000); } };
    await unit.locator(".unit-btn").click();
    await settle(page, 2500);
    if (mobile(size)) await sheet(); else { await whole(page); await settle(page, 800); }
    await shot(page, "04-grade-unit", size);
    // ask the unit's first question; the answer takes about 15 s
    for (let tries = 0; tries < 3; tries++) {
      if (tries) { await page.keyboard.press("Escape"); await settle(page, 800); await sheet(); }
      await unit.locator(".unit-ask").first().click();
      const dlg = page.locator("#chat-dialog");
      await dlg.waitFor({ state: "visible" });
      await page.waitForFunction(() => { const m = [...document.querySelectorAll("#chat-dialog .ch-msg.bot")].at(-1); return m && !m.classList.contains("wait"); }, null, { timeout: 60_000 });
      await settle(page, 800);
      const answer = await dlg.locator(".ch-msg.bot").last().innerText();
      console.log(`  도우미 (${size}, try ${tries + 1}): ${answer.replace(/s+/g, " ").slice(0, 160)}`);
      if (!answer.includes("**")) { await shot(page, "04-grade-helper", size); return; }
    }
    console.log(`  도우미 answers kept showing ** (${size}): 04-grade-helper-${size}.png not taken`);
  },
  // 5. 장면과 틀어 두기: 장면 목록, 드라이브, 이야기(치킨집이 많은 동네)
  async tour(page, size) {
    await open(page);
    await whole(page);
    await tap(page, "#btn-scenes", size);
    await settle(page, 1500);
    await shot(page, "05-scenes-list", size);
    await page.keyboard.press("Escape");
    await settle(page, 500);
    await tap(page, "#btn-tour", size);
    await settle(page, 900);
    await shot(page, "05-tour-menu", size);
    await page.click('#tour-menu [data-tour="story:chicken"]');
    await page.locator("#tour").waitFor({ state: "visible" });
    await page.evaluate(() => window.__app.tour.pause?.());
    await settle(page, 2500);
    await page.evaluate(() => window.__app.tour.next());
    await page.waitForFunction(() => window.__app.cityView?.on, null, { timeout: 20_000 }).catch(() => {});
    await settle(page, 4000);
    await shot(page, "05-tour-story", size);
    await page.keyboard.press("Escape");
    await settle(page, 800);
    await page.evaluate(async () => (await window.__app.getTour()).start("drive"));
    await settle(page, 6000);
    await shot(page, "05-tour-drive", size);
    await page.keyboard.press("Escape");
  },
};

const browser = await chromium.launch();
try {
  for (const [name, fn] of Object.entries(FEATURES)) {
    if (onlyFeature && onlyFeature !== name) continue;
    for (const [size, opts] of [["desktop", DESKTOP], ["mobile", MOBILE]]) {
      if (onlySize && onlySize !== size) continue;
      console.log(`${name} · ${size}`);
      const page = await newPage(browser, opts);
      const errs = [];
      page.on("pageerror", (e) => errs.push(e.message));
      try { await fn(page, size); } catch (e) { console.log(`  FAILED: ${e.message.split("\n")[0]}`); await page.screenshot({ path: path.join(OUT, `_failed-${name}-${size}.png`) }).catch(() => {}); }
      if (errs.length) console.log("  page errors: " + errs.join(" / "));
      await page.context().close();
    }
  }
} finally { await browser.close(); }
