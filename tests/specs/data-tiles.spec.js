// tiles/ (core.bin + per-key arrays) must decode to the same values as world3.json.
const { test, expect } = require("@playwright/test");
const T = { int8: [Int8Array, 1], uint8: [Uint8Array, 1], int16: [Int16Array, 2], uint16: [Uint16Array, 2], int32: [Int32Array, 4], uint32: [Uint32Array, 4], float32: [Float32Array, 4] };
const view = (buf, dtype, offset = 0, length) => { const [C, b] = T[dtype]; const ab = buf.buffer.slice(buf.byteOffset + offset, buf.byteOffset + offset + (length ?? (buf.length - offset) / b) * b); return new C(ab); };

test("tiles core.bin 과 키별 배열이 world3.json 과 같다", async ({ request }) => {
  const mr = await request.get("/data/tiles/manifest.json");
  test.skip(!mr.ok(), "no tiles/");
  const M = await mr.json(), w3 = await (await request.get("/data/world3.json")).json();
  const problems = [];
  const core = await (await request.get(`/data/tiles/${M.core.file}`)).body();
  for (const p of M.core.parts) {
    let a = view(core, p.dtype, p.offset, p.length); const b = w3[p.key];
    // delta-coded parts are flagged in the manifest: rebuild before comparing
    // (world3 keeps *_delta keys as deltas too, so those compare as they are)
    if (p.encoding === "delta" && !p.key.endsWith("_delta")) { let s = 0; a = Array.from(a, (d) => (s += d)); }
    if (!b) { problems.push(`core.${p.key}: not in world3`); continue; }
    if (a.length !== b.length) { problems.push(`core.${p.key}: length ${a.length} vs ${b.length}`); continue; }
    const bad = b.findIndex((v, i) => (v ?? -1) !== a[i]);
    if (bad >= 0) problems.push(`core.${p.key}[${bad}]: ${a[bad]} vs ${b[bad]}`);
  }
  for (const [key, A] of Object.entries(M.arrays || {})) {
    const r = await request.get(`/data/tiles/${A.file}`);
    if (!r.ok()) { problems.push(`${key}: ${A.file} ${r.status()}`); continue; }
    const a = view(await r.body(), A.dtype), b = w3[key];
    if (!b) continue; // tile-only key
    if (a.length !== M.n || b.length !== M.n) { problems.push(`${key}: lengths ${a.length}/${b.length} vs n ${M.n}`); continue; }
    const s3 = w3.scale?.[key] ?? 1, st = A.scale ?? 1, nul3 = (w3.nullable || []).includes(key);
    let bad = 0, first;
    for (let i = 0; i < M.n; i++) {
      const vb = nul3 && b[i] === -1 ? null : b[i] == null ? null : b[i] / s3;
      const va = A.nullable && (a[i] === -1 || a[i] === T[A.dtype][0].prototype.constructor.from([-1])[0]) ? null : a[i] / st;
      if ((va == null) !== (vb == null) || (va != null && Math.abs(va - vb) > 1 / Math.min(s3, st) + 1e-9)) { bad++; first ??= `${i}: tile ${va} vs world3 ${vb}`; }
    }
    if (bad) problems.push(`${key}: ${bad} cells differ (e.g. ${first})`);
  }
  expect(problems).toEqual([]);
});
