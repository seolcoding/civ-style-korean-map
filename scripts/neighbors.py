"""Neighbouring countries, lightly: the main cities and top-level divisions of 북한, 중국 and 일본 around the map.

They are background only (no statistics, nothing to click), drawn as quiet names and faint dashed province lines over
the muted surrounding land of surround.json. Names are Korean exonyms (국립국어원 외래어 표기법); 대마도 and 동해 keep
their Korean names in surround.json, and 독도 stays a Korean island there.

  uv run python scripts/neighbors.py [--ne DIR]   # writes web/data/neighbors.json

DIR holds Natural Earth 1:10m GeoJSON (public domain), default raw/naturalearth/:
  ne_10m_admin_1_states_provinces.geojson, ne_10m_admin_1_states_provinces_lines.geojson
  (https://github.com/nvkelso/natural-earth-vector/tree/master/geojson)
City points are Natural Earth populated places, written out below so the output does not depend on that file.
The grid origin comes from web/data/transport.json (landmarks.Grid), so no build/ directory is needed.
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys

import numpy as np
import shapely
from shapely.geometry import box, shape

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from landmarks import Grid  # noqa: E402
from surround import BBOX  # noqa: E402

COUNTRY = {"PRK": "북한", "CHN": "중국", "JPN": "일본"}
# top-level divisions named on the map (ISO 3166-2 → Korean name). 평양·라선·상하이 are named as cities instead.
REGIONS = {
    "KP-03": "평안북도", "KP-02": "평안남도", "KP-04": "자강도", "KP-10": "양강도", "KP-09": "함경북도",
    "KP-08": "함경남도", "KP-06": "황해북도", "KP-05": "황해남도", "KP-07": "강원도(북한)",
    "CN-LN": "랴오닝성", "CN-JL": "지린성", "CN-SD": "산둥성", "CN-JS": "장쑤성",
    "JP-40": "후쿠오카현", "JP-41": "사가현", "JP-42": "나가사키현", "JP-43": "구마모토현", "JP-44": "오이타현",
    "JP-45": "미야자키현", "JP-46": "가고시마현", "JP-35": "야마구치현", "JP-32": "시마네현", "JP-34": "히로시마현",
    "JP-31": "돗토리현", "JP-33": "오카야마현", "JP-28": "효고현", "JP-38": "에히메현", "JP-39": "고치현",
    "JP-37": "가가와현", "JP-36": "도쿠시마현",
}
# hand-set anchors where the division's own centre falls outside the window or on a city (lon, lat)
REGION_AT = {"KP-09": (129.55, 41.55), "CN-JL": (126.6, 42.25), "CN-SD": (121.75, 37.05), "CN-JS": (120.55, 32.9),
             "JP-42": (129.9, 32.95), "JP-28": (134.55, 35.05), "CN-LN": (122.6, 41.55)}
# 오사카·고베·옌지 and everything further (도쿄, 베이징) lie outside the drawn world (surround.json bounds), so they are
# left out; main() checks every name sits inside it.
# cities: (Korean name, country, rank, lon, lat). rank 1 = capital or megacity, 2 = big city / provincial seat,
# 3 = the rest. Points from Natural Earth populated places (평성 from its provincial seat's coordinates).
CITIES = [
    ("평양", "북한", 1, 125.75, 39.02), ("개성", "북한", 2, 126.56, 37.96), ("신의주", "북한", 2, 124.42, 40.09),
    ("원산", "북한", 2, 127.43, 39.16), ("함흥", "북한", 2, 127.54, 39.91), ("청진", "북한", 2, 129.79, 41.78),
    ("남포", "북한", 2, 125.45, 38.77), ("평성", "북한", 3, 125.87, 39.25), ("해주", "북한", 3, 125.71, 38.04),
    ("사리원", "북한", 3, 125.76, 38.51), ("강계", "북한", 3, 126.60, 40.97), ("혜산", "북한", 3, 128.19, 41.39),
    ("라선", "북한", 3, 130.40, 42.34), ("김책", "북한", 3, 129.20, 40.67),
    ("상하이", "중국", 1, 121.43, 31.22), ("선양", "중국", 2, 123.45, 41.81), ("다롄", "중국", 2, 121.63, 38.92),
    ("단둥", "중국", 2, 124.39, 40.15), ("칭다오", "중국", 2, 120.33, 36.09), ("옌타이", "중국", 3, 121.40, 37.53),
    ("웨이하이", "중국", 3, 122.10, 37.50), ("잉커우", "중국", 3, 122.28, 40.67), ("안산", "중국", 3, 122.94, 41.12),
    ("난퉁", "중국", 3, 120.92, 31.98), ("퉁화", "중국", 3, 125.75, 41.68),
    ("후쿠오카", "일본", 2, 130.41, 33.60), ("히로시마", "일본", 2, 132.44, 34.39),
    ("기타큐슈", "일본", 2, 130.82, 33.87), ("오카야마", "일본", 2, 133.92, 34.67),
    ("나가사키", "일본", 3, 129.89, 32.76), ("구마모토", "일본", 3, 130.70, 32.80), ("가고시마", "일본", 3, 130.56, 31.59),
    ("오이타", "일본", 3, 131.60, 33.24), ("미야자키", "일본", 3, 131.42, 31.92), ("시모노세키", "일본", 3, 130.95, 33.97),
    ("마쓰에", "일본", 3, 133.07, 35.47), ("돗토리", "일본", 3, 134.23, 35.50), ("마쓰야마", "일본", 3, 132.77, 33.85),
    ("다카마쓰", "일본", 3, 134.04, 34.34), ("고치", "일본", 3, 133.54, 33.56), ("사세보", "일본", 3, 129.72, 33.16),
    ("사가", "일본", 3, 130.30, 33.25),
]
SOURCE = {"id": "neighbors", "name": "Natural Earth 1:10m 1단계 행정구역·인구 밀집지 (이웃 나라 도시·도 이름)",
          "org": "Natural Earth (퍼블릭 도메인)", "url": "https://www.naturalearthdata.com",
          "used_for": "북한·중국·일본의 주요 도시와 도·성·현 이름, 옅은 도 경계. 배경일 뿐 통계·순위 대상 아님. 이름은 한국어 외래어 표기."}


def r1(v):
    return round(float(v), 1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ne", default=str(ROOT / "raw" / "naturalearth"))
    ne = pathlib.Path(ap.parse_args().ne)
    G = Grid()
    window = box(*BBOX)

    adm = json.loads((ne / "ne_10m_admin_1_states_provinces.geojson").read_text())
    regions = []
    for f in adm["features"]:
        code = f["properties"]["iso_3166_2"]
        if code not in REGIONS:
            continue
        if code in REGION_AT:
            lon, lat = REGION_AT[code]
        else:
            part = shapely.make_valid(shape(f["geometry"])).intersection(window)
            pt = max(getattr(part, "geoms", [part]), key=lambda g: g.area).representative_point()
            lon, lat = pt.x, pt.y
        x, y = G.world(lon, lat)
        regions.append({"text": REGIONS[code], "country": COUNTRY[f["properties"]["adm0_a3"]], "x": r1(x), "y": r1(y)})
    regions.sort(key=lambda r: (r["country"], r["text"]))
    assert len(regions) == len(REGIONS), sorted(set(REGIONS.values()) - {r["text"] for r in regions})

    lines_gj = json.loads((ne / "ne_10m_admin_1_states_provinces_lines.geojson").read_text())
    lines = []
    for f in lines_gj["features"]:
        p = f["properties"]
        if p["ADM0_A3"] not in COUNTRY or p["FEATURECLA"] != "Admin-1 boundary":
            continue
        geom = shape(f["geometry"]).intersection(window).simplify(0.004)
        for part in getattr(geom, "geoms", [geom]):
            if part.geom_type != "LineString" or part.length < 0.02:
                continue
            xy = np.asarray(part.coords)
            X, Y = G.world(xy[:, 0], xy[:, 1])
            lines.append([v for a, b in zip(X, Y) for v in (r1(a), r1(b))])
    lines.sort()

    cities = []
    for text, country, rank, lon, lat in CITIES:
        x, y = G.world(lon, lat)
        cities.append({"text": text, "country": country, "rank": rank, "x": r1(x), "y": r1(y)})

    sur = json.loads((ROOT / "web" / "data" / "surround.json").read_text())["bounds"]
    outside = [p["text"] for p in cities + regions if not (sur[0] < p["x"] < sur[2] and sur[1] < p["y"] < sur[3])]
    assert not outside, f"outside the drawn world: {outside}"
    out = {"cities": cities, "regions": regions, "lines": lines, "source": SOURCE}
    (ROOT / "web" / "data" / "neighbors.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    print(len(cities), "cities,", len(regions), "regions,", len(lines), "lines,", sum(len(l) // 2 for l in lines), "vertices")


if __name__ == "__main__":
    main()
