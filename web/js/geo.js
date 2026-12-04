// Longitude/latitude → the map's grid units, for "내 위치로". The grid (scripts/grid.py) is laid in EPSG:5179
// (UTM-K: GRS80, Transverse Mercator at 38°N 127.5°E, k0 0.9996, false origin 1,000,000 / 2,000,000 m) with hexes of
// R metres; x grows east from MINX, y grows south from MAXY, both in units of R. MINX/MAXY are the grid's origin as
// scripts/landmarks.py recovers it from the stations in transport.json (tests/specs/geo.spec.js checks it still does).
const A = 6378137, F = 1 / 298.257222101, K0 = 0.9996, LAT0 = 38, LON0 = 127.5, FE = 1e6, FN = 2e6;
export const MINX = 743102.5, MAXY = 2071804.6;
const E2 = F * (2 - F), EP2 = E2 / (1 - E2), RAD = Math.PI / 180;
const meridian = (p) => A * ((1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256) * p - (3 * E2 / 8 + 3 * E2 ** 2 / 32 + 45 * E2 ** 3 / 1024) * Math.sin(2 * p)
  + (15 * E2 ** 2 / 256 + 45 * E2 ** 3 / 1024) * Math.sin(4 * p) - (35 * E2 ** 3 / 3072) * Math.sin(6 * p));
const M0 = meridian(LAT0 * RAD);

// EPSG:4326 → EPSG:5179 metres (Snyder's series; well under a metre across Korea)
export function utmk(lon, lat) {
  const p = lat * RAD, l = (lon - LON0) * RAD;
  const s = Math.sin(p), c = Math.cos(p), t = Math.tan(p);
  const N = A / Math.sqrt(1 - E2 * s * s), T = t * t, C = EP2 * c * c, Aa = l * c;
  const x = FE + K0 * N * (Aa + (1 - T + C) * Aa ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * EP2) * Aa ** 5 / 120);
  const y = FN + K0 * (meridian(p) - M0 + N * t * (Aa * Aa / 2 + (5 - T + 9 * C + 4 * C * C) * Aa ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * EP2) * Aa ** 6 / 720));
  return [x, y];
}

// lon/lat → grid units (the space G.cx/G.cy live in)
export function toGrid(lon, lat, R = 1000) {
  const [x, y] = utmk(lon, lat);
  return [(x - MINX) / R, (MAXY - y) / R];
}
