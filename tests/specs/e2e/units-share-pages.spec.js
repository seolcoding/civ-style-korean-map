// 비교 단위 (auto / 시도 / 시군구 / 칸), static share pages /c/<id>/ and /s/<id>/, sitemap, 동 search.
const { test, expect, openApp, badTokens, local } = require("../fixtures");
const ready = (p) => p.waitForFunction(() => window.__app && !document.getElementById("loading"));

test("비교 단위: 버튼마다 지도·범례가 바뀌고 해시 u= 에 남고, 시도 단위에서 누르면 시도 패널", async ({ page, errors }) => {
  await openApp(page, "old_share");
  const seg = page.locator("#legend [data-unit]");
  const units = await seg.evaluateAll((bs) => bs.map((b) => b.dataset.unit));
  expect(units.length).toBeGreaterThanOrEqual(3);
  const problems = [], shots = new Map();
  for (const u of units) {
    await page.locator(`#legend [data-unit="${u}"]`).click();
    await expect(page.locator(`#legend [data-unit="${u}"]`)).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(150);
    const s = (await page.locator("#map").screenshot()).toString("base64");
    if ([...shots.values()].includes(s) && u !== "auto") problems.push(`${u}: map same as another unit`);
    shots.set(u, s);
    if (badTokens(await page.locator("#legend").innerText()).length) problems.push(`${u}: legend ${badTokens(await page.locator("#legend").innerText())}`);
    if (u !== "auto" && !/[#&]u=/.test(page.url())) problems.push(`${u}: hash ${page.url()}`);
  }
  expect(problems).toEqual([]);
  // 시도 view: click on land opens a province panel
  const p = units.find((u) => /^p/.test(u)) || units[1];
  await page.locator(`#legend [data-unit="${p}"]`).click();
  expect(await page.evaluate(() => window.__app.unit)).toMatch(/^p/);
  const box = await page.locator("#map").boundingBox();
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.45);
  await expect(page.locator("#city-panel")).toBeVisible();
  expect(badTokens(await page.locator("#city-panel").innerText())).toEqual([]);
  // the link keeps the unit
  const url = page.url();
  const p2 = await page.context().newPage();
  await p2.goto(url); await ready(p2);
  expect(await p2.evaluate(() => window.__app.unit)).toMatch(/^p/);
});

test("정적 공유 페이지 /c/<id>/ 와 /s/<id>/: 메타가 도시·장면에 맞고, 앱으로 넘어간다", async ({ page, request, errors }) => {
  test.setTimeout(300_000); // 230 pages; slow over the network
  const cities = await (await request.get("/data/cities.json")).json();
  const problems = [];
  for (const c of cities) {
    const r = await request.get(`/c/${c.id}/`);
    if (!r.ok()) { problems.push(`/c/${c.id}/ ${r.status()}`); continue; }
    const html = await r.text();
    const m = (p) => html.match(new RegExp(`<meta (?:property|name)="${p}" content="([^"]*)"`))?.[1];
    if (!m("og:title")?.includes(c.name)) problems.push(`/c/${c.id}/ og:title ${m("og:title")}`);
    if (badTokens(m("og:description") || "").length || !m("og:description")) problems.push(`/c/${c.id}/ og:description ${m("og:description")}`);
    const img = m("og:image");
    if (!img) problems.push(`/c/${c.id}/ no og:image`);
    if (!html.includes(`c=${c.id}`)) problems.push(`/c/${c.id}/ does not hand over to the app`);
  }
  // og images exist (sample)
  for (const c of cities.slice(0, 20)) {
    const html = await (await request.get(`/c/${c.id}/`)).text();
    const img = html.match(/property="og:image" content="([^"]*)"/)?.[1];
    if (img && !(await request.get(local(img))).ok()) problems.push(`/c/${c.id}/ og:image ${img} missing`);
  }
  expect(problems.slice(0, 20)).toEqual([]);
  // a visitor lands on /c/<id>/ and ends up on the map with that city open
  const c = cities.find((x) => x.name.includes("해운대")) || cities[0];
  await page.goto(`/c/${c.id}/`);
  await page.waitForURL(/c=/); await ready(page);
  await expect(page.locator("#city-panel h2")).toHaveText(c.name);
  // scenes
  const scenes = await page.evaluate(() => window.__app.scenes.map((s) => ({ id: s.id, title: s.title })));
  for (const s of scenes) {
    const r = await request.get(`/s/${s.id}/`);
    if (!r.ok()) { problems.push(`/s/${s.id}/ ${r.status()}`); continue; }
    if (!(await r.text()).includes(`s=${s.id}`)) problems.push(`/s/${s.id}/ does not hand over`);
  }
  expect(problems).toEqual([]);
});

test("링크 복사: 기본 렌즈+도시면 /c/<id>/, 손대지 않은 장면이면 /s/<id>/", async ({ page, context, errors }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openApp(page);
  await page.locator("#search").fill("강릉"); await page.keyboard.press("Enter");
  await expect(page.locator("#city-panel")).toBeVisible();
  await page.locator("#city-panel [data-copy]").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/c\/\d+\/$/);
  const id = await page.evaluate(() => window.__app.scenes[0].id);
  await page.evaluate((id) => window.__app.openScene(id), id);
  await page.waitForTimeout(300);
  await page.locator("#btn-link").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`/s/${id}/$`));
});

test("sitemap.xml 은 올바른 XML이고 도시·장면 페이지를 다 담는다", async ({ request }) => {
  const xml = await (await request.get("/sitemap.xml")).text();
  expect(xml).toMatch(/^<\?xml/);
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const cities = await (await request.get("/data/cities.json")).json();
  expect(locs.filter((l) => /\/c\/\d+\/$/.test(l)).length).toBe(cities.length);
  expect(locs.some((l) => /\/s\/[^/]+\/$/.test(l))).toBe(true);
});

test("동 이름으로 검색하면 그 동이 속한 도시가 열린다", async ({ page, request, errors }) => {
  const dongs = await (await request.get("/data/dongs.json")).json();
  test.skip(!dongs, "no dongs");
  await openApp(page);
  await page.locator("#search").fill("서교동");
  const first = page.locator("#search-results li").first();
  await expect(first).toBeVisible();
  await first.click();
  await expect(page.locator("#city-panel")).toBeVisible();
  expect(await page.locator("#city-panel").innerText()).toMatch(/마포|서교/);
});

// Kakao, Facebook and X ignore relative og:url / og:image. Run with CIV_RELEASE=1 once site.json has base_url.
test("출시 직전: 공유 페이지의 og:url·og:image 가 절대 주소다", async ({ request }) => {
  test.skip(!process.env.CIV_RELEASE, "set CIV_RELEASE=1 after the deploy address is decided");
  const problems = [];
  for (const p of ["/index.html", "/c/11110/", "/s/chicken/"]) {
    const html = await (await request.get(p)).text();
    for (const k of ["og:url", "og:image"]) { const v = html.match(new RegExp(`property="${k}" content="([^"]*)"`))?.[1]; if (!/^https:\/\//.test(v || "")) problems.push(`${p} ${k}=${v}`); }
  }
  const xml = await (await request.get("/sitemap.xml")).text();
  if (xml.includes("REPLACE-WITH-BASE-URL")) problems.push("sitemap.xml still has the placeholder address");
  expect(problems).toEqual([]);
});
