"""실사 3D 바닥판: 해운대 일대의 땅·모래사장·녹지·물·길을 OpenStreetMap(ODbL)에서 받아
web/data/real3d/<spot>.json 으로 만든다. 건물은 브라우저가 브이월드 3D 타일에서 바로 받으므로 여기서는
그 아래 깔리는 바닥만 만든다 (브이월드 3D 타일에는 지형·바다가 없다). 땅 높이는 Terrarium 고도 타일(SRTM)에서
DEM_STEP 간격 격자로 뽑아, 언덕 위 건물이 떠 보이지 않게 바닥을 같이 올린다.

좌표는 원점(o) 기준 동쪽 x, 북쪽 y (m), 0.5 m 단위로 반올림. 해안선은 OSM 관례(육지가 왼쪽)대로
경계 상자를 해안선으로 잘라 육지 조각을 고른다.

  uv run python scripts/real3d.py            # Overpass 에서 받아 raw/osm/real3d_<spot>.json 에 두고 변환
  uv run python scripts/real3d.py --cached   # 받아 둔 원본만 변환
"""
import json, math, pathlib, sys, time
import io
import numpy as np
import requests
from PIL import Image
from shapely.geometry import LineString, Polygon, MultiPolygon, box, Point
from shapely.ops import linemerge, split, unary_union

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / "raw" / "osm"
OUT = ROOT / "web" / "data" / "real3d"
MIRRORS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
           "https://overpass.kumi.systems/api/interpreter"]

# 장소: 경계 상자(남, 서, 북, 동), 원점, 육지·바다 표본점, 이름표
SPOTS = {
    "haeundae": {
        "name": "해운대",
        "city": "해운대구",
        "bbox": (35.149, 129.128, 35.172, 129.182),
        "origin": (35.1600, 129.1560),
        "land": (35.1635, 129.1590),  # 해운대역 앞
        "sea": (35.1520, 129.1650),
        "labels": [
            {"name": "해운대해수욕장", "lat": 35.1587, "lon": 129.1604, "kind": "beach", "view": {"azimuth": 330, "tilt": 62, "distance": 1300}},
            {"name": "동백섬", "lat": 35.1530, "lon": 129.1520, "kind": "park", "view": {"azimuth": 20, "tilt": 55, "distance": 900}},
            {"name": "누리마루 APEC하우스", "lat": 35.1528, "lon": 129.1527, "kind": "place"},
            {"name": "마린시티", "lat": 35.1560, "lon": 129.1445, "kind": "town", "view": {"azimuth": 300, "tilt": 60, "distance": 1300}},
            {"name": "엘시티", "lat": 35.1606, "lon": 129.1690, "kind": "tower", "view": {"azimuth": 20, "tilt": 70, "distance": 1500}},
            {"name": "미포", "lat": 35.1590, "lon": 129.1735, "kind": "place"},
            {"name": "해운대역", "lat": 35.1638, "lon": 129.1588, "kind": "station"},
            {"name": "수영만 요트경기장", "lat": 35.1625, "lon": 129.1355, "kind": "place"},
            {"name": "광안대교", "lat": 35.1520, "lon": 129.1320, "kind": "bridge"},
            {"name": "수영강", "lat": 35.1660, "lon": 129.1300, "kind": "water"},
        ],
        # 처음 카메라: 바다(남남동) 위에서 해수욕장과 엘시티를 바라본다
        "view": {"target": [0, 0, 150], "azimuth": 345, "tilt": 60, "distance": 2600},
    },
}

DEM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
DEM_Z, DEM_STEP = 15, 20  # Terrarium zoom, ground grid spacing (m)


