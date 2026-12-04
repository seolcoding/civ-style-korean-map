// 섬·만 이름 (surround.json labels, overlays.js): island names sit on their island's land tiles, bay names on the sea,
// and zoomed in on the 다도해 the island names show.
const { test, expect, openApp } = require("./fixtures");

test("island labels on land, bay labels on the sea", async ({ page, errors }) => {
  await openApp(page);
  const out = await page.evaluate(async () => {
    const [sur, { pickHex }] = await Promise.all([fetch("data/surround.json").then((r) => r.json()), import("./js/world.js")]);
    const { W } = window.__app, bad = [];
    const names = sur.labels.map((l) => l.text);
    if (new Set(names).size !== names.length) bad.push("duplicate names");
    for (const l of sur.labels) {
      const i = pickHex(W, l.x, l.y), land = i >= 0 && W.owner[i] >= 0;
      if ((l.kind === "land-island" || l.kind === "small-island") && !land) bad.push(`${l.text} is not on land`);
      if (l.kind === "bay" && land) bad.push(`${l.text} is on land`);
    }
    if (sur.labels.filter((l) => l.kind === "small-island").length < 20) bad.push("too few islands");
    return bad;
  });
  expect(out).toEqual([]);
});

test("zoomed in on the 다도해, island names are drawn", async ({ page, errors }) => {
  await openApp(page, "l=terrain&v=200,470,7");
  await page.waitForFunction(() => window.__app.placer.boxes.filter((b) => b.kind === "label" && /도$/.test(b.name)).length >= 3);
});
