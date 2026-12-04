// 도시 뷰: one 시군구 framed on its own (veil, glow, eyebrow), entered from the panel, a double-click or view=city,
// left with Esc or the close button with the camera put back. Plus the hash's view=city and the usaciv aliases.
const { test, expect, openApp } = require("../fixtures");

test("해시: view=city와 city= · at= 별칭을 읽고 view=city를 쓴다", async ({ page, errors }) => {
  await openApp(page);
  const r = await page.evaluate(async () => {
    const { parseHash, formatHash } = await import("/js/hashstate.js");
    return {
      alias: parseHash("#city=11680&at=200.5,120,3.5&view=city"),
      plain: parseHash("#l=terrain&c=11680&view=city&v=1,2,3"),
      noCity: parseHash("#l=terrain&view=city"),
      badView: parseHash("#l=terrain&c=11680&view=map"),
      both: parseHash("#c=11680&city=41110&v=1,2,3&at=4,5,6"),
      out: formatHash({ l: "terrain", c: "11680", d: "1168064000", view: "city", v: [1, 2, 3] }),
      outNoCity: formatHash({ l: "terrain", view: "city" }),
      round: formatHash(parseHash("#l=terrain&city=11680&at=200.5,120,3.5&view=city")),
    };
  });
  expect(r.alias).toEqual({ c: "11680", view: "city", v: [200.5, 120, 3.5] });
  expect(r.plain).toEqual({ l: "terrain", c: "11680", view: "city", v: [1, 2, 3] });
  expect(r.noCity).toEqual({ l: "terrain" });
  expect(r.badView.view).toBeUndefined();
  expect(r.both).toEqual({ c: "11680", v: [1, 2, 3] }); // the own names win over the aliases
  expect(r.out).toBe("#l=terrain&c=11680&d=1168064000&view=city&v=1,2,3");
  expect(r.outNoCity).toBe("#terrain");
  expect(r.round).toContain("c=11680&view=city&v=200.5,120,3.5");
});

test("패널의 도시 뷰 버튼으로 들어가고 Esc로 나오면 카메라가 돌아온다", async ({ page, errors }) => {
  await page.emulateMedia({ reducedMotion: "reduce" }); // jumps, so the camera can be compared at once
  await openApp(page);
  await page.locator("#search").fill("수원");
  await page.locator("#search-results li").first().click();
  await expect(page.locator("#city-panel h2")).toContainText("수원");
  const before = await page.evaluate(() => ({ ...window.__app.cam }));
  const btn = page.locator("#city-panel [data-cityview]");
  await expect(btn).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#city-panel .cv-eyebrow")).toBeHidden();
  await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#city-panel .cv-eyebrow")).toBeVisible();
  await expect(page.locator("#city-panel .cv-eyebrow")).toContainText("도시 뷰 · 시군구");
  await expect(page).toHaveURL(/c=41110&view=city/);
  const inView = await page.evaluate(() => ({ ...window.__app.cam }));
  expect(inView.s).toBeGreaterThan(before.s);
  await page.locator("#map").focus();
  await page.keyboard.press("Escape");
  await expect(btn).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#city-panel")).toBeVisible(); // the first Esc leaves only the mode
  await expect(page).not.toHaveURL(/view=city/);
  const after = await page.evaluate(() => ({ ...window.__app.cam }));
  expect(after.s).toBeCloseTo(before.s, 3);
  expect(after.x).toBeCloseTo(before.x, 1);
  await page.keyboard.press("Escape");
  await expect(page.locator("#city-panel")).toBeHidden();
});

test("view=city 링크는 도시 뷰로 열리고, 바깥은 어둡고 도시 칸은 밝다", async ({ page, errors }) => {
  await openApp(page, "l=terrain&c=11680&view=city");
  await expect(page.locator("#city-panel.city-view .cv-eyebrow")).toBeVisible();
  const r = await page.evaluate(() => {
    const a = window.__app, c = a.cities.find((x) => x.id === "11680");
    const cv = document.getElementById("map"), g = cv.getContext("2d"), d = devicePixelRatio;
    const px = (wx, wy) => { const [x, y] = [(wx - a.cam.x) * a.cam.s, (wy - a.cam.y) * a.cam.s]; const p = g.getImageData(Math.round(x * d), Math.round(y * d), 1, 1).data; return [p[0] + p[1] + p[2], x, y]; };
    const inside = px(a.G.cx[c.cells[0]], a.G.cy[c.cells[0]]);
    // a point well outside the city, still on the map
    const outside = px(a.cam.x + 330 / a.cam.s, a.cam.y + 860 / a.cam.s);
    return { on: a.cityView.on, inside: inside[0], outside: outside[0], s: a.cam.s };
  });
  expect(r.on).toBe(true);
  expect(r.s).toBeGreaterThan(20);
  expect(r.inside).toBeGreaterThan(r.outside);
  // the close button leaves the mode and closes the panel
  await page.locator("#city-panel .cp-close").click();
  await expect(page.locator("#city-panel")).toBeHidden();
  expect(await page.evaluate(() => window.__app.cityView.on)).toBe(false);
});

