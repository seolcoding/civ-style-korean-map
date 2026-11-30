// Playwright suite for the web/ map. Serves web/ on its own port so it does not depend on the dev server.
const { defineConfig } = require("@playwright/test");
const PORT = process.env.CIV_PORT || 8799;
module.exports = defineConfig({
  testDir: "./specs",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 4,
  reporter: [["list"], ["json", { outputFile: "test-results/results.json" }]],
  use: {
    baseURL: process.env.CIV_URL || `http://127.0.0.1:${PORT}`,
    viewport: { width: 1440, height: 900 },
    screenshot: "only-on-failure",
    trace: "off",
  },
  webServer: process.env.CIV_URL ? undefined : {
    command: `python3 -m http.server ${PORT} --bind 127.0.0.1`,
    cwd: "../web",
    url: `http://127.0.0.1:${PORT}/index.html`,
    reuseExistingServer: true,
  },
});
