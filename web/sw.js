// Service worker (registered by js/app.js only on a built site: tools/build_web.mjs stamps __BUILD__ and sets
// <html data-build>). It makes repeat visits fast and the map open offline:
//   - js/ and css/ with ?v=<build>: cache first (an address never changes its content)
//   - data/ (statistics, tiles): the cached copy at once, refreshed in the background (stale-while-revalidate),
//     in a cache named for the hash of data/ (__DATA__, stamped like __BUILD__): when a deploy changes any data file
//     the old copies are dropped and each file is fetched afresh past the HTTP cache once, so a data fix shows on the
//     next visit instead of after a stale first view (and up to an hour of the browser's own cache)
//   - the page itself (navigations): the network first, the cached page when offline
//   - everything else (other sites, the chat API, images): straight to the network
const BUILD = "__BUILD__", SHELL = `kan-shell-${BUILD}`, DATA = "kan-data-__DATA__";
const PRECACHE = ["./", "./index.html", "./site.json", "./manifest.webmanifest"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => (k.startsWith("kan-shell-") && k !== SHELL) || (k.startsWith("kan-data-") && k !== DATA)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

const put = (cache, req, res) => { if (res && res.ok && res.type === "basic") caches.open(cache).then((c) => c.put(req, res)); return res; };

self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then((r) => put(SHELL, "./index.html", r.clone()) && r).catch(() => caches.match(req).then((r) => r || caches.match("./index.html"))));
    return;
  }
  if (/^\/(js|css)\//.test(url.pathname) && url.searchParams.get("v") === BUILD) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => put(SHELL, req, r.clone()) && r)));
    return;
  }
  if (url.pathname.startsWith("/data/")) {
    e.respondWith(caches.open(DATA).then((c) => c.match(req).then((hit) => {
      // (not in this data build's cache yet: ask the server, not the browser's HTTP cache, which may hold the old file)
      const net = fetch(hit ? req : new Request(req, { cache: "no-cache" })).then((r) => { if (r.ok) c.put(req, r.clone()); return r; });
      if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
      return net;
    })));
  }
});
