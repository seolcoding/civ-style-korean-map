const { test, expect, openApp, badTokens } = require("./fixtures");

// which card is the right one, read from the same METRICS the game uses
const answerOf = (page) => page.evaluate(async () => {
  const { METRICS } = await import("/js/quiz.js");
  const d = document.getElementById("quiz-dialog"), m = METRICS.find((x) => x[0] === d.dataset.metric);
  const ids = [...d.querySelectorAll(".qz-card")].map((b) => b.dataset.city);
  const v = ids.map((id) => m[2](window.__app.cities.find((c) => String(c.id) === id)));
  return { right: v[0] > v[1] ? 0 : 1, wrong: v[0] > v[1] ? 1 : 0 };
});

test("맞히기: a right pick grows the streak, a wrong one ends it and offers a restart", async ({ page, errors }) => {
  await openApp(page);
  await page.click("#btn-quiz");
  const d = page.locator("#quiz-dialog");
  await expect(d).toBeVisible();
  await expect(d.locator(".qz-card")).toHaveCount(2);
  for (let k = 1; k <= 3; k++) {
    const { right } = await answerOf(page);
    await d.locator(".qz-card").nth(right).click();
    await expect(d.locator(".qz-res.ok")).toBeVisible();
    await expect(d.locator(".qz-score b")).toHaveText(String(k));
    await expect(d.locator(".qz-card .qz-val").nth(0)).not.toBeEmpty();
    expect(badTokens(await d.innerText())).toEqual([]);
    await d.locator("[data-next]").click();
  }
  const { wrong } = await answerOf(page);
  await d.locator(".qz-card").nth(wrong).click();
  await expect(d.locator(".qz-res.no")).toContainText("3문제");
  await expect(d.locator(".qz-score b")).toHaveText("0");
  await expect(d.locator(".qz-score .muted")).toHaveText("최고 3");
  await d.locator("[data-again]").click();
  await expect(d.locator(".qz-card[aria-disabled]")).toHaveCount(0);
});

test("맞히기: arrow keys pick a side, and 지도에서 보기 flies to the answer", async ({ page, errors }) => {
  await openApp(page);
  await page.click("#btn-quiz");
  const d = page.locator("#quiz-dialog");
  const { right } = await answerOf(page);
  await page.keyboard.press(right === 0 ? "ArrowLeft" : "ArrowRight");
  await expect(d.locator(".qz-res.ok")).toBeVisible();
  const id = await d.locator("[data-look]").getAttribute("data-look");
  await d.locator("[data-look]").click();
  await expect(d).toBeHidden();
  await expect.poll(() => page.evaluate(() => String(window.__app.state?.selected?.id ?? ""))).toBe(id);
});

test("맞히기: every round has two different cities and a clear answer", async ({ page, errors }) => {
  await openApp(page);
  const bad = await page.evaluate(async () => {
    const { makeRound } = await import("/js/quiz.js");
    const out = [];
    for (let k = 0; k < 400; k++) {
      const r = makeRound(window.__app.cities, k % 15);
      const va = r && r.metric[2](r.a), vb = r && r.metric[2](r.b);
      if (!r || r.a === r.b || va === vb || r.answer !== (va > vb ? r.a : r.b)) out.push(k);
    }
    return out;
  });
  expect(bad).toEqual([]);
});

test("a shared #quiz link opens the game", async ({ page, errors }) => {
  await openApp(page, "quiz");
  await expect(page.locator("#quiz-dialog")).toBeVisible();
});
