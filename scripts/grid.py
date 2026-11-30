"""Step 1: administrative units + hex grid reconciliation.

Reads the 행정동 boundaries (vuski/admdongkor, 행안부 codes) and 행정동 resident population (KOSIS DT_1B04005N),
lays a pointy-top hex grid over Korea in EPSG:5179 (UTM-K, metres) and, for every hex, records
  - land share, owning city (largest overlap), owning province
  - population (area-weighted from 행정동)
Writes build/grid.json and build/admin.json.
"""
import json, math, pathlib, re, sys
import numpy as np
import shapely
from shapely.geometry import shape, Polygon
from pyproj import Transformer

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import kosis  # noqa: E402

R = 1000.0  # hex circumradius in metres (area ~2.6 km²): the smallest 자치구 (부산 중구, 2.8 km²) still fills a tile
MIN_LAND = 0.12  # hexes with less land than this are water

# Every 기초자치단체 is a city: 자치구 of 특별시·광역시 (and of the former 광주광역시) included.
# 일반구 (수원시 장안구 …) are not self-governing and stay districts of their 시.
METRO_SIDO = {"11", "26", "27", "28", "29", "30", "31"}
METRO_SHORT = {"11": "서울", "26": "부산", "27": "대구", "28": "인천", "30": "대전", "31": "울산"}

SIDO_SHORT = {"서울특별시": "서울", "부산광역시": "부산", "대구광역시": "대구", "인천광역시": "인천", "광주광역시": "광주",
              "대전광역시": "대전", "울산광역시": "울산", "세종특별자치시": "세종", "경기도": "경기", "강원특별자치도": "강원",
              "충청북도": "충북", "충청남도": "충남", "전북특별자치도": "전북", "전라남도": "전남", "경상북도": "경북",
              "경상남도": "경남", "제주특별자치도": "제주", "전남광주통합특별시": "전남광주"}


def city_key(p):
    """Return (city_id, city_name, district_name or None) for a 행정동 feature's properties."""
    sido, sgg, sggnm = p["sido"], p["sgg"], p["sggnm"]
    if sido == "36":  # 세종 has no 시군구
        return "36110", "세종특별자치시", None
    m = re.match(r"^(.+?시)\s*(.+구)$", sggnm)
    if m:  # 일반구 of a 일반시: 수원시팔달구 -> 수원시
        return sgg[:4] + "0", m.group(1), m.group(2)
    return sgg, sggnm, None


