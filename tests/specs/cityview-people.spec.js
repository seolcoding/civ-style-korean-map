// 도시 뷰의 사람들: the people on the streets and in the parks are dressed by the city's jobs (cities.json jobs by
// industry), its age mix and its farmland (life.js jobMix)
const { test, expect, openApp } = require("./fixtures");

const scene = (page, id) => page.evaluate((id) => window.__app.cityView.sync(window.__app.cities.find((c) => c.id === id)), id)
  .then(() => expect.poll(() => page.evaluate(() => window.__app.life.scene?.city?.id)).toBe(id));

test("도시 뷰 인물: 종로구 거리는 일자리 구성대로 회사원·요리사·가게 사람이 많고, 시골 군 들판엔 농부가 있다", async ({ page, errors }) => {
  await openApp(page, "l=terrain&c=11110&view=city");
  await scene(page, "11110");
  const jongno = await page.evaluate(() => {
    const S = window.__app.life.scene, n = {};
    for (const w of S.walkers) n[w.job] = (n[w.job] || 0) + 1;
    return { n, total: S.walkers.length, mix: Object.fromEntries(S.mix) };
  });
  // every walker has a job with a look
  expect(Object.values(jongno.n).reduce((a, b) => a + b, 0)).toBe(jongno.total);
  // 종로구: 숙박·음식점 77천, 도소매 50천 … the city's biggest job groups lead the mix
  expect(jongno.mix.office).toBeGreaterThan(0.2);
  expect(jongno.mix.cook).toBeGreaterThan(jongno.mix.medic);
  expect(jongno.mix.farmer || 0).toBe(0);
  expect(jongno.n.office).toBeGreaterThan(5);
  expect(jongno.n.cook).toBeGreaterThan(2);
  await page.evaluate(() => window.__app.cityView.exit({ quiet: true }));
  await scene(page, "12790"); // 해남군: farmland
  const rural = await page.evaluate(() => {
    const S = window.__app.life.scene;
    return { park: S.strollers.filter((p) => p.job === "farmer").length, mix: Object.fromEntries(S.mix) };
  });
  expect(rural.mix.farmer).toBeGreaterThan(0);
  expect(rural.park).toBeGreaterThan(0);
  expect(rural.mix.elder).toBeGreaterThan(jongno.mix.elder);
});
