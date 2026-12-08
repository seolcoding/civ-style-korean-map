// 도시 뷰의 사람들: the people on the streets and in the parks are dressed by the city's jobs (cities.json jobs by
// industry), its age mix and its farmland (life.js jobMix)
const { test, expect, openApp } = require("./fixtures");

const scene = (page, id) => page.evaluate((id) => window.__app.cityView.sync(window.__app.cities.find((c) => c.id === id)), id)
  .then(() => expect.poll(() => page.evaluate(() => window.__app.life.scene?.city?.id)).toBe(id));

// 한국 시간 오전 10시 (the street changes with the hour: life.js streetHour)
const at = (page, kst) => page.clock.setFixedTime(new Date(`2026-12-08T${kst}:00+09:00`));

test("도시 뷰 인물: 종로구 거리는 일자리 구성대로 회사원·요리사·가게 사람이 많고, 시골 군 들판엔 농부가 있다", async ({ page, errors }) => {
  await at(page, "10:00");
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

test("도시 뷰 인물: 사람에 마우스를 올리면 누구인지와 그 도시의 비율이 말풍선에 뜬다", async ({ page, errors }) => {
  await at(page, "10:00");
  await openApp(page, "l=terrain&c=11110&view=city");
  await scene(page, "11110");
  for (let i = 0; i < 8; i++) { await page.mouse.move(500, 450); await page.mouse.wheel(0, -300); await page.waitForTimeout(50); }
  await page.waitForTimeout(700);
  // a walker on screen, away from the panel; the pointer just above their feet
  const tried = [];
  for (let k = 0; k < 6 && !tried.some((t) => t.ok); k++) {
    const p = await page.evaluate((k) => {
      const a = window.__app, S = a.life.scene, c = a.cam;
      const on = S.walkers.map((w) => {
        const dx = S.vx[w.b] - S.vx[w.a], dy = S.vy[w.b] - S.vy[w.a], L = Math.hypot(dx, dy) || 1, off = w.side * 0.13; // (on the pavement, as life.js onGraph)
        const x = S.vx[w.a] + dx * w.f - (dy / L) * off, y = S.vy[w.a] + dy * w.f + (dx / L) * off;
        return { x: (x - c.x) * c.s, y: (y - c.y) * c.s, job: w.job };
      })
        .filter((q) => q.x > 200 && q.x < 900 && q.y > 200 && q.y < 750);
      const q = on[k]; if (!q) return null;
      const who = a.life.personAt(q.x / c.s + c.x, q.y / c.s + c.y - 0.04, c.s);
      const R = document.getElementById("map").getBoundingClientRect(); // (page coordinates for the mouse)
      return { ...q, x: q.x + R.left, y: q.y + R.top, who };
    }, k);
    if (!p) break;
    await page.mouse.move(p.x, p.y - 4);
    const head = await page.locator("#tooltip .t-head").textContent().catch(() => "");
    tried.push({ ok: !!p.who && /회사원|가게|요리사|공장|건설|택배|선생님|의료진|예술|농부|학생|어르신/.test(head), head, who: p.who });
  }
  expect(tried.some((t) => t.ok), JSON.stringify(tried)).toBe(true);
  const t = tried.find((t) => t.ok);
  expect(t.who.line).toMatch(/종로구 (일자리|인구)의 [\d.]+%/);
});

test("도시 뷰 거리: 출근길엔 버스·회사원·학생이 많고, 새벽 3시엔 거리가 한산하다", async ({ page, errors }) => {
  const look = async (kst) => {
    await page.goto("about:blank");
    await at(page, kst);
    await openApp(page, "l=terrain&c=11110&view=city");
    await scene(page, "11110");
    return page.evaluate(() => {
      const S = window.__app.life.scene, n = (job) => S.walkers.filter((w) => w.job === job).length;
      return { hour: S.hour, walkers: S.walkers.length, cars: S.street.length, buses: S.street.filter((c) => c.len > 0.15).length, office: n("office") / S.walkers.length, student: n("student") };
    });
  };
  const rush = await look("08:10"), night = await look("03:00");
  expect(rush.hour).toBe("출근길");
  expect(night.hour).toBe("밤");
  expect(night.walkers).toBeLessThan(rush.walkers / 2);
  expect(night.cars).toBeLessThan(rush.cars);
  expect(rush.buses / rush.cars).toBeGreaterThan(night.buses / night.cars);
  expect(rush.student).toBeGreaterThan(0);
  expect(night.student).toBe(0);
});
