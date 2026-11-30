// City banners on the map (the Civ-style name plate with its size chip), shared by the first paint (boot.js) and the
// app's own layout (layoutBanners in app.js), so the plates do not change shape when the app takes over.
import { inkOn } from "./palettes.js";

export const citySize = (pop) => Math.max(1, Math.floor(Math.log2(pop / 1000)) + 1);
export const bannerLabel = (c) => (c.short || c.name).replace(/특별시|광역시|특별자치시/, "");
export const bannerFonts = (big) => ({ name: `${big ? 700 : 600} ${big ? 13 : 11.5}px "Gowun Batang", serif`, fig: `700 ${big ? 11.5 : 10.5}px Pretendard Variable, sans-serif` });

// zoomed out, the 자치구 of one metro share a single banner ("서울", "부산") on the member nearest the group's centroid
export function makeMetros(cities, G) {
  const metros = {};
  for (const c of cities) if (c.metro) {
    const m = (metros[c.metro] ||= { id: "metro:" + c.metro, name: c.metro, short: c.metro, province: c.province, population: 0, centre: c.centre, top: 0, isMetro: true, members: [] });
    m.population += c.population; m.members.push(c);
    if (c.population > m.top) { m.top = c.population; }
  }
  for (const m of Object.values(metros)) {
    const mx = m.members.reduce((a, c) => a + G.cx[c.centre], 0) / m.members.length, my = m.members.reduce((a, c) => a + G.cy[c.centre], 0) / m.members.length;
    m.centre = m.members.reduce((best, c) => ((G.cx[c.centre] - mx) ** 2 + (G.cy[c.centre] - my) ** 2 < (G.cx[best.centre] - mx) ** 2 + (G.cy[best.centre] - my) ** 2 ? c : best)).centre;
  }
  return metros;
}

// size of a plate: the figure chip, then the name
export function measureBanner(ctx, label, fig, big) {
  const f = bannerFonts(big);
  ctx.font = f.name; const tw = ctx.measureText(label).width;
  ctx.font = f.fig; const sizeW = Math.max(18, Math.ceil(ctx.measureText(fig).width) + 9), h = big ? 20 : 17;
  return { tw, sizeW, h, w: tw + sizeW + 12 };
}

// the plate itself: dark body, the province colour under the figure, the name (nacre when it is the open place)
export function paintBanner(ctx, { bx, by, w, h, sizeW, big, fig, label, pc, on }) {
  const f = bannerFonts(big);
  ctx.fillStyle = "rgba(15,23,30,.88)";
  ctx.beginPath(); ctx.roundRect(bx, by, w, h, 4); ctx.fill();
  ctx.fillStyle = pc; ctx.beginPath(); ctx.roundRect(bx, by, sizeW, h, 4); ctx.fill(); ctx.fillRect(bx + sizeW - 4, by, 4, h);
  ctx.fillStyle = inkOn(pc); ctx.font = f.fig; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(fig, bx + sizeW / 2, by + h / 2 + 0.5);
  ctx.font = f.name; ctx.textAlign = "left";
  ctx.fillStyle = on ? "#9fd3c7" : "#e8efe9";
  ctx.fillText(label, bx + sizeW + 6, by + h / 2 + 1);
}
// pin on the centre hex
export function paintPin(ctx, x, y, zs, pc) {
  ctx.fillStyle = pc; ctx.beginPath(); ctx.arc(x, y, Math.min(5, Math.max(2.5, zs * 0.28)), 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(15,23,30,.9)"; ctx.lineWidth = 1.2; ctx.stroke();
}