def dem_sampler(bbox):
    """Terrarium 고도 타일(SRTM 기반, AWS Open Data)을 이어 붙여 (위도, 경도) → 높이(m) 를 쌍선형으로 돌려준다."""
    S, W, N, E = bbox
    n = 2 ** DEM_Z
    tx = lambda lon: (lon + 180) / 360 * n
    ty = lambda lat: (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    x0, x1, y0, y1 = int(tx(W)), int(tx(E)), int(ty(N)), int(ty(S))
    cache = RAW.parent / "terrarium"
    cache.mkdir(parents=True, exist_ok=True)
    rows = []
    for y in range(y0, y1 + 1):
        row = []
        for x in range(x0, x1 + 1):
            f = cache / f"{DEM_Z}_{x}_{y}.png"
            if not f.exists():
                f.write_bytes(requests.get(DEM_URL.format(z=DEM_Z, x=x, y=y), timeout=60).content)
            a = np.asarray(Image.open(f).convert("RGB"), dtype=np.float64)
            row.append(a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768)
        rows.append(np.hstack(row))
    H = np.vstack(rows)

    def at(lat, lon):
        px, py = (tx(lon) - x0) * 256 - 0.5, (ty(lat) - y0) * 256 - 0.5
        i, j = int(math.floor(py)), int(math.floor(px))
        fy, fx = py - i, px - j
        i, j = max(0, min(H.shape[0] - 2, i)), max(0, min(H.shape[1] - 2, j))
        return (H[i, j] * (1 - fx) + H[i, j + 1] * fx) * (1 - fy) + (H[i + 1, j] * (1 - fx) + H[i + 1, j + 1] * fx) * fy
    return at


ROADS = {"motorway": 3, "trunk": 3, "primary": 3, "secondary": 2, "tertiary": 2, "residential": 1,
         "unclassified": 1, "living_street": 1, "service": 0, "pedestrian": 0, "footway": 0}


def queries(s):
    """나눠 묻는다: 한 번에 다 물으면 공개 Overpass 서버가 시간 초과를 낸다."""
    b = ",".join(map(str, s["bbox"]))
    parts = [
        ['way["natural"="coastline"]'],
        ['way["natural"~"^(beach|sand|wood|scrub|water)$"]', 'relation["natural"~"^(beach|water|wood)$"]'],
        ['way["leisure"~"^(park|garden|pitch|golf_course|marina)$"]', 'relation["leisure"="park"]',
         'way["landuse"~"^(grass|forest|recreation_ground|cemetery|railway)$"]'],
        [f'way["highway"~"^({"|".join(ROADS)})$"]'],
        ['way["railway"~"^(rail|subway|light_rail)$"]', 'way["man_made"~"^(pier|breakwater|groyne)$"]',
         'way["waterway"~"^(river|stream|canal)$"]'],
    ]
    return [f"[out:json][timeout:90];({''.join(f'{x}({b});' for x in p)});out geom;" for p in parts]


def fetch(spot, s):
    f = RAW / f"real3d_{spot}.json"
    if "--cached" in sys.argv and f.exists():
        return json.loads(f.read_text())
    RAW.mkdir(parents=True, exist_ok=True)
    els, seen = [], set()
    for q in queries(s):
        for attempt in range(9):
            url = MIRRORS[attempt % len(MIRRORS)]
            try:
                r = requests.post(url, data={"data": q}, headers={"User-Agent": "kankan-korea/0.1 (real3d ground)"}, timeout=150)
                if r.status_code == 200 and r.content.startswith(b"{"):
                    break
                print(url, "HTTP", r.status_code)
            except requests.RequestException as e:
                print(url, e)
            time.sleep(5)
        else:
            raise RuntimeError("overpass failed")
        for e in r.json()["elements"]:
            if (e["type"], e["id"]) not in seen:
                seen.add((e["type"], e["id"]))
                els.append(e)
    d = {"elements": els}
    f.write_text(json.dumps(d))
    return d


def build(spot, s):
    lat0, lon0 = s["origin"]
    kx = math.cos(math.radians(lat0)) * 6371008.8 * math.pi / 180
    ky = 6371008.8 * math.pi / 180
    xy = lambda lat, lon: ((lon - lon0) * kx, (lat - lat0) * ky)
    S, W, N, E = s["bbox"]
    frame = box(*xy(S, W), *xy(N, E))
    els = fetch(spot, s)["elements"]

    def line(el):
        return [xy(p["lat"], p["lon"]) for p in el.get("geometry", []) if p]

    def polys(el):
        """way: 닫힌 고리 하나, relation: outer 고리들을 이어 붙인 다각형들 (inner 는 빼고)."""
        if el["type"] == "way":
            pts = line(el)
            return [Polygon(pts)] if len(pts) >= 4 and pts[0] == pts[-1] else []
        outer = [LineString([xy(p["lat"], p["lon"]) for p in m["geometry"]]) for m in el.get("members", []) if m.get("role") == "outer" and m.get("geometry")]
        inner = [LineString([xy(p["lat"], p["lon"]) for p in m["geometry"]]) for m in el.get("members", []) if m.get("role") == "inner" and m.get("geometry")]
        out = []
        merged = linemerge(outer) if outer else None
        for g in (getattr(merged, "geoms", [merged]) if merged else []):
            if g.is_ring:
                out.append(Polygon(g.coords))
        holes = [Polygon(g.coords) for g in (getattr(linemerge(inner), "geoms", [linemerge(inner)]) if inner else []) if g.is_ring]
        if holes:
            out = [p.difference(unary_union(holes)) for p in out]
        return out

    # 육지: 경계 상자를 해안선으로 자른 조각 중 해안선의 왼쪽(육지)에 있는 것 + 상자 안의 닫힌 섬
    coast = [LineString(line(e)) for e in els if e["tags"].get("natural") == "coastline" and len(line(e)) > 1]
    merged = linemerge(coast)
    segs = list(getattr(merged, "geoms", [merged]))
    islands = [Polygon(g.coords) for g in segs if g.is_ring]
    open_lines = [g for g in segs if not g.is_ring]
    pieces = [frame]
    for ln in open_lines:
        nxt = []
        for p in pieces:
            nxt.extend(split(p, ln).geoms if p.intersects(ln) else [p])
        pieces = nxt
    land_pt, sea_pt = Point(*xy(*s["land"])), Point(*xy(*s["sea"]))

    def is_land(p):
        if p.contains(land_pt):
            return True
        if p.contains(sea_pt):
            return False
        # 조각 경계에 닿은 해안선의 방향으로 판단: 해안선 위 한 점에서 왼쪽으로 조금 간 점이 조각 안이면 육지
        for ln in open_lines:
            if p.boundary.intersection(ln).length > 1:
                c = list(ln.coords)
                for a, b in zip(c, c[1:]):
                    mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
                    dx, dy = b[0] - a[0], b[1] - a[1]
                    d = math.hypot(dx, dy) or 1
                    q = Point(mx - dy / d * 2, my + dx / d * 2)
                    if frame.contains(q) and p.boundary.distance(Point(mx, my)) < 0.5:
                        return p.contains(q)
        return False

    land = unary_union([p for p in pieces if is_land(p)] + [i.intersection(frame) for i in islands])

    def rings(geom, tol=1.0, min_area=80):
        out = []
        for g in getattr(geom, "geoms", [geom]):
            if not isinstance(g, Polygon) or g.is_empty or g.area < min_area:
                continue
            g = g.simplify(tol, preserve_topology=True)
            out.append([[[round(x * 2) / 2, round(y * 2) / 2] for x, y in r.coords[:-1]] for r in [g.exterior, *g.interiors]])
        return out

    def area_of(pred, tol=1.0):
        gs = []
        for e in els:
            if pred(e["tags"]):
                gs.extend(p.buffer(0) for p in polys(e))
        g = unary_union(gs).intersection(frame) if gs else Polygon()
        return g

    t = lambda k, *v: (lambda tg: tg.get(k) in v)
    beach = area_of(lambda tg: tg.get("natural") in ("beach", "sand"))
    green = area_of(lambda tg: tg.get("leisure") in ("park", "garden", "golf_course") or tg.get("landuse") in ("grass", "forest", "recreation_ground", "cemetery") or tg.get("natural") in ("wood", "scrub")).intersection(land)
    water = area_of(lambda tg: tg.get("natural") == "water")
    pitch = area_of(lambda tg: tg.get("leisure") == "pitch")
    piers = [e for e in els if e["tags"].get("man_made") in ("pier", "breakwater", "groyne")]

    roads = []
    for e in els:
        tg = e["tags"]
        cls = ROADS.get(tg.get("highway")) if "highway" in tg else (4 if tg.get("railway") in ("rail", "subway", "light_rail") and tg.get("tunnel") != "yes" and tg.get("layer", "0")[:1] != "-" else None)
        if cls is None or tg.get("tunnel") == "yes" or tg.get("area") == "yes":
            continue
        g = LineString(line(e)).intersection(frame)
        for ln in getattr(g, "geoms", [g]):
            if isinstance(ln, LineString) and ln.length > 3:
                ln = ln.simplify(0.8)
                roads.append({"c": cls, "b": 1 if tg.get("bridge") == "yes" else 0, "p": [[round(x * 2) / 2, round(y * 2) / 2] for x, y in ln.coords]})
    pier_lines = []
    for e in piers:
        pts = line(e)
        if len(pts) > 1:
            g = LineString(pts).intersection(frame)
            for ln in getattr(g, "geoms", [g]):
                if isinstance(ln, LineString) and ln.length > 3:
                    pier_lines.append([[round(x * 2) / 2, round(y * 2) / 2] for x, y in ln.simplify(0.8).coords])

    labels = []
    for L in s["labels"]:
        x, y = xy(L["lat"], L["lon"])
        lab = {**{k: v for k, v in L.items() if k not in ("lat", "lon")}, "x": round(x), "y": round(y)}
        if "view" in L:
            lab["view"] = {"target": [round(x), 0, round(y)], **L["view"]}
        labels.append(lab)
    x0, y0, x1, y1 = frame.bounds
    # 땅 높이: DEM_STEP 간격 격자, 0.5 m 단위 정수. 바다(육지 밖) 점은 -6 으로 눌러 바다 밑으로 보낸다.
    from shapely import prepared
    at = dem_sampler(s["bbox"])
    land_p = prepared.prep(land.buffer(DEM_STEP * 0.75))
    gw, gh = int((x1 - x0) // DEM_STEP) + 1, int((y1 - y0) // DEM_STEP) + 1
    z = []
    for r in range(gh):  # north → south rows
        y = y1 - r * DEM_STEP
        for c in range(gw):
            x = x0 + c * DEM_STEP
            h = max(0.5, at(lat0 + y / ky, lon0 + x / kx)) if land_p.contains(Point(x, y)) else -6
            z.append(int(round(h * 2)))
    return {
        "spot": spot, "name": s["name"], "city": s["city"],
        "origin": {"lat": lat0, "lon": lon0},
        "extent": [round(x0), round(y0), round(x1), round(y1)],
        "view": s["view"],
        "dem": {"x0": round(x0), "y1": round(y1), "step": DEM_STEP, "w": gw, "h": gh, "unit": 0.5, "z": z},
        "land": rings(land), "beach": rings(beach), "green": rings(green, 1.5, 300), "water": rings(water),
        "pitch": rings(pitch, 1, 200), "piers": pier_lines, "roads": roads, "labels": labels,
        "attribution": {
            "buildings": "3D 건물: 브이월드 (국토교통부 공간정보 오픈플랫폼)",
            "ground": "바닥(해안선·모래사장·녹지·길): © OpenStreetMap 기여자 (ODbL) · 땅 높이: Terrarium 고도 타일 (SRTM, AWS Open Data)",
        },
    }


SOURCE = {
    "id": "real3d", "name": "실사 3D: 브이월드 3D 건물 (OGC 3D Tiles, LoD4 실사 모델·LoD1 덩어리) · 바닥과 땅 높이",
    "org": "국토교통부 공간정보 오픈플랫폼 브이월드 · OpenStreetMap 기여자 (ODbL) · Terrarium 고도 타일 (SRTM, AWS Open Data)",
    "url": "https://www.vworld.kr",
    "used_for": "해운대구 패널의 ‘실사 3D’. 건물은 브이월드에서 그때그때 받아 그리고(저장하지 않음), 바닥의 해안선·모래사장·녹지·길은 OSM, 땅 높이는 20 m 격자 DEM. scripts/real3d.py",
}


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    sf = ROOT / "web" / "data" / "sources.json"
    srcs = [x for x in json.loads(sf.read_text()) if x.get("id") != SOURCE["id"]] + [SOURCE]
    sf.write_text(json.dumps(srcs, ensure_ascii=False))
    for spot, s in SPOTS.items():
        d = build(spot, s)
        f = OUT / f"{spot}.json"
        f.write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")))
        print(spot, f"{f.stat().st_size / 1024:.0f} KB", {k: len(d[k]) for k in ("land", "beach", "green", "water", "roads", "piers")})
