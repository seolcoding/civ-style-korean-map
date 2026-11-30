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
]


def main():
    g = json.loads((ROOT / "build" / "grid.json").read_text())
    G = layers.Grid(g)
    gj = json.loads((ROOT / "raw" / "naturalearth" / "countries10m.geojson").read_text())
    window = box(*BBOX)
    polys = []
    for f in gj["features"]:
        name = f["properties"]["NAME"]
        if name not in KEEP:
            continue
        geom = shapely.make_valid(shape(f["geometry"])).intersection(window)
        if geom.is_empty:
            continue
        geom = geom.simplify(0.004)  # ~400 m
        parts = list(geom.geoms) if hasattr(geom, "geoms") else [geom]
        for part in parts:
            if part.geom_type != "Polygon" or part.area < 2e-5:
                continue
            xy = np.asarray(part.exterior.coords)
            x, y = G.world(xy[:, 0], xy[:, 1])
            polys.append({"country": KEEP[name], "ring": [[round(float(a), 1), round(float(b), 1)] for a, b in zip(x, y)]})
    labels = []
    for text, lon, lat, kind in LABELS:
        x, y = G.world([lon], [lat])
        labels.append({"text": text, "kind": kind, "x": round(float(x[0]), 1), "y": round(float(y[0]), 1)})
    wx0, wy1 = G.world([BBOX[0]], [BBOX[1]])
    wx1, wy0 = G.world([BBOX[2]], [BBOX[3]])
    out = {"polys": polys, "labels": labels,
           "bounds": [round(float(wx0[0]), 1), round(float(wy0[0]), 1), round(float(wx1[0]), 1), round(float(wy1[0]), 1)],
           "source": {"id": "naturalearth", "name": "Natural Earth 1:10m 국가 경계 (주변 지역 배경)", "org": "Natural Earth (퍼블릭 도메인)",
                      "url": "https://www.naturalearthdata.com", "used_for": "북한·중국 동해안·일본 서부 배경 육지. 통계·순위 대상 아님. 바다·섬 이름은 한국 표기(동해, 독도)."}}
    (ROOT / "web" / "data" / "surround.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    print(len(polys), "polygons,", sum(len(p["ring"]) for p in polys), "vertices; labels", len(labels), "bounds", out["bounds"])
    print({c: sum(1 for p in polys if p["country"] == c) for c in KEEP.values()})


if __name__ == "__main__":
    main()
