// Number and name formatting shared by the panels, lenses, scenes and share images.

// (one Intl.NumberFormat per precision: toLocaleString with options builds a new one on every call, which made a table
// of 230 cities a third of a second on a phone)
const NF = [];
export const fmt = (n, d = 0) => (n == null || Number.isNaN(n) ? "–" : (NF[d] ||= new Intl.NumberFormat("ko-KR", { maximumFractionDigits: d })).format(Number(n)));
export function fmtKo(n) {
  if (n == null) return "–";
  const a = Math.abs(n);
  if (a >= 1e8) return (n / 1e8).toFixed(a >= 1e9 ? 0 : 1) + "억";
  if (a >= 1e4) return (n / 1e4).toFixed(a >= 1e6 ? 0 : 1).replace(/\.0$/, "") + "만";
  return fmt(n);
}
// 억원 → "12.3조원" / "4,560억원"
export const fmtWon = (eok) => (eok >= 1e4 ? (eok / 1e4).toFixed(eok >= 1e5 ? 0 : 1) + "조원" : fmt(eok) + "억원");
export const fmtYield = (k, v) => (k === "gold" ? fmtWon(v) : k === "food" ? fmt(v) + " ha" : fmt(v) + "명");

// "부산광역시 해운대구" → "부산 해운대구", "세종특별자치시" → "세종"
export const shortName = (name) => name.replace(/특별자치시|특별시|광역시/, "");

// today as 20261130, for file names
export const ymd = (d = new Date()) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;

// the value at fraction p of an ascending array
export const quantile = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
