"""The real shape of each landmark bridge, from the OSM ways in scripts/bridges_osm.json (scripts/bridges_osm.py).

landmarks.py calls `geometry(item, grid)` for each bridge and stores what it returns on the landmark:

  path   [[x, y], ...]  the centre line in world units (1 = 1 km), from the bridge's first end to its other end,
                        a point every ~150 m, run on past a shore that the hex map draws further out than the real one
  kinds  "rbbmmmbtt…"   one letter for each stretch between two points: r = road on land (an island it crosses, or the
                        run up to the map's shore), b = deck on piers (approach spans), m = the main spans (the cable-
                        stayed, suspension, arch or truss part), t = tunnel under the sea
  mains  [{"t": "c"|"s", "a": d0, "b": d1, "tw": [d, ...], "h": km}]  each cable-stayed (c) or suspension (s) section:
                        where it starts and ends and where its towers stand, as distances along the path in km, and the
                        towers' real height in km

The carriageways of a bridge are separate OSM ways, a few dozen metres apart; the centre line is fitted through all of
them (a principal curve: points binned by their distance along the current line, then averaged, a few rounds). Tower
positions come from each bridge's published span lengths (SPANS), centred on the section OSM tags as cable-stayed or
suspension, since OSM does not map the towers themselves.
"""
from __future__ import annotations

import json
import math
import pathlib

import numpy as np

OSM = pathlib.Path(__file__).resolve().parent / "bridges_osm.json"
# its line in the site's list of sources (landmarks.py writes it into web/data/sources.json)
SOURCE = {
    "id": "bridges_osm", "name": "다리의 실제 선형·구조 (접속교·주경간·해저터널)",
    "org": "OpenStreetMap 기여자 (ODbL) · 경간 구성은 각 다리의 공개 제원 · scripts/bridges_osm.py, scripts/bridge_geom.py",
    "url": "https://www.openstreetmap.org/copyright",
    "used_for": "랜드마크 다리 20개를 실제 위치대로 해안에서 해안까지 그린 상판·주탑·케이블, 거가대교 침매터널. 주탑 위치는 경간 길이로 계산한 근사.",
}
STEP = 0.15  # km between points of the path

# Main spans, side span to side span in metres, of each cable-stayed (c) or suspension (s) section, in order from the
# bridge's first end (the `lat, lon` in landmarks.py) to its `end`, with the towers' height in metres. `at` places a
# section by the fraction of the bridge where its middle is, for bridges OSM does not split into sections.
# Sources: 한국도로공사·지자체 제원, 학술지(한국강구조학회·대한토목학회) 논문, 각 다리의 위키백과 문서.
SPANS = {
    "올림픽대교": [("c", [150, 150], 88)],                       # one tower of four legs in the middle
    "광안대교": [("s", [200, 500, 200], 116)],
    "부산항대교": [("c", [200, 540, 200], 190)],
    # 가덕도 → 침매터널 → 대죽도 → 중죽도 ─ 2주탑 사장교 ─ 저도 ─ 3주탑 사장교 ─ 거제 장목
    "거가대교": [("c", [222, 475, 222], 158), ("c", [108, 230, 230, 108], 104)],
    "인천대교": [("c", [80, 260, 800, 260, 80], 238)],
    "영종대교": [("s", [125, 300, 125], 107)],
    "서해대교": [("c", [200, 470, 200], 182)],
    "이순신대교": [("s", [357.5, 1545, 357.5], 270, 0.5)],     # OSM tags the whole 3.8 km as suspension
    "남해대교": [("s", [128, 404, 128], 52)],
    "진도대교": [("c", [70, 344, 70], 69)],
    "울산대교": [("s", [1150], 203, 0.5)],                       # a single span: the towers stand on the two shores
    "마창대교": [("c", [200, 400, 200], 164)],
    # 압해도 쪽 3주탑 현수교, 암태도 쪽 2주탑 사장교 (OSM tags the whole 7.2 km as one): placed by where they stand
    "천사대교": [("s", [225, 650, 650, 225], 167, 0.24), ("c", [245, 510, 245], 195, 0.8)],
}


def _resample(line, step=0.02):
    out = []
    for (x0, y0), (x1, y1) in zip(line, line[1:]):
        n = max(1, int(math.hypot(x1 - x0, y1 - y0) / step))
        out += [(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n) for k in range(n)]
    return out + [line[-1]]


