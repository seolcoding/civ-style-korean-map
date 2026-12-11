// Viral-readiness scenarios. Each test encodes a behaviour that drives sharing of map/data visualisations on social
// media (see docs in tests/VIRAL.md): people locate themselves, compare ranks, screenshot or link a view, and open
// that link on a phone inside KakaoTalk/Instagram. A failing test here is a missing requirement as often as a bug.
const { test, expect, openApp, badTokens, local } = require("../fixtures");

const KAKAO_UA = "Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36 KAKAOTALK 10.8.0";
const INSTA_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0";
const ready = (page) => page.waitForFunction(() => window.__app && !document.getElementById("loading"));
const frame = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
async function search(page, q) {
  await page.locator("#search").fill(q);
  await expect(page.locator("#search-results li").first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.locator("#city-panel")).toBeVisible();
}

test.describe("내 동네 찾기 → 순위 확인 (정체성·비교가 공유 동기)", () => {
  test("첫 화면 3초 안에 전국 지도가 보이고, 검색 한 번이면 우리 동네 순위가 나온다", async ({ page, errors }) => {
    const t0 = Date.now();
    await page.goto("/index.html");
    await ready(page);
    const ms = Date.now() - t0;
    expect(ms, `time to interactive map ${ms}ms`).toBeLessThan(3000);
    await search(page, "강릉");
    const panel = await page.locator("#city-panel").innerText();
    expect(panel).toMatch(/전국 \d+위/);
    expect(badTokens(panel)).toEqual([]);
  });

  test("도시 단위 렌즈에서 범례가 1~5위·꼴찌 5곳을 보여주고 누르면 그 도시로 간다", async ({ page, errors }) => {
    await openApp(page, "gdp_pc");
    await page.locator("#legend details.lb > summary").click(); // the ranking starts folded
    const board = page.locator("#legend a[data-city], #legend [data-city]");
    expect(await board.count(), "leaderboard entries in the legend").toBeGreaterThanOrEqual(5);
    const name = (await board.first().innerText()).replace(/^\d+\s*/, "").split(/\s/)[0];
    await board.first().click();
    await expect(page.locator("#city-panel")).toBeVisible();
    expect(await page.locator("#city-panel h2").innerText()).toContain(name.replace(/[0-9.,%만원]+$/, ""));
  });
});

test.describe("링크 공유: 받은 사람이 같은 화면을 본다", () => {
  test("렌즈·도시·연도·변화 모드가 담긴 링크를 새 창에서 열면 똑같이 복원된다", async ({ page, context, errors }) => {
    await openApp(page, "t_old");
    const range = page.locator("#timebar input[type=range]");
    await range.evaluate((r) => { r.value = r.min; r.dispatchEvent(new Event("input")); });
    const year = await page.locator("#timebar .year").innerText();
    await page.locator("#tb-change").check();
    await search(page, "해운대");
    const city = await page.locator("#city-panel h2").innerText();
    await page.waitForTimeout(500); // camera writes are debounced
    const url = page.url();
    expect(url, "URL carries the view").toMatch(/[#&]c=/);
    const p2 = await context.newPage();
    await p2.setViewportSize(page.viewportSize());
    await p2.goto(url);
    await ready(p2);
    await expect(p2.locator("#city-panel h2")).toHaveText(city);
    await expect(p2.locator("#lens-dock .lens-btn[data-id][aria-pressed='true']")).toHaveAttribute("data-id", "t_old");
    await expect(p2.locator("#timebar .year")).toHaveText(year);
    await expect(p2.locator("#tb-change")).toBeChecked();
  });

  test("뒤로 가기로 앞서 본 렌즈로 돌아간다 (링크 타고 들어와 둘러보는 흐름)", async ({ page, errors }) => {
    await openApp(page, "density");
    await page.locator('.lens-btn[data-id="old_share"]').click();
    await page.locator('.lens-btn[data-id="political"]').click();
    await page.goBack();
    await expect(page.locator("#lens-dock .lens-btn[data-id][aria-pressed='true']")).toHaveAttribute("data-id", "old_share");
  });

  test("깨진 링크(없는 도시, 이상한 연도)도 첫 화면은 뜬다", async ({ page, errors }) => {
    await openApp(page, "l=t_density&c=99999&y=1800&v=NaN,1,0");
    await expect(page.locator("#map")).toBeVisible();
    await expect(page.locator("#lens-dock .lens-btn[data-id][aria-pressed='true']")).toHaveCount(1);
  });
});

test.describe("카톡·인스타 링크 미리보기", () => {
  test("og:title·og:description·og:image·twitter:card 가 있고 이미지가 실제로 열린다", async ({ page, request, errors }) => {
    await page.goto("/index.html");
    const meta = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll("meta[property^='og:'], meta[name^='twitter:'], meta[name='description']")].map((m) => [m.getAttribute("property") || m.getAttribute("name"), m.content])));
    // og:url waits for a deploy address
    const missing = ["og:title", "og:description", "og:image", "twitter:card", "description"].filter((k) => !meta[k]);
    expect(missing, "missing share meta tags").toEqual([]);
    expect(meta["og:title"].length, "카카오톡은 긴 제목을 자른다").toBeLessThanOrEqual(40);
    const img = await request.get(local(new URL(meta["og:image"], page.url()).href));
    expect(img.ok(), "og:image loads").toBeTruthy();
    const size = await page.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); return [i.naturalWidth, i.naturalHeight]; }, new URL(meta["og:image"], page.url()).href);
    expect(size[0], "og:image width ≥ 1200").toBeGreaterThanOrEqual(1200);
    expect(Math.abs(size[0] / size[1] - 1.91), "og:image about 1.91:1").toBeLessThan(0.15);
  });
});