def main():
    gj = json.loads((ROOT / "raw" / "admdong_20261001.geojson").read_text())
    pop_rows = kosis.get("101", "DT_1B04005N", prdSe="M", itmId="T2", objL2="0")
    pop_month = pop_rows[0]["PRD_DE"]
    pop = {r["C1"]: float(r["DT"]) for r in pop_rows}
    # KOSIS 행정동 codes without a boundary of their own → the boundary that holds them (saved for build.py):
    #  - 출장소 (branch offices) are counted apart from their parent 읍면
    #  - dongs split after the boundary vintage (평택 고덕동 → 고덕1동·고덕2동)
    codes = {f["properties"]["adm_cd2"]: f["properties"]["adm_nm"].split()[-1] for f in gj["features"]}
    alias = {}
    for r in pop_rows:
        c, nm = r["C1"], r["C1_NM"]
        if len(c) != 10 or c in codes:
            continue
        cand = [k for k, v in codes.items() if k[:5] == c[:5] and k not in pop and re.match(rf"^{re.escape(v[:-1])}제?\d+{v[-1]}$", nm)]
        if "출장소" in nm:
            cand = [k for k, v in codes.items() if k[:5] == c[:5] and nm.startswith(v)]
        if cand:
            alias[c] = cand[0]
    pop = {}
    for r in pop_rows:
        k = alias.get(r["C1"], r["C1"])
        pop[k] = pop.get(k, 0) + float(r["DT"])
    print(f"  aliased {len(alias)} KOSIS dong codes:", sorted({codes[v] for v in alias.values()})[:12])

    tf = Transformer.from_crs(4326, 5179, always_xy=True)
    dongs, geoms = [], []
    cities, provinces = {}, {}
    missing_pop = []
    for f in gj["features"]:
        p = f["properties"]
        g = shapely.transform(shape(f["geometry"]), lambda xy: np.column_stack(tf.transform(xy[:, 0], xy[:, 1])))
        g = shapely.make_valid(g)
        cid, cname, dist = city_key(p)
        dpop = pop.get(p["adm_cd2"])
        if dpop is None:
            missing_pop.append(p["adm_nm"])
            dpop = 0.0
        provinces.setdefault(p["sido"], {"id": p["sido"], "name": p["sidonm"], "short": SIDO_SHORT.get(p["sidonm"], p["sidonm"])})
        metro = METRO_SHORT.get(p["sido"]) or ("광주" if p["sido"] == "12" and cname.endswith("구") else None)
        c = cities.setdefault(cid, {"id": cid, "name": cname, "province": p["sido"], "metro": metro, "sgg": set(), "stat_sgg": set(),
                                    "districts": {}, "population": 0.0, "area_km2": 0.0})
        c["sgg"].add(p["sgg"])
        c["stat_sgg"].add(p["adm_cd"][:5])
        c["population"] += dpop
        c["area_km2"] += g.area / 1e6
        if dist:
            d = c["districts"].setdefault(dist, {"name": dist, "sgg": p["sgg"], "stat_sgg": p["adm_cd"][:5], "population": 0.0, "area_km2": 0.0})
            d["population"] += dpop
            d["area_km2"] += g.area / 1e6
        dongs.append({"code": p["adm_cd2"], "name": p["adm_nm"], "city": cid, "pop": dpop, "area": g.area})
        geoms.append(g)
    print(f"dongs {len(dongs)}, cities {len(cities)}, provinces {len(provinces)}, dongs without pop {len(missing_pop)}")
    if missing_pop:
        print("  e.g.", missing_pop[:8])

    geoms = np.array(geoms, dtype=object)
    minx, miny, maxx, maxy = shapely.total_bounds(geoms)
    pad = 3 * R
    minx, miny, maxx, maxy = minx - pad, miny - pad, maxx + pad, maxy + pad
    w, h = math.sqrt(3) * R, 1.5 * R
    cols = int((maxx - minx) / w) + 2
    rows = int((maxy - miny) / h) + 2
    print(f"grid {cols}x{rows} = {cols*rows} cells, R={R/1000}km")

    # Hex centres: row 0 at the north; odd rows shifted half a hex east.
    rr, cc = np.divmod(np.arange(rows * cols), cols)
    cx = minx + w * (cc + 0.5 * (rr & 1))
    cy = maxy - h * rr
    ang = np.deg2rad(np.arange(6) * 60 + 30)
    hexes = [Polygon(np.column_stack([x + R * np.cos(ang), y + R * np.sin(ang)])) for x, y in zip(cx, cy)]
    hexes = np.array(hexes, dtype=object)
    hex_area = hexes[0].area

    tree = shapely.STRtree(geoms)
    hi, di = tree.query(hexes, predicate="intersects")
    inter = shapely.area(shapely.intersection(hexes[hi], geoms[di]))
    n = rows * cols
    land = np.zeros(n)
    np.add.at(land, hi, inter)
    land /= hex_area
    popc = np.zeros(n)
    dpop = np.array([d["pop"] for d in dongs])
    darea = np.array([d["area"] for d in dongs])
    np.add.at(popc, hi, dpop[di] * inter / darea[di])

    city_ids = sorted(cities)
    cidx = {c: i for i, c in enumerate(city_ids)}
    dcity = np.array([cidx[d["city"]] for d in dongs])
    # owner = city with the largest overlap
    best = {}
    for h_, c_, a_ in zip(hi, dcity[di], inter):
        cur = best.get(h_)
        acc = cur[1].get(c_, 0) + a_ if cur else a_
        if cur is None:
            best[h_] = [c_, {c_: a_}]
        else:
            cur[1][c_] = acc
            if acc > cur[1][cur[0]]:
                cur[0] = c_
    owner = np.full(n, -1)
    for h_, (c_, _) in best.items():
        if land[h_] >= MIN_LAND:
            owner[h_] = c_
    # A city too small to win any hex (or a lone islet) takes the hex under its largest dong's centre.
    for cid in city_ids:
        k = cidx[cid]
        if (owner == k).any():
            continue
        g = max((g for g, d in zip(geoms, dongs) if d["city"] == cid), key=lambda g: g.area)
        pt = g.representative_point()
        dist = (cx - pt.x) ** 2 + (cy - pt.y) ** 2
        for h_ in np.argsort(dist)[:30]:
            h_ = int(h_)
            if owner[h_] < 0 or (owner == owner[h_]).sum() > 1:  # never take another city's only hex
                break
        print(f"  forcing hex for {cities[cid]['name']} (land {land[h_]:.2f})")
        owner[h_] = k
        land[h_] = max(land[h_], MIN_LAND)
    # population sitting on water hexes goes to the nearest owned hex of the same city
    for h_ in np.where((owner < 0) & (popc > 0))[0]:
        if h_ in best:
            k = best[h_][0]
            cand = np.where(owner == k)[0]
            j = cand[np.argmin((cx[cand] - cx[h_]) ** 2 + (cy[cand] - cy[h_]) ** 2)]
            popc[j] += popc[h_]
        popc[h_] = 0

    # lon/lat of centres for DEM sampling
    inv = Transformer.from_crs(5179, 4326, always_xy=True)
    lon, lat = inv.transform(cx, cy)

    out_cities = []
    for cid in city_ids:
        c = cities[cid]
        k = cidx[cid]
        cells = np.where(owner == k)[0]
        # the city's "centre" hex: most populous hex it owns
        centre = int(cells[np.argmax(popc[cells])])
        out_cities.append({**c, "sgg": sorted(c["sgg"]), "stat_sgg": sorted(c["stat_sgg"]),
                           "districts": sorted(c["districts"].values(), key=lambda d: -d["population"]),
                           "cells": cells.tolist(), "centre": centre})

    # 2026-07 인천 개편: 중구+동구 → 제물포구·영종구, 서구 → 서해구·검단구. Older tables still list the old 구;
    # resolve.py splits their values with these population weights (an approximation).
    legacy = {}
    def dpop_of(cid, pred=lambda nm: True):
        return sum(d["pop"] for d in dongs if d["city"] == cid and pred(d["name"].split()[-1]))
    if "28125" in cities and "28155" in cities:
        east = dpop_of("28125", lambda nm: re.match(r"^(만석|화수|화평|송현|송림|금창)", nm) is not None)  # 옛 동구
        jung_in = dpop_of("28125") - east
        yj = dpop_of("28155")
        legacy["28|중구"] = {"28125": jung_in / (jung_in + yj), "28155": yj / (jung_in + yj)}
        legacy["28|동구"] = {"28125": 1.0}
    if "28275" in cities and "28290" in cities:
        a, b = dpop_of("28275"), dpop_of("28290")
        legacy["28|서구"] = {"28275": a / (a + b), "28290": b / (a + b)}
    print("  legacy splits:", {k: {c: round(w, 3) for c, w in v.items()} for k, v in legacy.items()})

    (ROOT / "build").mkdir(exist_ok=True)
    (ROOT / "build" / "grid.json").write_text(json.dumps({
        "R": R, "cols": cols, "rows": rows, "minx": minx, "maxy": maxy, "hex_area_km2": hex_area / 1e6,
        "land": np.round(land, 3).tolist(), "owner": owner.tolist(), "pop": np.round(popc).tolist(),
        "lon": np.round(lon, 5).tolist(), "lat": np.round(lat, 5).tolist(),
        "city_ids": city_ids, "pop_month": pop_month,
    }))
    # hex <- 행정동 overlap weights, so any 행정동-level variable can be spread onto the grid later
    keep = inter / darea[di] > 1e-4
    (ROOT / "build" / "overlap.json").write_text(json.dumps({
        "alias": alias,
        "dongs": [{k: d[k] for k in ("code", "name", "city", "pop")} | {"area_km2": round(d["area"] / 1e6, 3)} for d in dongs],
        "hex": hi[keep].tolist(), "dong": di[keep].tolist(), "frac": np.round(inter[keep] / darea[di][keep], 5).tolist(),
    }, ensure_ascii=False))
    (ROOT / "build" / "admin.json").write_text(json.dumps({"cities": out_cities, "provinces": provinces, "legacy": legacy}, ensure_ascii=False))
    print(f"land hexes {(owner >= 0).sum()}, total pop on grid {popc.sum():,.0f}")


if __name__ == "__main__":
    main()
