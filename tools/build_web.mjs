#!/usr/bin/env node
// Build the deployable site: web/ → dist/ (or the folder given), with every script and stylesheet address carrying
// the build's content hash (?v=<hash>) so they can be cached for a year (_headers: immutable), and the service worker
// (sw.js, offline + fast repeat visits) stamped with the same hash. web/ itself stays runnable as is (no build step
// for development or for most tests).
//
//   node tools/build_web.mjs [dist]          → prints the hash
//
// One hash for all of js/ and css/: a module's address must be the same wherever it is imported (two addresses would
// be two copies of the module, with two copies of its state), so per-file hashes would have to ripple through every
// importer anyway. Any change to any script or stylesheet therefore renews them all; data/ keeps its own short cache.
import { createHash } from "node:crypto";
import { cpSync, readFileSync, writeFileSync, readdirSync, statSync, rmSync, existsSync } from "node:fs";
import { join, relative, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildAreaPages } from "./build_seo.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "web"), OUT = resolve(process.argv[2] || join(ROOT, "dist"));

const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const code = [...walk(join(SRC, "js")), ...walk(join(SRC, "css")), join(SRC, "index.html"), join(SRC, "sw.js")].filter((p) => /\.(m?js|css|html)$/.test(p)).sort();
const h = createHash("sha256");
for (const p of code) { h.update(relative(SRC, p)); h.update(readFileSync(p)); }
export const BUILD = h.digest("hex").slice(0, 10);
// data/ has its own hash, stamped into sw.js only (__DATA__): a data-only deploy renews the service worker's data cache
// without renaming every script
const hd = createHash("sha256");
for (const p of walk(join(SRC, "data")).sort()) { hd.update(relative(SRC, p)); hd.update(readFileSync(p)); }
export const DATA = hd.digest("hex").slice(0, 10);

// ./x.js, ./vendor/x.mjs in import / export-from / dynamic import()
const SPEC = /((?:\bfrom|\bimport)\s*\(?\s*)(["'])(\.{1,2}\/[^"'?]+\.m?js)\2/g;
export const versionImports = (src, v = BUILD) => src.replace(SPEC, (_, pre, q, p) => `${pre}${q}${p}?v=${v}${q}`);
export const versionHtml = (src, v = BUILD) => src
  .replace(/(<(?:link|script)\b[^>]*?\b(?:href|src)=")((?:js|css)\/[^"?]+\.(?:m?js|css))"/g, (_, pre, p) => `${pre}${p}?v=${v}"`)
  .replace(/<html lang="ko">/, `<html lang="ko" data-build="${v}">`);

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (existsSync(OUT)) rmSync(OUT, { recursive: true, force: true });
  cpSync(SRC, OUT, { recursive: true });
  let n = 0;
  for (const p of walk(join(OUT, "js")).filter((p) => /\.m?js$/.test(p))) { const s = readFileSync(p, "utf8"), t = versionImports(s); if (t !== s) { writeFileSync(p, t); n++; } }
  writeFileSync(join(OUT, "index.html"), versionHtml(readFileSync(join(OUT, "index.html"), "utf8")));
  writeFileSync(join(OUT, "sw.js"), readFileSync(join(OUT, "sw.js"), "utf8").replaceAll("__BUILD__", BUILD).replaceAll("__DATA__", DATA));
  const seo = buildAreaPages({ web: SRC, out: OUT }); // /area/ pages + sitemap-areas.xml (tools/build_seo.mjs)
  console.log(BUILD);
  console.error(`dist: ${relative(ROOT, OUT)} · ${n} modules rewritten · ${seo.pages} area pages · build ${BUILD}`);
}