for (const [label, ua, vp] of [["카카오톡 인앱(안드로이드 360px)", KAKAO_UA, { width: 360, height: 740 }], ["인스타그램 인앱(아이폰 390px)", INSTA_UA, { width: 390, height: 844 }]]) {
  test.describe(label, () => {
    test.use({ userAgent: ua, viewport: vp, hasTouch: true, isMobile: true });
    test("링크로 들어와 → 지도가 화면에 맞고 → 우리 동네 찾고 → 패널 닫기", async ({ page, errors }) => {
      await openApp(page, "l=t_density&c=11680");
      expect(await page.evaluate(() => document.documentElement.scrollWidth), "no sideways scroll").toBeLessThanOrEqual(vp.width + 1);
      await expect(page.locator("#city-panel")).toBeVisible();
      const pb = await page.locator("#city-panel").boundingBox();
      expect(pb.x, "panel starts on screen").toBeGreaterThanOrEqual(-1);
      expect(pb.x + pb.width, "panel ends on screen").toBeLessThanOrEqual(vp.width + 1);
      await page.locator("#city-panel .cp-close").tap();
      await expect(page.locator("#city-panel")).toBeHidden();
      await page.locator("#search").tap();
      await page.keyboard.type("전주");
      await page.locator("#search-results li").first().tap();
      await expect(page.locator("#city-panel h2")).toContainText("전주");
    });

    test("손가락으로 누를 만한 크기: 렌즈·상단 버튼 높이 40px 이상", async ({ page, errors }) => {
      await openApp(page);
      const small = await page.evaluate(() => [...document.querySelectorAll("#topbar button, #lens-dock .lens-btn, #timebar .play")]
        .filter((b) => b.offsetParent).map((b) => [b.textContent.trim().slice(0, 10), Math.round(b.getBoundingClientRect().height)]).filter(([, h]) => h < 40));
      expect(small, "buttons shorter than 40px").toEqual([]);
    });
  });
}

test.describe("캡처해서 올리기: 한 장에 지도·범례·제목이 다 들어온다", () => {
  for (const [ratio, vp] of [["인스타 피드 4:5", { width: 432, height: 540 }], ["스토리 9:16", { width: 390, height: 693 }], ["트위터 16:9", { width: 1280, height: 720 }]]) {
    test(`${ratio}: 범례와 브랜드가 화면 안에, 도시 패널에 가리지 않는다`, async ({ page, errors }) => {
      await page.setViewportSize(vp);
      await openApp(page, "old_share");
      const inView = async (sel) => { const b = await page.locator(sel).boundingBox(); return b && b.x >= 0 && b.y >= 0 && b.x + b.width <= vp.width + 1 && b.y + b.height <= vp.height + 1; };
      expect(await inView("#legend"), "legend fully on screen").toBe(true);
      expect(await inView(".brand"), "brand on screen").toBe(true);
      await page.screenshot({ path: `test-results/viral-shots/${ratio.replace(/[: ]/g, "_")}.png` });
    });
  }

  test("이미지 저장(또는 공유) 버튼으로 지도를 PNG로 받는다", async ({ page, errors }) => {
    await openApp(page, "density");
    const btn = page.locator("button", { hasText: /저장|이미지|공유|캡처/ }).first();
    expect(await btn.count(), "a save/share image control exists").toBeGreaterThan(0);
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 10_000 }), btn.click()]);
    expect(dl.suggestedFilename()).toMatch(/\.png$/i);
    const path = await dl.path();
    const head = require("fs").readFileSync(path).subarray(0, 8).toString("hex");
    expect(head, "PNG signature").toBe("89504e470d0a1a0a");
  });
});

test.describe("믿을 수 있는 지도 (출처가 있어야 퍼진다)", () => {
  test("범례에서 바로 출처로 가고, 출처에 기관과 연도가 있다", async ({ page, errors }) => {
    await openApp(page, "gdp_pc");
    const link = page.locator("#legend a, #legend button", { hasText: "출처" }).first();
    await expect(link).toBeVisible();
    await link.click();
    const dlg = page.locator("dialog[open]");
    await expect(dlg).toBeVisible();
    const txt = await dlg.innerText();
    expect(txt).toMatch(/KOSIS|통계청|국가데이터처/);
    expect(txt).toMatch(/20\d\d/);
    expect(badTokens(txt)).toEqual([]);
  });
});
