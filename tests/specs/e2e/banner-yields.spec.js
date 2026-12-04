// 도시 배너 산출 줄: 연 도시(와 확대했을 때 화면의 큰 도시들) 배너 아래에 식량·생산·금·과학·문화 줄이 붙고,
// 커진 배너는 placer 등록부에 실제 크기로 올라가 다른 표시물과 겹치지 않는다.
const { test, expect, openApp } = require("../fixtures");

const overlaps = () => {
  const B = window.__app.placer.boxes, hits = [];
  for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
    const a = B[i].box, b = B[j].box;
    if (Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 2 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 2) hits.push(`${B[i].kind}:${B[i].name} × ${B[j].kind}:${B[j].name}`);
  }
  return hits;
};

for (const [label, vp] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 375, height: 812 }]]) {
  test(`${label}: 연 도시 배너에 산출 줄, 등록부 상자도 그만큼 크다`, async ({ page, errors }) => {
    await page.setViewportSize(vp);
    await openApp(page, "l=terrain&c=11680");
    await page.waitForFunction(() => window.__app.state.selected?.id === "11680" || window.__app.state.selected?.id === 11680);
    const r = await page.evaluate((o) => {
      const a = window.__app; a.draw();
      return new Promise((res) => requestAnimationFrame(() => {
        const sel = a.placer.boxes.find((b) => b.kind === "selected");
        const plain = a.placer.boxes.filter((b) => b.kind === "banner").map((b) => b.box[3] - b.box[1]);
        res({ h: sel && sel.box[3] - sel.box[1], w: sel && sel.box[2] - sel.box[0], plain: Math.min(...plain), hits: (0, eval)(`(${o})`)() });
      }));
    }, overlaps.toString());
    expect(r.h, "selected banner box").toBeGreaterThan(r.plain + 12); // name plate + yields row
    expect(r.w).toBeGreaterThan(150); // five yields
    expect(r.hits).toEqual([]);
  });
}

test("확대하면 화면의 큰 도시 몇 곳도 산출 줄을 달고, 겹치지 않는다", async ({ page, errors }) => {
  await openApp(page, "l=terrain");
  const r = await page.evaluate((o) => {
    const a = window.__app, c = a.cities.find((x) => String(x.id) === "26350");
    a.cam.s = 14; a.cam.x = a.G.cx[c.centre] - innerWidth / 2 / 14; a.cam.y = a.G.cy[c.centre] - innerHeight / 2 / 14; a.draw();
    return new Promise((res) => requestAnimationFrame(() => {
      const hs = a.placer.boxes.filter((b) => b.kind === "banner").map((b) => b.box[3] - b.box[1]), min = Math.min(...hs);
      res({ rich: hs.filter((h) => h > min + 12).length, hits: (0, eval)(`(${o})`)() });
    }));
  }, overlaps.toString());
  expect(r.rich).toBeGreaterThanOrEqual(1);
  expect(r.rich).toBeLessThanOrEqual(6);
  expect(r.hits).toEqual([]);
});
