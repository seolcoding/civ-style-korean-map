// Playwright suite for the web/ map. It builds the site as it is deployed (tools/build_web.mjs: web/ → dist/ with
// ?v=<hash> script addresses and the stamped service worker) and serves that on its own port, so the tests see what
// production serves and do not depend on the dev server. CIV_SRC=1 serves web/ unbuilt instead.
const { defineConfig } = require("@playwright/test");
const PORT = process.env.CIV_PORT || 8799;
const DIR = process.env.CIV_SRC ? "../web" : "../dist";
module.exports = defineConfig({
  testDir: "./specs",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 4,
  reporter: [["list"], ["json", { outputFile: "test-results/results.json" }]],
  // the production smoke test (specs/smoke) runs only against a deployed site: npx playwright test --grep @smoke
  grepInvert: process.env.CIV_URL ? undefined : /@smoke/,
  use: {
    baseURL: process.env.CIV_URL || `http://127.0.0.1:${PORT}`,
    viewport: { width: 1440, height: 900 },
    screenshot: "only-on-failure",
    trace: "off",
    // page.route() cannot see requests a service worker answers; the PWA spec allows it where it is the subject
    serviceWorkers: "block",
  },
  webServer: process.env.CIV_URL ? undefined : {
    command: `${process.env.CIV_SRC ? "" : "node ../tools/build_web.mjs ../dist && "}python3 -m http.server ${PORT} --bind 127.0.0.1 --directory ${DIR}`,
    url: `http://127.0.0.1:${PORT}/index.html`,
    reuseExistingServer: true,
  },
});
