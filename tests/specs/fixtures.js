// Shared fixture: every test fails if the page logs a console error, throws, or a same-origin request fails.
const base = require("@playwright/test");
// Optional data files the app loads with a fallback; a 404 there is by design.
const OPTIONAL = /\/data\/(transport|flows|logos)\.json$/;
// requests to the site under test (local server or CIV_URL) must not fail
const OWN = (u) => u.includes("127.0.0.1") || u.includes("localhost") || (process.env.CIV_URL && u.startsWith(new URL(process.env.CIV_URL).origin));
// Cloudflare Web Analytics, injected by Pages on deployed sites; its beacon is cross-origin and sometimes refused by CORS.
// Not our code, so its console noise never fails a test.
const THIRD_PARTY = /cloudflareinsights\.com/;
const BAD = /NaN|undefined|Infinity|\bnull\b|\[object Object\]/;

// Web fonts come from third-party CDNs; the tests stub them with an empty stylesheet so a slow or blocked CDN can never
// fail or slow a test (the system font stands in, as it does while the real font loads). CIV_URL runs (production
// smoke) keep them real.
const FONT_CDN = /^https:\/\/(cdn\.jsdelivr\.net\/gh\/orioncactus|fonts\.googleapis\.com|fonts\.gstatic\.com)\//;

const test = base.test.extend({
  page: async ({ page }, use) => {
    if (!process.env.CIV_URL) await page.route(FONT_CDN, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
    await use(page);
  },
  errors: async ({ page }, use) => {
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error" && !THIRD_PARTY.test(m.text() + " " + (m.location()?.url || "")) && !(m.text().includes("404") && OPTIONAL.test(m.location()?.url || ""))) errors.push(`console: ${m.text()}`); });
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    page.on("requestfailed", (r) => { if (!/ERR_ABORTED|NS_BINDING_ABORTED|cancelled/i.test(r.failure()?.errorText || "") && OWN(r.url())) errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText || ""}`); });
    page.on("response", (r) => { if (r.status() >= 400 && !OPTIONAL.test(r.url()) && OWN(r.url())) errors.push(`http ${r.status()}: ${r.url()}`); });
    await use(errors);
    base.expect(errors, "console/page errors").toEqual([]);
  },
});

async function openApp(page, hash = "") {
  await page.goto("/index.html" + (hash ? "#" + hash : ""));
  await page.waitForFunction(() => window.__app && !document.getElementById("loading"));
  // the map shows before the deferred data (panels, scenes, timeline); functional tests wait for all of it
  await page.waitForLoadState("networkidle");
}

// A bare address opens on 부산 (world.js homeCamera); tests about the whole country first press "0" (전체 보기)
async function wholeCountry(page) {
  // (draw() paints on the next frame; the placer's boxes are the new view's only after it)
  await page.evaluate(() => { window.__app.fit(); window.__app.draw(); return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); });
}

// Text with leaked JS placeholders, ignoring words such as "annulled".
function badTokens(text) {
  return (text.match(new RegExp(BAD.source, "g")) || []);
}

module.exports = { test, expect: base.expect, openApp, wholeCountry, badTokens };
