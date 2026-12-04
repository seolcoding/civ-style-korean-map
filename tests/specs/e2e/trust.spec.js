// Trust features: 정보 dialog (attribution, disclaimer, report, corrections) and self-explaining legends.
const { test, expect, openApp, badTokens } = require("../fixtures");

test("정보 · 출처 → 출처 표기·면책·오류 신고·정정 기록이 보이고 닫힌다", async ({ page, errors }) => {
  await openApp(page);
  await page.locator("#btn-about").click();
  const dlg = page.locator("#about-dialog");
  await expect(dlg).toBeVisible();
  const txt = await dlg.innerText();
  for (const w of ["출처", "신고", "정정", "만든 사람", "설코딩", "문의"]) expect(txt, `정보 dialog mentions ${w}`).toContain(w);
  await expect(dlg.locator('a[href="https://github.com/seolcoding"]')).toBeVisible();
  // 문의 opens the inquiry form, 오류 신고 opens a new issue with the view filled in as title= and body= (window.open is stubbed: no network)
  await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });
  await dlg.locator('[data-about="contact"]').click();
  await dlg.locator('[data-about="report"]').click();
  const opened = await page.evaluate(() => window.__opened);
  expect(opened[0]).toContain("issues/new?template=inquiry.md");
  expect(opened[1]).toMatch(/issues\/new\?title=.+&body=.+/);
  await dlg.locator('[data-about="mail"]').click();
  expect((await page.evaluate(() => window.__opened))[2]).toMatch(/^mailto:[^?]+@[^?]+\?subject=.+&body=.+/);
  expect(badTokens(txt)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(dlg).toBeHidden();
});

test("값 렌즈의 범례마다 구간 이름이 있고 깨진 값·겹친 구간이 없다", async ({ page, errors }) => {
  test.setTimeout(180_000);
  await openApp(page);
  const ids = await page.locator("#lens-dock .lens-btn[data-id]").evaluateAll((bs) => bs.map((b) => b.dataset.id));
  const problems = [];
  let withBands = 0;
  for (const id of ids) {
    await page.locator(`#lens-dock .lens-btn[data-id="${id}"]`).click();
    const r = await page.evaluate(() => {
      const lg = document.getElementById("legend"), segs = [...lg.querySelectorAll(".bands span")];
      const pos = segs.map((s) => [parseFloat(s.style.left), parseFloat(s.style.width), s.textContent.trim()]);
      return { text: lg.innerText, pos };
    });
    if (badTokens(r.text).length) problems.push(`${id}: ${badTokens(r.text)}`);
    if (r.pos.length) withBands++;
    let end = 0;
    for (const [l, w, name] of r.pos) {
      if (!name) problems.push(`${id}: unnamed band`);
      if (l < end - 0.5) problems.push(`${id}: band "${name}" overlaps previous`);
      if (!(w > 0)) problems.push(`${id}: band "${name}" width ${w}`);
      end = l + w;
    }
    if (r.pos.length && end > 100.5) problems.push(`${id}: bands run past the ramp (${end.toFixed(1)}%)`);
  }
  expect(withBands, "lenses with named bands").toBeGreaterThan(5);
  expect(problems).toEqual([]);
});
