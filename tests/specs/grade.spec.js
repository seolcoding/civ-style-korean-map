const { test, expect, openApp, badTokens } = require("./fixtures");

test("학년 데이터: every unit names known lenses and standards of its own grade band", async ({ page, errors }) => {
  await openApp(page);
  const bad = await page.evaluate(async () => {
    const C = await (await fetch("data/curriculum.json")).json();
    const ids = new Set(window.__app.lenses.map((l) => l.id));
    const band = { 1: "1-2", 2: "1-2", 3: "3-4", 4: "3-4", 5: "5-6", 6: "5-6", m: "중", h: "고" };
    const out = [];
    for (const g of ["1", "2", "3", "4", "5", "6", "m", "h"]) {
      if (!C.grades[g]?.units?.length) out.push(`no units for ${g}`);
      for (const u of C.grades[g]?.units || []) {
        for (const id of u.lenses) if (!id.startsWith("flow:") && !ids.has(id)) out.push(`${u.id}: lens ${id}`);
        for (const s of u.standards) if (C.standards[s]?.band !== band[g]) out.push(`${u.id}: ${s}`);
      }
    }
    return out;
  });
  expect(bad).toEqual([]);
});

test("학년 지도: picking 5학년 narrows the dock to that grade's lenses and lists its units", async ({ page, errors }) => {
  await openApp(page);
  await page.click("#btn-grade");
  const d = page.locator("#profile-dialog");
  await expect(d).toBeVisible();
  await d.locator('label.chip:has(input[name="role"][value="student"])').click();
  await d.locator('label.chip:has(input[name="grade"][value="5"])').click();
  await d.locator('label.chip:has(input[name="interest"][value="nature"])').click();
  await d.locator(".pf-save").click();
  await expect(d).toBeHidden();
  await expect(page.locator("#btn-grade")).toContainText("5학년 지도");
  const dock = page.locator("#lens-dock");
  await expect(dock.locator('.dock-group[data-group="교과서"] .unit')).toHaveCount(4);
  await expect(dock.locator('.lens-btn[data-id="temp"]')).toBeVisible();
  await expect(dock.locator('.lens-btn[data-id="x_chicken_per10k"]')).toBeHidden();
  await expect(dock.locator('.lens-btn[data-id="housing"]')).toBeHidden();
  // a unit opens to show its words and switches to its first lens
  await dock.locator('.unit[data-unit="g5-climate"] .unit-btn').click();
  await expect(dock.locator('.unit[data-unit="g5-climate"] .unit-body')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__app.state.lens)).toBe("temp");
  await dock.locator('.unit[data-unit="g5-climate"] .unit-lens[data-lens="precip"]').click();
  await expect.poll(() => page.evaluate(() => window.__app.state.lens)).toBe("precip");
  expect(badTokens(await dock.innerText())).toEqual([]);
  // the profile is kept for the next visit, and 전체 지도 brings every lens back
  await page.reload();
  await page.waitForFunction(() => window.__app && !document.getElementById("loading"));
  await page.waitForLoadState("networkidle");
  await expect(page.locator("#btn-grade")).toContainText("5학년 지도");
  await page.click("#btn-grade");
  await d.locator('label.chip:has(input[name="grade"][value=""])').click();
  await d.locator(".pf-save").click();
  await expect(dock.locator('.dock-group[data-group="교과서"]')).toHaveCount(0);
  await expect(dock.locator('.lens-btn[data-id="housing"]')).toBeVisible();
});

test("학년 지도: a #g= link opens that grade, and teachers see the 성취기준 codes", async ({ page, errors }) => {
  await page.addInitScript(() => localStorage.setItem("kankan.profile", JSON.stringify({ role: "teacher" })));
  await openApp(page, "g=3");
  await expect(page.locator("#btn-grade")).toContainText("3학년 지도");
  const unit = page.locator('#lens-dock .unit[data-unit="g3-map"]');
  await unit.locator(".unit-btn").click();
  await expect(unit.locator(".unit-std")).toContainText("[4사05-01]");
});

