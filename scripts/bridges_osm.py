"""Fetch the real alignment of each landmark bridge from OpenStreetMap.

  uv run python scripts/bridges_osm.py      # writes scripts/bridges_osm.json (network, ~1 request a second)

For every bridge in scripts/landmarks.py: Nominatim finds the bridge's outline (man_made=bridge) and the ways named
after it; the OSM API then reads everything in that box, and we keep the road or rail ways that are on a bridge or in a
tunnel and either carry the bridge's name (name, bridge:name, tunnel:name) or lie inside its outline. Each kept way
keeps its line and the tags that say what it is (bridge:structure, tunnel, layer). landmarks.py turns these into the
deck, the towers and the tunnel that the map draws, so the build needs no network. © OpenStreetMap contributors, ODbL.
"""
from __future__ import annotations

import json
import math
import pathlib
import time
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent
OUT = ROOT / "bridges_osm.json"
UA = {"User-Agent": "kankan-build/1.0 (civ-style map of Korea; bridge alignments)"}
# parts of a crossing that OSM names apart from the bridge itself
EXTRA = {"거가대교": ["가덕해저터널"]}
KEEP = ("bridge", "bridge:structure", "tunnel", "layer", "highway", "railway", "name", "bridge:name", "tunnel:name")
ROAD_SKIP = ("footway", "cycleway", "path", "steps", "pedestrian", "service", "track", "construction", "proposed")


CACHE = ROOT.parent / "build" / "osm_cache"  # answers kept between runs (the OSM API limits how often we may ask)


def get(url):
    import hashlib
    CACHE.mkdir(parents=True, exist_ok=True)
    f = CACHE / (hashlib.sha1(url.encode()).hexdigest() + ".json")
    if f.exists(): return json.loads(f.read_text())
    for k in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
                body = r.read()
            f.write_bytes(body)
            return json.loads(body)
        except Exception as e:  # noqa: BLE001
            if k == 4: raise
            time.sleep(60 if getattr(e, "code", 0) == 429 else 3 * (k + 1))


