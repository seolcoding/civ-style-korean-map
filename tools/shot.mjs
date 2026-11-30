// usage: node tools/shot.mjs out.png [hash] [js-to-eval]
import { chromium } from "playwright";
const [out, hash = "", js = ""] = process.argv.slice(2);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
p.on("pageerror", (e) => errs.push(e.message));
p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
await p.goto("http://localhost:8765/" + (hash ? "#" + hash : ""));
await p.waitForFunction(() => window.__app, null, { timeout: 20000 }).catch(() => {});
if (js) await p.evaluate(js);
await p.waitForTimeout(800);
await p.screenshot({ path: out });
console.log(errs.join("\n") || "no errors");
await b.close();