def _project(P, poly):
    """distance along `poly` of each point of P (n×2), and the distance to it"""
    A, B = poly[:-1], poly[1:]
    D = B - A
    L = np.hypot(D[:, 0], D[:, 1]); L[L == 0] = 1e-9
    cum = np.concatenate([[0], np.cumsum(L)])
    t = ((P[:, None, 0] - A[None, :, 0]) * D[None, :, 0] + (P[:, None, 1] - A[None, :, 1]) * D[None, :, 1]) / (L ** 2)[None]
    t = np.clip(t, 0, 1)
    qx, qy = A[None, :, 0] + t * D[None, :, 0], A[None, :, 1] + t * D[None, :, 1]
    d = np.hypot(P[:, None, 0] - qx, P[:, None, 1] - qy)
    j = d.argmin(1)
    return cum[j] + t[np.arange(len(P)), j] * L[j], d[np.arange(len(P)), j]


def _centre(P):
    """a principal curve through the points P: start from the line between the two points farthest apart"""
    sub = P[:: max(1, len(P) // 400)]
    i, j = np.unravel_index(np.argmax(((sub[:, None] - sub[None]) ** 2).sum(-1)), (len(sub), len(sub)))
    poly = np.array([sub[i], sub[j]])
    for _ in range(6):
        s, _ = _project(P, poly)
        n = max(2, int(math.ceil(s.max() / STEP)))
        edges = np.linspace(s.min(), s.max(), n + 1)
        k = np.clip(np.searchsorted(edges, s, side="right") - 1, 0, n - 1)
        pts, mid = [], []
        for b in range(n):
            m = k == b
            if m.any(): pts.append(P[m].mean(0)); mid.append(b)
        pts = np.array(pts)
        # keep the true ends: the first and last points along the line
        pts = np.vstack([P[s.argmin()], pts, P[s.argmax()]])
        poly = pts
    # light smoothing of the inner points
    sm = poly.copy()
    sm[1:-1] = (poly[:-2] + 2 * poly[1:-1] + poly[2:]) / 4
    return sm


def geometry(it, G):
    """the path, kinds and main sections of bridge `it` (a landmarks.py item), or None where OSM has nothing"""
    if not OSM.exists(): return None
    ways = json.loads(OSM.read_text()).get(it["name"], {}).get("ways", [])
    if not ways: return None
    P, K = [], []
    for w in ways:
        t = w["tags"]
        kind = "t" if t.get("tunnel", "no") != "no" else "m" if t.get("bridge:structure") in ("cable-stayed", "suspension") else "b"
        for lon, lat in _resample([G.world(lon, lat) for lon, lat in w["coords"]]):
            P.append((lon, lat)); K.append(kind)
    P, K = np.array(P), np.array(K)
    poly = _centre(P)
    # run from the bridge's first end to its other end
    x0, y0 = G.world(it["lon"], it["lat"])
    if math.hypot(*(poly[-1] - (x0, y0))) < math.hypot(*(poly[0] - (x0, y0))): poly = poly[::-1]
    # what each stretch is: the kind of the ways near it (none near: the road over an island between two parts)
    s, _ = _project(P, poly)
    seg = np.hypot(*np.diff(poly, axis=0).T)
    cum = np.concatenate([[0], np.cumsum(seg)])
    kinds = []
    for a, b in zip(cum[:-1], cum[1:]):
        m = (s >= a - 1e-6) & (s <= b + 1e-6)
        if not m.any(): kinds.append("r"); continue
        vals, cnt = np.unique(K[m], return_counts=True)
        kinds.append(str(vals[cnt.argmax()]))
    # gaps wider than 300 m in the samples: an island between two parts where the hex map has sea (거가대교's
    # 대죽도·중죽도·저도), else a stretch OSM names otherwise (a junction on the bank) that is still the deck
    ss = np.sort(s)
    for g0, g1 in zip(ss[:-1], ss[1:]):
        if g1 - g0 > 0.3:
            for j, (a, b) in enumerate(zip(cum[:-1], cum[1:])):
                if a >= g0 - 0.05 and b <= g1 + 0.05:
                    c = G.hex_at(*((poly[j] + poly[j + 1]) / 2))
                    kinds[j] = "r" if c < 0 or G.owner[c] < 0 else "b"
    for j, k in enumerate(kinds):  # (an empty bin inside a part, too)
        if k == "r" and 0 < j < len(kinds) - 1:
            c = G.hex_at(*((poly[j] + poly[j + 1]) / 2))
            if c >= 0 and G.owner[c] >= 0: kinds[j] = "b"
    path = [list(map(float, p)) for p in poly]
    # the hex map's coast is not the real one: run each end on to the nearest land hex (at most 4 km), so the deck
    # always starts and ends on land
    def land(x, y):
        c = G.hex_at(x, y)
        return c >= 0 and G.owner[c] >= 0
    for end in (0, 1):
        p, q = (path[0], path[1]) if end == 0 else (path[-1], path[-2])
        if land(*p): continue
        dx, dy = p[0] - q[0], p[1] - q[1]
        L = math.hypot(dx, dy) or 1
        for k in range(1, 41):
            x, y = p[0] + dx / L * 0.1 * k, p[1] + dy / L * 0.1 * k
            if land(x, y):
                run = 0.1 * k + 0.25  # a little onto it, a point every STEP
                m = max(1, math.ceil(run / STEP))
                pts = [[p[0] + dx / L * run * q / m, p[1] + dy / L * run * q / m] for q in range(1, m + 1)]
                if end == 0: path[:0] = pts[::-1]; kinds[:0] = ["r"] * m
                else: path += pts; kinds += ["r"] * m
                break
    cum = [0.0]
    for (ax, ay), (bx, by) in zip(path, path[1:]): cum.append(cum[-1] + math.hypot(bx - ax, by - ay))
    total = cum[-1]
    # the cable-stayed and suspension sections: where the ways OSM tags so lie along the path (clusters of their
    # samples), measured on the final path
    sm, _ = _project(P[K == "m"], np.array(path)) if (K == "m").any() else (np.array([]), None)
    sm, runs = np.sort(sm), []
    for v in sm:
        if runs and v - runs[-1][1] < 0.3: runs[-1][1] = float(v)
        else: runs.append([float(v), float(v)])
    runs = [r for r in runs if r[1] - r[0] > 0.1]
    mains = []
    spec = SPANS.get(it["name"])
    if spec is None and runs:  # untabled: two towers, side spans 0.4 of the main span
        spec = [("c" if it["sprite"] == "cable" else "s", [0.4, 1, 0.4], 0) for _ in runs]
    for n, sp in enumerate(spec or []):
        kind, spans, h = sp[0], sp[1], sp[2]
        if len(sp) > 3: mid = total * sp[3]
        elif n < len(runs): mid = (runs[n][0] + runs[n][1]) / 2
        else: mid = total / 2
        span_km = [v / 1000 for v in spans]
        if not h: span_km = [v * (runs[n][1] - runs[n][0]) / sum(spans) for v in spans]; h = 1000 * max(span_km) * 0.3
        a = mid - sum(span_km) / 2
        if len(span_km) == 1: tw = [a, a + span_km[0]]
        else:  # towers stand at the ends of the main spans (side spans may rest on lower piers between)
            big = [v >= 0.6 * max(span_km) for v in span_km]
            tw = [a + sum(span_km[:q]) for q in range(1, len(span_km)) if big[q - 1] or big[q]]
        mains.append({"t": kind, "a": round(a, 3), "b": round(a + sum(span_km), 3), "tw": [round(v, 3) for v in tw], "h": round(h / 1000, 3)})
    # the main spans are exactly the sections' stretches, the rest of the deck is approach (OSM sometimes tags a
    # whole bridge as cable-stayed or suspension, or tags nothing)
    if mains:
        for q in range(len(kinds)):
            if kinds[q] in "bm":
                c0, c1 = cum[q], cum[q + 1]  # main where a section covers a good part of it (towers at its ends too)
                kinds[q] = "m" if any(min(m["b"], c1) - max(m["a"], c0) > 0.3 * (c1 - c0) for m in mains) else "b"
    return {"path": [[round(x, 3), round(y, 3)] for x, y in path], "kinds": "".join(kinds), "mains": mains, "length": round(total, 2)}
