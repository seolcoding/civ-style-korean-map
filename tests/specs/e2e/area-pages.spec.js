// /area/ pages (tools/build_seo.mjs, generated into dist/ at build time): one per 시군구 and per 행정동, readable
// without the map, with breadcrumbs and JSON-LD, listed in sitemap-areas.xml, and a link that opens the same place on
// the map.
const fs = require("fs"), path = require("path");
const { test, expect, badTokens } = require("../fixtures");
const WEB = path.join(__dirname, "../../../web");
const cities = JSON.parse(fs.readFileSync(path.join(WEB, "data/cities.json"), "utf8"));
const dongs = JSON.parse(fs.readFileSync(path.join(WEB, "data/dongs.json"), "utf8"));
test.skip(!!process.env.CIV_SRC, "area pages exist on the built site only");

const ld = (html) => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].flatMap((m) => [].concat(JSON.parse(m[1])));
const text = (html) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

test("사이트맵에 시군구 230곳과 행정동 전부가 한 번씩", async ({ request }) => {
  const xml = await (await request.get("/sitemap-areas.xml")).text();
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  expect(new Set(locs).size).toBe(locs.length);
  expect(locs.filter((l) => /^\/area\/\d+\/$/.test(l))).toHaveLength(cities.length);
  expect(locs.filter((l) => /^\/area\/\d+\/\d{10}\/$/.test(l))).toHaveLength(dongs.length);
  expect(fs.readFileSync(path.join(WEB, "robots.txt"), "utf8")).toContain("sitemap-areas.xml");
});

for (const id of ["11680", "26350", "47130", "50110"]) test(`시군구 페이지 ${id}: 본문, 순위표, 동 목록, JSON-LD, 지도 링크`, async ({ request }) => {
  const c = cities.find((x) => x.id === id);
  const r = await request.get(`/area/${id}/`);
  expect(r.status()).toBe(200);
  const html = await r.text(), t = text(html);
  expect(html).toContain(`<h1>${c.name} 통계</h1>`);
  expect(html).not.toMatch(/location\.replace/); // a page of its own, not a redirect
  expect(html).toMatch(new RegExp(`<link rel="canonical" href="[^"]*/area/${id}/">`));
  expect(t.split(" ").length, "words").toBeGreaterThan(250);
  expect(badTokens(t)).toEqual([]);
  expect(t).toMatch(/인구 (\([^)]*\) )?[\d,]+명 \d+위/);
  const kinds = ld(html).map((x) => x["@type"]);
  expect(kinds).toEqual(expect.arrayContaining(["BreadcrumbList", "AdministrativeArea"]));
  const own = dongs.filter((d) => d.city === id);
  for (const d of own) expect(html).toContain(`href="/area/${id}/${d.code}/"`);
  expect(html).toContain(`href="/#l=terrain&amp;c=${id}"`);
});

test("행정동 페이지: 동 안 순위와 전국 순위, 형제 동, 상위 시군구 링크", async ({ request }) => {
  for (const d of [dongs[0], dongs[1000], dongs[dongs.length - 1]]) {
    const html = await (await request.get(`/area/${d.city}/${d.code}/`)).text(), t = text(html);
    expect(t).toContain(d.name);
    expect(badTokens(t)).toEqual([]);
    expect(t).toMatch(/전국 순위/);
    expect(html).toContain(`href="/area/${d.city}/"`);
    const area = ld(html).find((x) => x["@type"] === "AdministrativeArea");
    expect(area.identifier).toBe(d.code);
    expect(html).toContain(`href="/#l=terrain&amp;c=${d.city}&amp;d=${d.code}"`);
  }
});

test("목록 페이지에서 시군구로, 지도 링크를 누르면 그 도시가 열린다", async ({ page, errors }) => {
  await page.goto("/area/");
  await expect(page.locator("h1")).toContainText("전국 시·군·구");
  await page.locator('a[href="/area/11110/"]').click();
  await expect(page.locator("h1")).toContainText("종로구");
  await page.locator("a.cta").click();
  await page.waitForFunction(() => window.__app && !document.getElementById("loading"));
  await expect.poll(() => page.evaluate(() => window.__app.state.selected?.id)).toBe("11110");
});
