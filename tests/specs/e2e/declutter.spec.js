// Map declutter: on a /c/<id>/ entry the city fills a good part of the free map, and nothing drawn on the map
// (banners, heritage labels, facility badges, logos) overlaps another. Uses window.__app.placer once it exists.
const { test, expect } = require("../fixtures");
const ready = async (p) => { await p.waitForFunction(() => window.__app && !document.getElementById("loading")); await p.waitForLoadState("networkidle"); await p.waitForTimeout(400); };
const SAMPLE = ["11680", "11110", "11440", "26350", "41130", "50110"]; // 강남, 종로, 마포, 해운대, 성남, 제주

for (const [label, vp] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 375, height: 812 }]]) {
  test.describe(label, () => {
    test.use({ viewport: vp, ...(label === "phone" ? { isMobile: true, hasTouch: true } : {}) });

    test("/c/ 진입: 도시가 남는 지도 영역의 25~70%를 채운다", async ({ page, errors }) => {
      const problems = [];
      for (const id of SAMPLE) {
        const r0 = await page.goto(`/c/${id}/`); if (!r0?.ok()) continue;
        await page.waitForURL(/c=/); await ready(page);
        const r = await page.evaluate((id) => {
          const a = window.__app, G = a.G, cam = a.cam;
          const own = []; a.W.owner.forEach((o, i) => { if (a.cities[o]?.id === id) own.push(i); });
          const xs = own.map((i) => (G.cx[i] - cam.x) * cam.s), ys = own.map((i) => (G.cy[i] - cam.y) * cam.s);
          const cv = document.getElementById("map").getBoundingClientRect(), p = document.getElementById("city-panel").getBoundingClientRect();
          const phone = cv.width <= 760, freeW = phone ? cv.width : p.left - 230, freeH = phone ? p.top - cv.top : cv.height;
          const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
          return { name: a.state.selected?.name, fill: Math.max(w / freeW, h / freeH), s: cam.s };
        }, id);
        if (!(r.fill >= 0.25 && r.fill <= 0.7)) problems.push(`${r.name}: fills ${(r.fill * 100).toFixed(0)}% (scale ${r.s.toFixed(1)})`);
      }
      expect(problems).toEqual([]);
    });

    test("지도 위 표시물끼리 겹치지 않는다 (placer 등록부 기준)", async ({ page, errors }) => {
      const has = async () => page.evaluate(() => !!window.__app?.placer);
      await page.goto(`/c/${SAMPLE[0]}/`); await page.waitForURL(/c=/); await ready(page);
      test.skip(!(await has()), "window.__app.placer not shipped yet");
      const problems = [];
      for (const id of SAMPLE) {
        await page.goto(`/c/${id}/`); await page.waitForURL(/c=/); await ready(page);
        const r = await page.evaluate(() => {
          const P = window.__app.placer;
          const raw = (typeof P.boxes === "function" ? P.boxes() : P.boxes || P.items || P.list || []);
          const B = raw.map((b) => (Array.isArray(b) ? { box: b } : b)).map((b) => ({ kind: b.kind || b.type || "?", name: b.name || b.label || "", box: b.box || [b.x0 ?? b.x, b.y0 ?? b.y, b.x1 ?? b.x + b.w, b.y1 ?? b.y + b.h] }));
          const hits = [];
          for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
            const a = B[i].box, b = B[j].box;
            const ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), oy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
            if (ox > 2 && oy > 2) hits.push(`${B[i].kind}:${B[i].name} × ${B[j].kind}:${B[j].name}`);
          }
          return { n: B.length, hits: hits.slice(0, 8), total: hits.length };
        });
        if (r.n < 5) problems.push(`${id}: only ${r.n} boxes registered`);
        if (r.total) problems.push(`${id}: ${r.total} overlaps, e.g. ${r.hits.join("; ")}`);
      }
      await page.screenshot({ path: `test-results/declutter-${label}.png` });
      expect(problems).toEqual([]);
    });
  });
}