test("학년 지도: 중학교와 고등학교는 하나로 묶여 있고, #g=h 링크로 열린다", async ({ page, errors }) => {
  await page.addInitScript(() => localStorage.setItem("kankan.profile", JSON.stringify({ role: "teacher" })));
  await openApp(page, "g=h");
  await expect(page.locator("#btn-grade")).toContainText("고등학교 지도");
  const unit = page.locator('#lens-dock .unit[data-unit="h-balance"]');
  await expect(unit.locator(".unit-sub")).toContainText("한국지리 탐구");
  await unit.locator(".unit-btn").click();
  await expect(unit.locator(".unit-std")).toContainText("[12한탐03-04]");
  await expect.poll(() => page.evaluate(() => window.__app.state.lens)).toBe("extinction");
  // the sheet offers 중학교 as one choice (no 1·2·3학년 split) and switches to it
  await page.click("#btn-grade");
  const d = page.locator("#profile-dialog");
  await expect(d.locator('input[name="grade"]')).toHaveCount(9);
  await d.locator('label.chip:has(input[name="grade"][value="m"])').click();
  await expect(d.locator(".pf-sub")).toContainText("중학교");
  await d.locator(".pf-save").click();
  await expect(page.locator("#btn-grade")).toContainText("중학교 지도");
  await expect(page.locator('#lens-dock .dock-group[data-group="교과서"] .unit')).toHaveCount(10);
  expect(badTokens(await page.locator("#lens-dock").innerText())).toEqual([]);
});

test("지도 도우미: without an endpoint it opens with questions to explore, and asks nothing of the network", async ({ page, errors }) => {
  await page.route("**/site.json", async (route) => { const r = await route.fetch(); const j = await r.json(); route.fulfill({ json: { ...j, chat_endpoint: "" } }); });
  const calls = [];
  page.on("request", (r) => { if (r.url().includes("/api/chat")) calls.push(r.url()); });
  await page.addInitScript(() => localStorage.setItem("kankan.profile", JSON.stringify({ grade: 4 })));
  await openApp(page);
  await page.click("#btn-chat");
  const d = page.locator("#chat-dialog");
  await expect(d).toBeVisible();
  await expect(d.locator(".ch-who")).toContainText("4학년");
  await expect(d.locator(".ch-form")).toBeHidden();
  await d.locator(".ch-sugg .unit-ask").first().click();
  await expect(d.locator(".ch-msg.bot.off")).toBeVisible();
  expect(calls).toEqual([]);
});

test("지도 도우미: with an endpoint it sends the grade, the screen and the question, and shows the answer", async ({ page, errors }) => {
  let sent = null;
  await page.route("**/site.json", async (route) => { const r = await route.fetch(); const j = await r.json(); route.fulfill({ json: { ...j, chat_endpoint: "/api/chat" } }); });
  await page.route("**/api/chat", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { ready: true, provider: "grok" } });
    sent = route.request().postDataJSON(); route.fulfill({ json: { answer: "서울은 한강을 끼고 있어요.", provider: "grok" } });
  });
  await page.addInitScript(() => localStorage.setItem("kankan.profile", JSON.stringify({ grade: 6 })));
  await openApp(page, "density");
  await page.click("#btn-chat");
  const d = page.locator("#chat-dialog");
  await d.locator("#ch-input").fill("서울은 왜 사람이 많아요?");
  await d.locator(".ch-send").click();
  await expect(d.locator(".ch-msg.bot").last()).toHaveText("서울은 한강을 끼고 있어요.");
  expect(sent.grade).toBe("6");
  expect(sent.context).toContain("인구밀도");
  expect(sent.messages.at(-1)).toEqual({ role: "user", content: "서울은 왜 사람이 많아요?" });
  await expect(d.locator(".ch-note")).toContainText("Grok");
});

test("지도 도우미: when the server has no API key yet, the sheet stays in explore-by-hand mode", async ({ page, errors }) => {
  const posts = [];
  await page.route("**/site.json", async (route) => { const r = await route.fetch(); const j = await r.json(); route.fulfill({ json: { ...j, chat_endpoint: "/api/chat" } }); });
  await page.route("**/api/chat", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { ready: false, provider: null } });
    posts.push(1); route.fulfill({ status: 503, json: { error: "not_configured" } });
  });
  await openApp(page);
  await page.click("#btn-chat");
  const d = page.locator("#chat-dialog");
  await expect(d.locator(".ch-who")).toContainText("준비 중");
  await expect(d.locator(".ch-form")).toBeHidden();
  expect(posts).toEqual([]);
});
