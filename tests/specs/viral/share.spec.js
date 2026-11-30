// Share features: link copy (clipboard on desktop, share sheet on phones), city rank cards, reference periods.
const { test, expect, openApp, badTokens } = require("../fixtures");
const fs = require("fs");
const pngSize = (p) => { const b = fs.readFileSync(p); expect(b.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a"); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
async function openCity(page, q) {
  await page.locator("#search").fill(q);
  await page.keyboard.press("Enter");
  await expect(page.locator("#city-panel")).toBeVisible();
}

test.describe("링크 복사", () => {
  test("데스크톱: 도시 패널의 링크 버튼 → 토스트 → 복사된 주소를 열면 같은 도시", async ({ page, context, errors }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openApp(page, "old_share");
    await openCity(page, "전주");
    const name = await page.locator("#city-panel h2").innerText();
    await page.locator("#city-panel [data-copy]").click();
    await expect(page.locator("#toast")).toHaveText("링크 복사됨");
    const url = await page.evaluate(() => navigator.clipboard.readText());
    expect(url).toMatch(/[#&]c=/);
    const p2 = await context.newPage();
    await p2.goto(url);
    await p2.waitForFunction(() => window.__app && !document.getElementById("loading"));
    await expect(p2.locator("#city-panel h2")).toHaveText(name);
    await expect(p2.locator("#lens-dock .lens-btn[data-id][aria-pressed='true']")).toHaveAttribute("data-id", "old_share");
  });

  test("상단 링크 복사 버튼도 지금 화면 주소를 복사한다", async ({ page, context, errors }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openApp(page, "density");
    await page.locator("#btn-link").click();
    await expect(page.locator("#toast")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("density");
  });

  test.describe("휴대폰(카톡 인앱): 공유 시트가 뜬다", () => {
    test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
    test("링크 버튼 → navigator.share 에 지금 화면 주소가 넘어간다", async ({ page, errors }) => {
      await page.addInitScript(() => { window.__shared = []; navigator.share = async (d) => { window.__shared.push(d); }; });
      await openApp(page, "t_density");
      await openCity(page, "제주");
      await page.locator("#city-panel [data-copy]").tap();
      await expect.poll(() => page.evaluate(() => window.__shared.length)).toBe(1);
      const d = await page.evaluate(() => window.__shared[0]);
      expect(d.url).toMatch(/[#&]c=/);
      expect(badTokens(`${d.title} ${d.text || ""}`)).toEqual([]);
    });
  });
});

test.describe("도시 순위 카드", () => {
  test("카드 버튼마다 PNG가 받아지고 비율이 맞는다 (9:16, 4:5)", async ({ page, errors }) => {
    await openApp(page);
    await openCity(page, "강릉");
    const btns = page.locator("#city-panel [data-card]");
    expect(await btns.count()).toBeGreaterThanOrEqual(2);
    const want = { "9:16": 9 / 16, "4:5": 4 / 5, "916": 9 / 16, "45": 4 / 5 };
    const problems = [];
    for (let k = 0; k < await btns.count(); k++) {
      const b = btns.nth(k), key = await b.getAttribute("data-card"), label = (await b.innerText()).trim();
      const [dl] = await Promise.all([page.waitForEvent("download"), b.click()]);
      expect(dl.suggestedFilename()).toMatch(/\.png$/i);
      const [w, h] = pngSize(await dl.path());
      const target = want[key] ?? want[label.replace(/[^0-9:]/g, "")];
      if (w < 1000) problems.push(`${label}: width ${w}`);
      if (target && Math.abs(w / h - target) > 0.02) problems.push(`${label}: ${w}x${h} not ${key}`);
      await dl.saveAs(`test-results/viral-shots/card-${key}.png`);
    }
    expect(problems).toEqual([]);
  });
});

test.describe("수치 옆 기준 연도", () => {
  test("도시 패널 수치들에 기준 시점이 붙고 깨진 값이 없다", async ({ page, errors }) => {
    await openApp(page);
    await openCity(page, "수원");
    const txt = await page.locator("#city-panel").innerText();
    expect((txt.match(/20\d\d/g) || []).length, "reference years in panel").toBeGreaterThanOrEqual(5);
    expect(badTokens(txt)).toEqual([]);
  });
});
