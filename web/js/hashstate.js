// View state in the URL hash, so a link reopens the same map: lens, selected city, timeline year and change mode,
// trade-route mode, comparison unit and camera.   #l=density&c=11680&y=2015&m=1&f=commute&u=p&v=187.5,301.2,2.4   (p=41 for a province panel)
// A 행정동 picked inside the open city is d=<its 10-digit code>, next to c=:   #l=terrain&c=11680&d=1168064000
// 도시 뷰 (cityview.js) is view=city next to c=:   #l=terrain&c=11680&view=city&v=...
// usaciv-style links are read too: city=<id> is c=, at=x,y,zoom is v= (written back as c= and v=).
// A curated scene is written as its id alone: #s=gangnam-commute (plus v= if the camera was moved).
// A view that only differs from the default by its lens is written as the bare "#lensid" (also the old format).
export function parseHash(hash) {
  const h = String(hash || "").replace(/^#/, "");
  if (!h) return {};
  const dec = (v) => { try { return decodeURIComponent(v); } catch { return v; } };
  if (!h.includes("=")) return { l: dec(h) };
  const o = {};
  for (const part of h.split("&")) { const k = part.indexOf("="); if (k > 0) o[part.slice(0, k)] = dec(part.slice(k + 1)); }
  if (!o.c && o.city) o.c = o.city; // aliases (usaciv: #city=32820&at=3169,2001,3.52&view=city)
  if (!o.v && o.at) o.v = o.at;
  const st = {};
  if (o.s) st.s = o.s; // a scene id (scenes.js); the scene supplies the rest
  if (o.l) st.l = o.l;
  if (o.c) st.c = o.c;
  if (o.c && /^\d{6,12}$/.test(o.d || "")) st.d = o.d; // a 행정동 of that city
  if (o.c && o.view === "city") st.view = "city"; // 도시 뷰 of that city
  if (o.p) st.p = o.p;
  if (/^\d+(,\d+)*$/.test(o.k || "")) st.k = o.k; // 비교에 담은 시군구 (compare.js)
  if (o.y && Number.isFinite(+o.y)) st.y = +o.y;
  if (o.m === "1") st.m = true;
  if (o.f) st.f = o.f;
  if (o.u === "p" || o.u === "c" || o.u === "h") st.u = o.u; // 비교 단위 fixed by hand (시도 / 시군구 / 칸); absent = by zoom
  if (o.t3 === "0") st.t3 = 0; // 3D 지형 off (terrain3d.js)
  if (o.v) { const a = o.v.split(",").map(Number); if (a.length === 3 && a.every(Number.isFinite) && a[2] > 0) st.v = a; }
  return st;
}

export function formatHash(st) {
  if (st.s) return "#s=" + encodeURIComponent(st.s) + (st.v ? "&v=" + st.v.join(",") : "");
  const parts = [];
  if (st.c) parts.push("c=" + encodeURIComponent(st.c));
  if (st.c && st.d) parts.push("d=" + encodeURIComponent(st.d));
  if (st.c && st.view === "city") parts.push("view=city");
  if (st.p) parts.push("p=" + encodeURIComponent(st.p));
  if (st.y != null) parts.push("y=" + st.y);
  if (st.m) parts.push("m=1");
  if (st.f) parts.push("f=" + encodeURIComponent(st.f));
  if (st.u) parts.push("u=" + st.u);
  if (st.k) parts.push("k=" + st.k);
  if (st.v) parts.push("v=" + st.v.join(","));
  if (st.t3 === 0) parts.push("t3=0");
  if (!parts.length) return "#" + st.l;
  return "#l=" + encodeURIComponent(st.l) + "&" + parts.join("&");
}

// read() returns the current state object; apply(state) restores one. Writes are ignored while a state is being
// applied (and until start() is called), so restoring never rewrites history.
export function initHashState({ read, apply }) {
  let quiet = true, timer = 0;
  function write(push) {
    if (quiet) return;
    clearTimeout(timer);
    const h = formatHash(read());
    if (h === location.hash) return;
    history[push ? "pushState" : "replaceState"](null, "", h);
  }
  function restore(st = parseHash(location.hash)) {
    const was = quiet; quiet = true;
    try { apply(st); } finally { quiet = was; }
  }
  window.addEventListener("popstate", () => { clearTimeout(timer); restore(); });
  return {
    push: () => write(true),
    replace: () => write(false),
    later: () => { if (quiet) return; clearTimeout(timer); timer = setTimeout(() => write(false), 350); }, // camera moves
    restore,
    quietly: (fn) => { const was = quiet; quiet = true; try { return fn(); } finally { quiet = was; } }, // changes that are not a step of history (틀어 두기)
    start: () => { quiet = false; },
  };
}