def search(q):
    p = {"q": q, "format": "jsonv2", "polygon_geojson": 1, "limit": 50, "dedupe": 0, "countrycodes": "kr"}
    time.sleep(1.1)
    return get("https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode(p))


def inside(pt, ring):
    x, y, c = pt[0], pt[1], False
    for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
        if (y0 > y) != (y1 > y) and x < x0 + (y - y0) * (x1 - x0) / (y1 - y0): c = not c
    return c


def near_ring(pt, ring, m=25):
    """within m metres of the ring's edge (an outline drawn along the deck's edge cuts through its carriageways)"""
    kx = 111320 * math.cos(math.radians(pt[1]))
    for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
        ax, ay, bx, by = (x0 - pt[0]) * kx, (y0 - pt[1]) * 110540, (x1 - pt[0]) * kx, (y1 - pt[1]) * 110540
        dx, dy = bx - ax, by - ay
        t = max(0, min(1, -(ax * dx + ay * dy) / ((dx * dx + dy * dy) or 1)))
        if math.hypot(ax + dx * t, ay + dy * t) < m: return True
    return False


def main():
    import importlib.util
    spec = importlib.util.spec_from_file_location("lm", ROOT / "landmarks.py")
    lm = importlib.util.module_from_spec(spec); spec.loader.exec_module(lm)
    out = {}
    for it in [it for it in lm.L if it["cat"] == "bridge"]:
        names = [it["name"], *EXTRA.get(it["name"], [])]
        rings, pts, tunnels = [], [], []
        for q in names:
            for e in search(q):
                if e.get("osm_type") != "way" or e.get("name") != q: continue
                g = e["geojson"]
                if g["type"] == "Polygon":
                    rings.append(g["coordinates"][0][:-1]); pts += g["coordinates"][0]
                    if e.get("type") == "tunnel": tunnels.append(g["coordinates"][0][:-1])
                elif g["type"] == "LineString": pts += g["coordinates"]
        # the bridge is where its outline is and the ways named after it run (near our own point: another place
        # may share its name)
        lon0, lat0 = (it["lon"] + it["end"][1]) / 2, (it["lat"] + it["end"][0]) / 2
        if rings: lon0, lat0 = sum(p[0] for r in rings for p in r) / sum(map(len, rings)), sum(p[1] for r in rings for p in r) / sum(map(len, rings))
        pts = [p for p in pts if math.hypot((p[0] - lon0) * 91, (p[1] - lat0) * 111) < 12]
        if not pts: print(f"{it['name']}: nothing found"); continue
        if not rings: pts = pts + [[it["lon"], it["lat"]], [it["end"][1], it["end"][0]]]  # our own ends widen the box (OSM may name only part)
        b = [min(p[0] for p in pts) - 0.004, min(p[1] for p in pts) - 0.004, max(p[0] for p in pts) + 0.004, max(p[1] for p in pts) + 0.004]
        time.sleep(3)
        d = get("https://api.openstreetmap.org/api/0.6/map.json?bbox=" + ",".join(f"{v:.5f}" for v in b))
        node = {e["id"]: (e["lon"], e["lat"]) for e in d["elements"] if e["type"] == "node"}
        cand = []
        for e in d["elements"]:
            t = e.get("tags", {})
            if e["type"] != "way" or not (t.get("bridge", "no") != "no" or t.get("tunnel", "no") != "no"): continue
            if not (t.get("railway") in ("rail", "subway", "light_rail") or (t.get("highway") and not t["highway"].endswith("_link") and t["highway"] not in ROAD_SKIP)): continue
            line = [node[n] for n in e["nodes"] if n in node]
            if len(line) >= 2: cand.append((e, t, line))
        # the crossing's main direction: across its outline, or along the ways named after it
        ax_pts = [p for r in rings for p in r] if rings else [p for e, t, line in cand if any(t.get(k) in names for k in ("name", "bridge:name", "tunnel:name")) for p in line] or pts
        a, b = max(((p, q) for p in ax_pts[::max(1, len(ax_pts) // 60)] for q in ax_pts[::max(1, len(ax_pts) // 60)]), key=lambda pq: (pq[0][0] - pq[1][0]) ** 2 + (pq[0][1] - pq[1][1]) ** 2)
        axis = math.atan2((b[1] - a[1]) * 111, (b[0] - a[0]) * 91)

        def along(line):  # does the way run with the crossing (not across it, like a riverside road under it)?
            ang = math.atan2((line[-1][1] - line[0][1]) * 111, (line[-1][0] - line[0][0]) * 91)
            return abs(math.sin(ang - axis)) < 0.5
        km = lambda p, q: math.hypot((p[0] - q[0]) * 91, (p[1] - q[1]) * 111)
        off_axis = lambda p: abs(((p[0] - a[0]) * 91) * math.sin(axis) - ((p[1] - a[1]) * 111) * math.cos(axis))
        keep = {}
        for e, t, line in cand:
            named = any(t.get(k) in names for k in ("name", "bridge:name", "tunnel:name"))
            # a tunnel only inside the crossing's own tunnel outline (others pass under a bridge's ramps)
            rs = rings if t.get("tunnel", "no") == "no" else tunnels
            within = rs and sum(any(inside(p, r) or near_ring(p, r) for r in rs) for p in line) >= 0.7 * len(line)
            if named or (within and along(line)): keep[e["id"]] = (e, t, line)
        # the unnamed rest of the same deck: bridge ways joined end to end with a kept one, running the same way
        grown = True
        while grown:
            grown = False
            ends = {n for e, t, line in keep.values() for n in (e["nodes"][0], e["nodes"][-1])}
            tips = [p for e, t, line in keep.values() for p in (line[0], line[-1])]
            for e, t, line in cand:
                if e["id"] in keep or t.get("bridge", "no") == "no" or t.get("bridge:name", names[0]) not in names: continue
                # joined at a node, or (across a short stretch on an island, like 노들섬) starting near a kept end on the same line
                near = min(km(p, q) for p in (line[0], line[-1]) for q in tips) < 0.5 and max(off_axis(p) for p in line) < 0.15
                if (e["nodes"][0] in ends or e["nodes"][-1] in ends or near) and along(line):
                    keep[e["id"]] = (e, t, line); grown = True
        ways = [{"id": e["id"], "tags": {k: t[k] for k in KEEP if k in t}, "coords": [[round(x, 6), round(y, 6)] for x, y in line]} for e, t, line in keep.values()]
        out[it["name"]] = {"outline": [[[round(x, 6), round(y, 6)] for x, y in r] for r in rings], "ways": sorted(ways, key=lambda w: w["id"])}
        print(f"{it['name']}: {len(rings)} outline(s), {len(ways)} ways", sorted({w['tags'].get('bridge:structure', '-') for w in ways}))
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":"), sort_keys=True))


if __name__ == "__main__":
    main()
