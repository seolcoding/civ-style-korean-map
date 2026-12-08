"""Background land around the map: North Korea, China's east coast, western Japan and Tsushima.

These areas carry no statistics. They are drawn as muted land so the peninsula sits in its real surroundings.
Source: Natural Earth 1:10m admin-0 countries (public domain), clipped, simplified and projected to the map's
world coordinates. Sea and island names follow Korean usage (동해, 독도). Writes web/data/surround.json.
"""
import json, pathlib, sys
import numpy as np
import shapely
from shapely.geometry import shape, box

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import layers  # noqa: E402

BBOX = (120.5, 30.5, 135.5, 42.5)  # lon/lat window drawn around the grid
# The drawn world is the rectangle these corners make once projected (surround.json "bounds"). In the map's projection the
# window's meridians and parallels are curves, so land is cut from a wider lon/lat window and then clipped to that
# rectangle in world coordinates: cut at BBOX itself, the land stopped along a slanted line short of the rectangle's
# corners and the furthest zoom-out showed sea where China's coast goes on (west of 산둥, south-west corner).
MARGIN = 4.0  # degrees added around BBOX before the cut
KEEP = {"North Korea": "북한", "China": "중국", "Japan": "일본", "Russia": "러시아"}
# places named on the map (lon, lat, kind): seas, islands that must be findable, neighbours
LABELS = [
    ("동해", 130.6, 37.9, "sea"), ("서해", 124.9, 36.3, "sea"), ("남해", 127.9, 33.9, "sea"), ("대한해협", 129.6, 34.55, "strait"),
    ("독도", 131.8669, 37.2426, "island"), ("울릉도", 130.9057, 37.5044, "island"),
    ("백령도", 124.68, 37.95, "island"), ("대청도", 124.71, 37.83, "island"), ("소청도", 124.76, 37.77, "island"),
    ("연평도", 125.70, 37.67, "island"), ("우도", 125.99, 37.60, "island"),
    ("마라도", 126.268, 33.117, "island"), ("이어도", 125.182, 32.123, "reef"),
    ("대마도", 129.33, 34.42, "foreign-island"),
    ("북한", 126.6, 39.6, "country"), ("중국", 122.0, 37.0, "country"), ("일본", 131.6, 33.6, "country"),
    # 큰 섬 (land on the grid already): the name alone, no mark. Big ones from 3.5×, the rest from 6×
    ("거제도", 128.62, 34.88, "land-island"), ("진도", 126.26, 34.44, "land-island"), ("강화도", 126.45, 37.70, "land-island"),
    ("남해도", 127.92, 34.80, "land-island"), ("안면도", 126.37, 36.50, "land-island"), ("완도", 126.72, 34.32, "land-island"),
    ("돌산도", 127.75, 34.65, "small-island"), ("영종도", 126.50, 37.47, "small-island"), ("대부도", 126.60, 37.25, "small-island"),
    ("교동도", 126.27, 37.78, "small-island"), ("석모도", 126.36, 37.70, "small-island"), ("덕적도", 126.13, 37.23, "small-island"),
    ("한산도", 128.48, 34.77, "small-island"), ("욕지도", 128.26, 34.63, "small-island"), ("사량도", 128.20, 34.84, "small-island"),
    ("매물도", 128.57, 34.63, "small-island"), ("금오도", 127.75, 34.52, "small-island"), ("거문도", 127.31, 34.03, "small-island"),
    ("청산도", 126.87, 34.18, "small-island"), ("보길도", 126.55, 34.15, "small-island"), ("추자도", 126.32, 33.95, "small-island"),
    ("흑산도", 125.43, 34.68, "small-island"), ("홍도", 125.19, 34.68, "small-island"), ("가거도", 125.12, 34.07, "small-island"),
    ("비금도", 125.92, 34.75, "small-island"), ("도초도", 125.94, 34.70, "small-island"), ("하의도", 126.03, 34.60, "small-island"),
    ("임자도", 126.10, 35.08, "small-island"), ("압해도", 126.31, 34.86, "small-island"), ("위도", 126.30, 35.60, "small-island"),
    ("고군산군도", 126.43, 35.82, "small-island"), ("외연도", 126.08, 36.23, "small-island"), ("어청도", 125.98, 36.12, "small-island"),
    ("가파도", 126.27, 33.17, "small-island"),
    # 만·해협 (bays and straits), in the sea
    ("제주해협", 126.55, 33.78, "strait"), ("경기만", 126.35, 37.12, "bay"), ("가로림만", 126.38, 36.95, "bay"),
    ("천수만", 126.44, 36.56, "bay"), ("득량만", 127.20, 34.62, "bay"), ("순천만", 127.50, 34.83, "bay"),
    ("광양만", 127.78, 34.90, "bay"), ("진해만", 128.62, 35.05, "bay"), ("영일만", 129.45, 36.05, "bay"),
]


