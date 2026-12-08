"""휴전선 (the Military Demarcation Line) as a land border, not a shore.

The hex grid stops where South Korea's 시군구 stop, a little south of the line, and every tile past the last land tile
was treated as sea: a light-water ring and a coast line ran along the DMZ as if a river divided the peninsula. This
script writes what the map needs to draw it as the land border it is:

  skip  grid tiles off the grid (owner < 0) that are really land near the line: drawn as nothing (not coast water),
        so the land under them shows, and no coast line is drawn against them
  gap   South Korean land between the grid and the line (Natural Earth's South Korea within BAND km of the line),
        filled as quiet land under the grid so nothing reads as water between the two
  mdl   the line itself, drawn as a national border over the map

Real water stays water: the 한강 하구 중립수역 (west of where the line meets the estuary) is left out of both skip and
gap, and Natural Earth's coast decides the sea at the east end.

  uv run python scripts/dmz.py [--ne DIR]   # writes web/data/dmz.json (and its line in web/data/sources.json)

DIR holds Natural Earth 1:10m GeoJSON (public domain), default raw/naturalearth/:
  ne_10m_admin_0_countries.geojson, ne_10m_admin_0_boundary_lines_land.geojson
  (https://github.com/nvkelso/natural-earth-vector/tree/master/geojson)
The grid origin comes from web/data/transport.json (landmarks.Grid), so no build/ directory is needed.
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys

import numpy as np
import shapely
from shapely.geometry import Point, box, shape
from shapely.ops import unary_union

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from landmarks import SQ3, Grid  # noqa: E402

BAND = 12.0  # km either side of the line that is looked at (the grid's last tiles are within a few km of it)
MDL_NAME = "Military Demarcation Line 1953"


def to_world(G, geom):
    return shapely.transform(geom, lambda xy: np.column_stack(G.world(xy[:, 0], xy[:, 1])))


def flat(coords, nd=1):
    return [round(float(v), nd) for p in coords for v in p[:2]]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ne", default=str(ROOT / "raw" / "naturalearth"))
    a = ap.parse_args()
    ne = pathlib.Path(a.ne)
    G = Grid()
    countries = json.loads((ne / "ne_10m_admin_0_countries.geojson").read_text())
    lines = json.loads((ne / "ne_10m_admin_0_boundary_lines_land.geojson").read_text())
    window = box(124.0, 36.8, 130.0, 39.5)
    poly = {f["properties"]["NAME"]: shapely.make_valid(shape(f["geometry"])).intersection(window)
            for f in countries["features"] if f["properties"]["NAME"] in ("North Korea", "South Korea")}
    mdl = unary_union([shape(f["geometry"]) for f in lines["features"] if f["properties"].get("NAME") == MDL_NAME])
    mdl = shapely.line_merge(mdl)
    assert not mdl.is_empty, "no MDL in the boundary lines"

    land_w = to_world(G, unary_union(list(poly.values())))
    south_w = to_world(G, poly["South Korea"])
    mdl_w = to_world(G, mdl)
    # the line starts where 임진강 meets 한강; south-west of that start the two sides face each other across the 한강 하구
    # (중립수역), real water that Natural Earth's coast does not carve out, so that corner is left as it is
    ends = [c for g in getattr(mdl_w, "geoms", [mdl_w]) for c in (g.coords[0], g.coords[-1])]
    x_west, y_west = min(ends)
    band = mdl_w.buffer(BAND).difference(box(-1e4, y_west, x_west, 1e4))

    # grid tiles off the grid that are land near the line
    n = G.cols * G.rows
    rows, cols = np.divmod(np.arange(n), G.cols)
    cx, cy = SQ3 * (cols + 0.5 * (rows & 1)), 1.5 * rows
    x0, y0, x1, y1 = band.bounds
    cand = np.where((G.owner < 0) & (cx >= x0) & (cx <= x1) & (cy >= y0) & (cy <= y1))[0]
    shapely.prepare(band); shapely.prepare(land_w)
    pts = shapely.points(cx[cand], cy[cand])
    skip = cand[shapely.contains(band, pts) & shapely.contains(land_w, pts)]

    # South Korean land between the grid and the line, as quiet land under the grid
    gap = south_w.intersection(band).simplify(0.2)
    rings = []
    for part in getattr(gap, "geoms", [gap]):
        if part.geom_type == "Polygon" and part.area > 0.5:
            rings.append(flat(part.exterior.coords))
    mdl_lines = [flat(g.coords, 2) for g in getattr(mdl_w, "geoms", [mdl_w])]

    out = {"skip": [int(v) for v in np.diff(np.sort(skip), prepend=0)], "gap": rings, "mdl": mdl_lines,
           "source": {"id": "dmz", "name": "Natural Earth 1:10m 국가 경계·군사분계선 (휴전선)", "org": "Natural Earth (퍼블릭 도메인)",
                      "url": "https://www.naturalearthdata.com",
                      "used_for": "휴전선(군사분계선)을 육상 경계로 그리기. 한강 하구 중립수역은 물로 둠."}}
    (ROOT / "web" / "data" / "dmz.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    sf = ROOT / "web" / "data" / "sources.json"  # its line in the sources list (build.py adds it again when it rewrites sources.json)
    sf.write_text(json.dumps([x for x in json.loads(sf.read_text()) if x.get("id") != "dmz"] + [out["source"]], ensure_ascii=False))
    print(len(skip), "tiles drawn as land;", len(rings), "gap rings,", sum(len(r) // 2 for r in rings), "vertices;",
          len(mdl_lines), "line parts,", sum(len(l) // 2 for l in mdl_lines), "vertices; west end x", (round(x_west, 1), round(y_west, 1)))
    # every skipped tile is off the grid and near the line
    assert all(G.owner[i] < 0 for i in skip)
    assert all(Point(cx[i], cy[i]).distance(mdl_w) <= BAND + 1e-6 for i in skip)


if __name__ == "__main__":
    main()
