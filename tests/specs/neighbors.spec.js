// 이웃 나라 (neighbors.json, js/neighbors.js): 북한·중국·일본의 주요 도시와 도 이름이 옅게, 클릭되지 않게, 한국 이름에 자리를
// 양보하며 그려진다. 독도·동해 표기는 그대로.
const { test, expect, openApp } = require("./fixtures");

test("neighbour cities and provinces: Korean names, on foreign land, inside the drawn world", async ({ page, errors }) => {
  await openApp(page);
  const bad = await page.evaluate(async () => {
    const [nb, sur, { pickHex }] = await Promise.all([fetch("data/neighbors.json").then((r) => r.json()), fetch("data/surround.json").then((r) => r.json()), import("./js/world.js")]);
    const { W } = window.__app, out = [], [x0, y0, x1, y1] = sur.bounds;
    const names = [...nb.cities, ...nb.regions].map((p) => p.text);
    if (new Set(names).size !== names.length) out.push("duplicate names");
    for (const p of [...nb.cities, ...nb.regions]) {
      if (!/^[가-힣()]+$/.test(p.text)) out.push(`${p.text}: not a Korean name`);
      if (!["북한", "중국", "일본"].includes(p.country)) out.push(`${p.text}: country ${p.country}`);
      if (!(p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1)) out.push(`${p.text}: outside the drawn world`);
      const i = pickHex(W, p.x, p.y);
      if (i >= 0 && W.owner[i] >= 0) out.push(`${p.text}: on a Korean tile`);
    }
    for (const n of ["평양", "개성", "신의주", "원산", "단둥", "다롄", "칭다오", "상하이", "후쿠오카", "히로시마"]) if (!nb.cities.some((c) => c.text === n)) out.push(`${n} missing`);
    for (const c of ["북한", "중국", "일본"]) if (nb.regions.filter((r) => r.country === c).length < 3) out.push(`${c}: too few divisions`);
    if (!nb.lines.length || nb.lines.some((l) => l.length < 4 || l.length % 2)) out.push("bad division lines");
    if (!(nb.source?.url || "").includes("naturalearth")) out.push("no source");
    // Korean usage stays: 독도 and 동해 are labelled by surround.json, and no neighbour name claims them
    if (!sur.labels.some((l) => l.text === "독도") || !sur.labels.some((l) => l.text === "동해")) out.push("독도/동해 label missing");
    if (names.some((n) => /다케시마|竹島|일본해|日本海|쓰시마/.test(n))) out.push("foreign name for a Korean place");
    const src = await fetch("data/sources.json").then((r) => r.json());
    if (!src.some((s) => s.id === "neighbors")) out.push("not in sources.json");
    return out;
  });
  expect(bad).toEqual([]);
});

test("zoomed out over the north, neighbour names are drawn last and never cover a Korean name", async ({ page, errors }) => {
  await openApp(page, "l=terrain&v=150,-150,2.4");
  await page.waitForFunction(() => window.__app.placer.boxes.some((b) => b.kind === "neighbor" && b.name === "평양"));
  const { order, overlaps } = await page.evaluate(() => {
    const bx = window.__app.placer.boxes, first = bx.findIndex((b) => b.kind === "neighbor");
    const hit = (a, b) => !(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]);
    const nb = bx.filter((b) => b.kind === "neighbor"), ko = bx.filter((b) => b.kind !== "neighbor");
    return { order: bx.slice(first).every((b) => b.kind === "neighbor"), overlaps: nb.filter((n) => ko.some((k) => hit(n.box, k.box))).map((n) => n.name) };
  });
  expect(order).toBe(true);
  expect(overlaps).toEqual([]);
});

test("a neighbour city is not clickable", async ({ page, errors }) => {
  await openApp(page, "l=terrain&v=150,-150,2.4");
  await page.waitForFunction(() => window.__app.placer.boxes.some((b) => b.kind === "neighbor" && b.name === "평양"));
  const [x, y] = await page.evaluate(async () => {
    const nb = await fetch("data/neighbors.json").then((r) => r.json()), p = nb.cities.find((c) => c.text === "평양"), { cam } = window.__app;
    const r = document.querySelector("canvas").getBoundingClientRect();
    return [r.left + (p.x - cam.x) * cam.s, r.top + (p.y - cam.y) * cam.s];
  });
  await page.mouse.click(x, y);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__app.state.selected)).toBeFalsy();
});

test("province names show zoomed out and give way zoomed in", async ({ page, errors }) => {
  await openApp(page, "l=terrain&v=150,-150,1.2");
  await page.waitForFunction(() => window.__app.placer.boxes.some((b) => b.kind === "neighbor" && /[^성]도$/.test(b.name)));
  await page.goto("about:blank");
  await openApp(page, "l=terrain&v=150,-150,3.2");
  await page.waitForFunction(() => window.__app.placer.boxes.some((b) => b.kind === "neighbor" && b.name === "평양"));
  expect(await page.evaluate(async () => {
    const regions = new Set((await fetch("data/neighbors.json").then((r) => r.json())).regions.map((r) => r.text));
    return window.__app.placer.boxes.filter((b) => b.kind === "neighbor" && regions.has(b.name)).map((b) => b.name);
  })).toEqual([]);
});
