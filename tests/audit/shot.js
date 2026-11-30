// Usage: node audit/shot.js <cityName> <out.png>  (needs the app on CIV_URL or :8765)
const { chromium } = require("@playwright/test");
(async () => {
  const [name, out] = process.argv.slice(2);
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto((process.env.CIV_URL || "http://127.0.0.1:8765") + "/index.html");
  await p.waitForFunction(() => window.__app && !document.getElementById("loading"));
  await p.evaluate((n) => { const a = window.__app; a.flyTo(a.cities.find((c) => c.name === n)); }, name);
  await p.waitForTimeout(300); await p.screenshot({ path: out }); await b.close();
})();