def main():
    if (ROOT / "build" / "grid.json").exists():
        G = layers.Grid(json.loads((ROOT / "build" / "grid.json").read_text()))
    else:  # the same projection and origin, recovered from web/data (landmarks.Grid)
        from landmarks import Grid
        G = Grid()
    world = lambda lon, lat: G.world(np.asarray(lon, float), np.asarray(lat, float))
    ne = ROOT / "raw" / "naturalearth" / "countries10m.geojson"
    if "--ne" in sys.argv:
        ne = pathlib.Path(sys.argv[sys.argv.index("--ne") + 1])
    gj = json.loads(ne.read_text())
    window = box(BBOX[0] - MARGIN, BBOX[1] - MARGIN, BBOX[2] + MARGIN, BBOX[3] + MARGIN)
    wx0, wy1 = world([BBOX[0]], [BBOX[1]])
    wx1, wy0 = world([BBOX[2]], [BBOX[3]])
    bounds = [round(float(wx0[0]), 1), round(float(wy0[0]), 1), round(float(wx1[0]), 1), round(float(wy1[0]), 1)]
    rect = box(bounds[0] - 2, bounds[1] - 2, bounds[2] + 2, bounds[3] + 2)  # the drawn world, with a sliver past its edges
    to_world = lambda xy: np.column_stack(world(xy[:, 0], xy[:, 1]))  # lon/lat → world units
    assert shapely.transform(window.segmentize(0.1), to_world).contains(rect), "MARGIN too small to cover the drawn world"
    polys = []
    for f in gj["features"]:
        name = f["properties"]["NAME"]
        if name not in KEEP:
            continue
        geom = shapely.make_valid(shape(f["geometry"])).intersection(window)
        if geom.is_empty:
            continue
        geom = geom.simplify(0.004)  # ~400 m
        geom = shapely.transform(geom, to_world)
        geom = shapely.make_valid(geom).intersection(rect)
        parts = list(geom.geoms) if hasattr(geom, "geoms") else [geom]
        for part in parts:
            if part.geom_type != "Polygon" or part.area < 0.2:  # world units are km: drop specks under 0.2 km²
                continue
            xy = np.asarray(part.exterior.coords)
            polys.append({"country": KEEP[name], "ring": [[round(float(a), 1), round(float(b), 1)] for a, b in xy]})
    labels = []
    for text, lon, lat, kind in LABELS:
        x, y = world([lon], [lat])
        labels.append({"text": text, "kind": kind, "x": round(float(x[0]), 1), "y": round(float(y[0]), 1)})
    out = {"polys": polys, "labels": labels,
           "bounds": bounds,
           "source": {"id": "naturalearth", "name": "Natural Earth 1:10m 국가 경계 (주변 지역 배경)", "org": "Natural Earth (퍼블릭 도메인)",
                      "url": "https://www.naturalearthdata.com", "used_for": "북한·중국 동해안·일본 서부 배경 육지. 통계·순위 대상 아님. 바다·섬 이름은 한국 표기(동해, 독도)."}}
    (ROOT / "web" / "data" / "surround.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    print(len(polys), "polygons,", sum(len(p["ring"]) for p in polys), "vertices; labels", len(labels), "bounds", out["bounds"])
    print({c: sum(1 for p in polys if p["country"] == c) for c in KEEP.values()})
    labels_only()  # bay and island names nudged onto sea / land tiles, as --labels does


def labels_only():
    """rewrite just the labels of web/data/surround.json (no build/ or Natural Earth needed: the grid origin comes from
    transport.json via landmarks.Grid)"""
    from landmarks import Grid
    G = Grid()
    f = ROOT / "web" / "data" / "surround.json"
    doc = json.loads(f.read_text())
    doc["labels"] = []
    for text, lon, lat, kind in LABELS:
        x, y = G.world(lon, lat)
        i = G.hex_at(x, y)
        want_sea = kind in ("bay", "strait")  # a narrow bay is often all land tiles: its name goes to the nearest sea tile
        want_land = kind in ("land-island", "small-island")  # and an island's to its nearest land tile
        if (want_sea and i >= 0 and G.owner[i] >= 0) or (want_land and not (i >= 0 and G.owner[i] >= 0)):
            cands = [(dx * dx + dy * dy, x + dx * 0.5, y + dy * 0.5) for dx in range(-12, 13) for dy in range(-12, 13)]
            for _, a, b in sorted(cands):
                j = G.hex_at(a, b)
                if j >= 0 and (G.owner[j] < 0) == want_sea:
                    x, y = a, b
                    break
        doc["labels"].append({"text": text, "kind": kind, "x": round(float(x), 1), "y": round(float(y), 1)})
    f.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")))
    print("labels", len(doc["labels"]))


if __name__ == "__main__":
    labels_only() if "--labels" in sys.argv else main()
