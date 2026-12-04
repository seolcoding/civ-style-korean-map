// "내 위치로": the browser's position → the tile under it → its 동 and city, and 우리 동네 remembered on this device
// (localStorage, nothing is sent anywhere). The search list offers the remembered place first on the next visit.
import { toGrid } from "./geo.js";
import { pickHex } from "./world.js";

const HOME_KEY = "kan.home";
export function loadHome() {
  try { const h = JSON.parse(localStorage.getItem(HOME_KEY) || "null"); return h && typeof h.city === "string" ? h : null; } catch { return null; }
}
export function saveHome(h) { try { localStorage.setItem(HOME_KEY, JSON.stringify(h)); } catch { /* private mode: not remembered */ } }
export function forgetHome() { try { localStorage.removeItem(HOME_KEY); } catch { /* ignore */ } }

// the land tile at lon/lat, or the nearest land tile within two rings (a point on the shore, a pier); -1 if none
export function landCellAt(W, G, lon, lat) {
  const [x, y] = toGrid(lon, lat, W.R), i = pickHex(W, x, y);
  if (i < 0) return -1;
  if (W.owner[i] >= 0) return i;
  let ring = [i]; const seen = new Set(ring);
  for (let d = 0; d < 2; d++) {
    const next = [];
    for (const j of ring) for (const k of G.nb(j)) if (!seen.has(k)) { seen.add(k); next.push(k); }
    const land = next.filter((k) => W.owner[k] >= 0);
    if (land.length) return land.sort((a, b) => Math.hypot(G.cx[a] - x, G.cy[a] - y) - Math.hypot(G.cx[b] - x, G.cy[b] - y))[0];
    ring = next;
  }
  return -1;
}

const WHY = { 1: "위치 권한이 꺼져 있어요. 브라우저 설정에서 이 사이트의 위치를 허용해 주세요.", 2: "지금은 위치를 알 수 없어요. 잠시 뒤에 다시 눌러 주세요.", 3: "위치를 찾는 데 시간이 너무 걸려요. 다시 눌러 주세요." };
// resolves { cell } or { error: message }
export function locate(W, G, geo = typeof navigator !== "undefined" ? navigator.geolocation : null) {
  if (!geo) return Promise.resolve({ error: "이 브라우저는 위치를 알려 주지 않아요. 검색창에서 동네 이름을 쳐 주세요." });
  return new Promise((done) => geo.getCurrentPosition(
    (p) => { const cell = landCellAt(W, G, p.coords.longitude, p.coords.latitude); done(cell >= 0 ? { cell } : { error: "지도 안(대한민국 땅)이 아니라서 찾지 못했어요." }); },
    (e) => done({ error: WHY[e?.code] || WHY[2] }),
    { enableHighAccuracy: false, timeout: 12000, maximumAge: 10 * 60 * 1000 },
  ));
}