test("도시를 두 번 누르면 도시 뷰, 나가기 버튼으로 나온다", async ({ page, errors }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openApp(page);
  const box = await page.locator("#map").boundingBox();
  await page.evaluate(([w, h]) => { const a = window.__app, i = a.cities.find((x) => x.id === "50110").centre; a.cam.s = 8; a.cam.x = a.G.cx[i] - w / 2 / 8; a.cam.y = a.G.cy[i] - h / 2 / 8 + 3; a.draw(); }, [box.width, box.height]);
  await page.waitForTimeout(100);
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator("#city-panel h2")).toContainText("제주");
  await expect(page.locator("#city-panel.city-view")).toBeVisible();
  await expect(page).toHaveURL(/c=50110&view=city/);
  await page.locator("#city-panel .cv-exit").click();
  await expect(page.locator("#city-panel")).not.toHaveClass(/city-view/);
  await expect(page.locator("#city-panel")).toBeVisible();
});

test("도시 뷰는 더 가까이 들어가고, 그 도시의 명소만 제자리에 서며, 차·사람·배가 돌아다닌다", async ({ page, errors }) => {
  await openApp(page, "l=terrain&c=11200&view=city"); // 서울 성동구: 성수대교 over the Han
  await expect(page.locator("#city-panel.city-view .cv-eyebrow")).toBeVisible();
  await page.waitForFunction(() => window.__app.placer.boxes.some((b) => b.kind === "label" && b.name === "성수대교"));
  const r = await page.evaluate(async () => {
    const a = window.__app, life = a.cityView && document.getElementById("life-layer");
    const lms = a.placer.boxes.filter((b) => b.kind === "landmark" || (b.kind === "label" && /대교|궁|타워/.test(b.name))).map((b) => b.name);
    await new Promise((res) => setTimeout(res, 400));
    const g = life.getContext("2d"), d = g.getImageData(0, 0, life.width, life.height).data;
    let painted = 0; for (let i = 3; i < d.length; i += 16) if (d[i]) painted++;
    const doc = await fetch("data/landmarks.json").then((x) => x.json()), cityOf = new Map(doc.items.map((lm) => [lm.name, String(lm.city)]));
    const others = lms.filter((n) => cityOf.has(n) && cityOf.get(n) !== "11200");
    return { s: a.cam.s, lms, others, painted, w: life.width };
  });
  expect(r.s).toBeGreaterThan(60); // closer than the map's own limit
  expect(r.lms).toContain("성수대교");
  expect(r.others).toEqual([]); // 올림픽대교, 롯데월드타워 … belong to other cities (성동구's own, like 서울숲, may show)
  expect(r.painted).toBeGreaterThan(50); // the life layer has cars and people on it
  // the cars move
  const at = () => page.evaluate(() => { const l = document.getElementById("life-layer"); return l.toDataURL().length + ":" + l.toDataURL().slice(-200); });
  const a1 = await at(); await page.waitForTimeout(300); const a2 = await at();
  expect(a2).not.toBe(a1);
  // leaving the mode clears the layer and the camera comes back within the map's zoom
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => window.__app.cityView.on)).toBe(false);
  await expect.poll(() => page.evaluate(() => { const l = document.getElementById("life-layer"), d = l.getContext("2d").getImageData(0, 0, l.width, l.height).data; for (let i = 3; i < d.length; i += 64) if (d[i]) return false; return true; })).toBe(true);
});

test("움직임을 줄이면 도시 뷰에 돌아다니는 것이 없다", async ({ page, errors }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openApp(page, "l=terrain&c=11200&view=city");
  await expect(page.locator("#city-panel.city-view .cv-eyebrow")).toBeVisible();
  await page.waitForTimeout(500);
  const painted = await page.evaluate(() => { const l = document.getElementById("life-layer"), d = l.getContext("2d").getImageData(0, 0, Math.max(1, l.width), Math.max(1, l.height)).data; let n = 0; for (let i = 3; i < d.length; i += 16) if (d[i]) n++; return n; });
  expect(painted).toBe(0);
});
