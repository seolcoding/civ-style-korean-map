"""Point and line layers on the hex grid: wonders (UNESCO sites), national heritage, rivers, national parks,
universities, power plants, airports, ports, rail stations, places of worship. Used by build.py."""
import json, math, pathlib, re
import numpy as np
import shapely
from shapely.geometry import LineString
from shapely.ops import polygonize, unary_union, linemerge
from pyproj import Transformer

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / "raw"
SQ3 = math.sqrt(3)

# UNESCO World Heritage in Korea → Civ wonders. `match` is the 국가유산 name whose coordinates mark the site.
WONDERS = [
    ("석굴암과 불국사", 1995, "경주 석굴암 석굴", "통일신라의 석굴 사원과 사찰. 돌로 쌓은 인공 석굴에 본존불을 모셨다."),
    ("해인사 장경판전", 1995, "합천 해인사 장경판전", "팔만대장경 목판을 600년 가까이 보존해 온 판고."),
    ("종묘", 1995, "종묘", "조선 왕과 왕비의 신주를 모신 사당. 종묘제례가 지금도 이어진다."),
    ("창덕궁", 1997, "창덕궁 인정전", "지형을 거스르지 않고 앉힌 조선의 궁궐."),
    ("수원 화성", 1997, "수원 화성", "정조가 쌓은 성곽 도시. 거중기 같은 새 기술이 쓰였다."),
    ("경주역사유적지구", 2000, "경주 대릉원 일원", "신라 천년 왕경의 고분, 궁궐터, 절터."),
    ("고창·화순·강화 고인돌 유적", 2000, "고창 죽림리 지석묘군", "세계 고인돌의 상당수가 이 땅에 있다."),
    ("제주 화산섬과 용암동굴", 2007, "성산일출봉 천연보호구역", "한라산, 성산일출봉, 거문오름 용암동굴계."),
    ("조선왕릉", 2009, "구리 동구릉 건원릉 정자각", "조선 왕과 왕비의 무덤 40기."),
    ("한국의 역사마을: 하회와 양동", 2010, "안동 하회마을 만송정 숲", "씨족 마을의 집과 서원, 풍경이 함께 남았다."),
    ("남한산성", 2014, "남한산성", "산 위에 쌓은 비상 수도. 병자호란의 무대."),
    ("백제역사유적지구", 2015, "공주 공산성", "공주·부여·익산에 남은 백제 후기 왕도 유적."),
    ("산사, 한국의 산지승원", 2018, "양산 통도사 대웅전 및 금강계단", "통도사, 부석사, 봉정사 등 일곱 산사."),
    ("한국의 서원", 2019, "영주 소수서원", "성리학 교육과 제향을 맡은 아홉 서원."),
    ("한국의 갯벌", 2021, "순천만", "서천·고창·신안·보성-순천의 갯벌. 철새의 중간 기착지."),
    ("가야고분군", 2023, "고령 지산동 고분군", "가야 연맹 여러 나라의 고분군 일곱 곳."),
    ("반구천의 암각화", 2025, "울주 대곡리 반구대 암각화", "고래잡이를 새긴 선사 시대 바위 그림."),
]
MAJOR_RIVERS = {"한강", "낙동강", "금강", "영산강", "섬진강", "임진강", "북한강", "남한강"}
HERITAGE_KINDS = {"11": "국보", "12": "보물", "13": "사적", "15": "명승", "16": "천연기념물", "17": "국가민속문화유산"}


class Grid:
    def __init__(self, g):
        self.R, self.cols, self.rows, self.minx, self.maxy = g["R"], g["cols"], g["rows"], g["minx"], g["maxy"]
        self.owner = np.array(g["owner"])
        self.tf = Transformer.from_crs(4326, 5179, always_xy=True)

    def world(self, lon, lat):
        X, Y = self.tf.transform(np.asarray(lon, float), np.asarray(lat, float))
        return (X - self.minx) / self.R, (self.maxy - Y) / self.R

    def hex_at(self, x, y):
        q = (SQ3 / 3) * x - y / 3
        r = (2 / 3) * y
        rx, rz, ry = np.round(q), np.round(r), np.round(-q - r)
        dx, dz, dy = np.abs(rx - q), np.abs(rz - r), np.abs(ry + q + r)
        a = (dx > dy) & (dx > dz)
        b = ~a & (dz > dy)
        rx = np.where(a, -ry - rz, rx)
        rz = np.where(b, -rx - ry, rz)
        row, col = rz.astype(int), (rx + (rz - (rz.astype(int) & 1)) / 2).astype(int)
        ok = (row >= 0) & (row < self.rows) & (col >= 0) & (col < self.cols)
        return np.where(ok, row * self.cols + col, -1)

    def neighbours(self, i):
        r, c = divmod(i, self.cols)
        d = [(0, -1), (0, 1), (-1, 0), (-1, 1), (1, 0), (1, 1)] if r & 1 else [(0, -1), (0, 1), (-1, -1), (-1, 0), (1, -1), (1, 0)]
        return [(r + a) * self.cols + c + b for a, b in d if 0 <= r + a < self.rows and 0 <= c + b < self.cols]

    def snap(self, lon, lat, rings=1):
        """hex index for points; points just offshore (ports, coastal plants) snap to the nearest land hex."""
        x, y = self.world(lon, lat)
        h = np.atleast_1d(self.hex_at(np.atleast_1d(x), np.atleast_1d(y)))
        out = []
        for i in h:
            if i >= 0 and self.owner[i] >= 0:
                out.append(int(i))
                continue
            cand = [j for j in self.neighbours(i)] if i >= 0 else []
            if rings > 1:
                cand += [k for j in list(cand) for k in self.neighbours(j)]
            cand = [j for j in cand if self.owner[j] >= 0]
            out.append(int(cand[0]) if cand else -1)
        return out


def _mw(t):
    v = (t.get("plant:output:electricity") or "").replace(",", "")
    m = re.match(r"([\d.]+)\s*(GW|MW|kW)?", v)
    if not m:
        return None
    x = float(m.group(1))
    return x * 1000 if m.group(2) == "GW" else x / 1000 if m.group(2) == "kW" else x


def _osm(name):
    f = RAW / "osm" / f"{name}.json"
    return json.loads(f.read_text())["elements"] if f.exists() else []


def _pt(e):
    if "lat" in e:
        return e["lon"], e["lat"]
    c = e.get("center")
    return (c["lon"], c["lat"]) if c else (None, None)


GEOCODE = ROOT / "scripts" / "heritage_geocode.json"
SITE_KINDS = ("국보", "사적", "명승", "천연기념물")


def heritage_points():
    """Every live 국가유산 with a point: its own 국가유산청 coordinates, or else its address placed by
    scripts/heritage_geocode.py. `cls` is the official 분류 below the top level (bcodeName > mcodeName > scodeName,
    e.g. 종교신앙>불교>탑), which web/js/heritagetypes.js turns into the site's pictogram."""
    geo = json.loads(GEOCODE.read_text())["items"] if GEOCODE.exists() else {}
    out = []
    for k, kind in HERITAGE_KINDS.items():
        f = RAW / "heritage" / f"{k}.json"
        if not f.exists():
            continue
        for x in json.loads(f.read_text()):
            if x.get("ccbaCncl") != "N":
                continue
            try:
                lat, lon = float(x["latitude"]), float(x["longitude"])
            except (KeyError, ValueError):
                lat = lon = 0.0
            approx = False
            if not (33 < lat < 39 and 124 < lon < 132):
                g = geo.get(f"{k}-{x.get('ccbaAsno')}-{x.get('ccbaCtcd')}") or {}
                if g.get("how") not in ("osm_name", "village"):  # only its 읍·면 known: too far off for 1 km hexes
                    continue
                lat, lon, approx = g["lat"], g["lon"], True
            cls = ">".join(v for v in (x.get("bcodeName"), x.get("mcodeName"), x.get("scodeName")) if v)
            out.append({"name": x["ccbaMnm1"], "kind": kind, "lon": lon, "lat": lat, "cls": cls, "approx": approx})
    return out


def heritage_sites(G, heritage):
    """Sets each point's hex (`cell`, -1 off the map) and returns the map's site list: 국보·사적·명승·천연기념물.
    A site just offshore takes the nearest land hex; one on an island too small for a land hex (독도, 백도, 칠발도)
    keeps its own sea hex, with no city."""
    hx = G.snap([h["lon"] for h in heritage], [h["lat"] for h in heritage])
    x, y = G.world([h["lon"] for h in heritage], [h["lat"] for h in heritage])
    raw = np.atleast_1d(G.hex_at(np.atleast_1d(x), np.atleast_1d(y)))
    sites = []
    for h, i, r in zip(heritage, hx, raw):
        h["cell"] = int(i)
        if h["kind"] not in SITE_KINDS or (i < 0 and r < 0):
            continue
        s = {"name": h["name"], "kind": h["kind"], "cell": int(i if i >= 0 else r), "cls": h["cls"]}
        if i < 0:
            s["sea"] = True
        if h["approx"]:
            s["approx"] = True  # placed from its address (scripts/heritage_geocode.py)
        sites.append(s)
    return sites


def build(g):
    G = Grid(g)
    n = G.cols * G.rows
    out = {"wonders": [], "sites": [], "rivers": [], "parks": [], "facilities": []}
    cell = {"heritage": np.zeros(n, int), "national_treasure": np.zeros(n, int), "river": np.zeros(n, int),
            "park": np.full(n, -1), "christian": np.zeros(n, int), "buddhist": np.zeros(n, int),
            "university": np.zeros(n, int), "power_mw": np.zeros(n)}

    # ---- 국가유산 -----------------------------------------------------------------------------------------------
    heritage = heritage_points()
    if heritage:
        out["sites"] = heritage_sites(G, heritage)
        for h in heritage:
            if h["cell"] >= 0:
                cell["heritage"][h["cell"]] += 1
                if h["kind"] == "국보":
                    cell["national_treasure"][h["cell"]] += 1
    by_name = {h["name"]: h for h in heritage}
    for name, year, match, blurb in WONDERS:
        h = by_name.get(match)
        if not h or h["cell"] < 0:
            print("  wonder without location:", name)
            continue
        out["wonders"].append({"name": name, "year": year, "cell": h["cell"], "anchor": match, "blurb": blurb})

    # ---- rivers -------------------------------------------------------------------------------------------------
    by_river = {}
    for e in _osm("rivers"):
        geom = e.get("geometry") or []
        if len(geom) < 2:
            continue
        by_river.setdefault(e["tags"]["name"], []).append([(p["lon"], p["lat"]) for p in geom])
    for name, parts in by_river.items():
        lines = []
        for part in parts:
            x, y = G.world([p[0] for p in part], [p[1] for p in part])
            ls = LineString(np.column_stack([x, y])).simplify(0.08)
            xy = np.asarray(ls.coords)
            # densify to mark river hexes; keep only stretches over our land/coast
            seg = shapely.segmentize(LineString(xy), 0.3)
            dx = np.asarray(seg.coords)
            h = G.hex_at(dx[:, 0], dx[:, 1])
            onland = (h >= 0) & (G.owner[np.maximum(h, 0)] >= 0)
            if not onland.any():
                continue
            for i in np.unique(h[onland]):
                cell["river"][i] = 2 if name in MAJOR_RIVERS else max(cell["river"][i], 1)
            # drop vertices far outside the country (North Korea reaches of 임진강/북한강)
            keep = np.array([((hh := G.hex_at(np.array([p[0]]), np.array([p[1]]))[0]) >= 0 and G.owner[hh] >= 0) for p in xy])
            run = []
            for p, k in zip(xy, keep):
                if k:
                    run.append([round(float(p[0]), 2), round(float(p[1]), 2)])
                elif len(run) > 1:
                    lines.append(run); run = []
                else:
                    run = []
            if len(run) > 1:
                lines.append(run)
        if lines:
            out["rivers"].append({"name": name, "major": name in MAJOR_RIVERS, "lines": lines})

    # ---- national parks ------------------------------------------------------------------------------------------
    lon_c, lat_c = np.array(g["lon"]), np.array(g["lat"])
    land_idx = np.where(G.owner >= 0)[0]
    for e in _osm("parks"):
        nm = e["tags"].get("name", "")
        if not re.search(r"[가-힣]", nm):
            continue
        rings = [LineString([(p["lon"], p["lat"]) for p in m["geometry"]]) for m in e.get("members", [])
                 if m.get("type") == "way" and m.get("role") in ("outer", "") and len(m.get("geometry", [])) > 1]
        poly = unary_union(list(polygonize(unary_union(rings))))
        if poly.is_empty:
            continue
        inside = land_idx[shapely.contains_xy(poly, lon_c[land_idx], lat_c[land_idx])]
        if len(inside) == 0:
            rp = poly.representative_point()
            inside = np.array([i for i in G.snap([rp.x], [rp.y], rings=2) if i >= 0])
        pid = len(out["parks"])
        cell["park"][inside] = pid
        name = re.sub(r"\s*국립공원$", "", nm).replace(" ", "") + " 국립공원"
        out["parks"].append({"name": name, "cells": inside.tolist(), "area_km2": round(float(shapely.area(
            shapely.transform(poly, lambda xy: np.column_stack(G.tf.transform(xy[:, 0], xy[:, 1]))))) / 1e6, 1)})

    # ---- facilities ---------------------------------------------------------------------------------------------
    def add(kind, items, rings=1):
        if not items:
            return
        hx = G.snap([it["lon"] for it in items], [it["lat"] for it in items], rings)
        seen = set()
        for it, i in zip(items, hx):
            if i < 0 or (it["name"], i) in seen:
                continue
            seen.add((it["name"], i))
            out["facilities"].append({"kind": kind, "cell": i, **{k: v for k, v in it.items() if k not in ("lon", "lat")}})

    unis = []
    for e in _osm("universities"):
        lon, lat = _pt(e)
        nm = e["tags"].get("name", "")
        if lon is None or not re.search(r"대학|과학기술원|KAIST|UNIST|DGIST|GIST", nm) or re.search(r"대학원$|병원", nm):
            continue
        unis.append({"name": nm, "lon": lon, "lat": lat})
    add("university", unis)
    plants = []
    for e in _osm("power"):
        t = e["tags"]
        lon, lat = _pt(e)
        mw = _mw(t)
        src = (t.get("plant:source") or "").split(";")[0]
        if lon is None or not t.get("name") or not re.search(r"[가-힣]", t["name"]):
            continue
        if src == "nuclear" or (mw and mw >= 100):
            plants.append({"name": t["name"], "source": src or "other", "mw": round(mw or 0), "lon": lon, "lat": lat})
    add("power", plants, rings=2)
    aps = [{"name": e["tags"].get("name", e["tags"]["iata"]), "iata": e["tags"]["iata"], "lon": _pt(e)[0], "lat": _pt(e)[1]}
           for e in _osm("airports") if "공항" in e["tags"].get("name", "")]
    add("airport", aps, rings=2)
    ports = [{"name": e["tags"]["name"], "lon": _pt(e)[0], "lat": _pt(e)[1]} for e in _osm("ports")
             if re.search(r"[가-힣]", e["tags"].get("name", "")) and _pt(e)[0] is not None]
    add("port", ports, rings=2)
    ktx = [{"name": e["tags"]["name"], "lon": _pt(e)[0], "lat": _pt(e)[1]} for e in _osm("stations")
           if e["tags"].get("operator") == "한국철도공사" and e["tags"].get("station") in (None, "train")
           and re.search(r"KTX|SRT", e["tags"].get("train", "") + e["tags"].get("service", "") + json.dumps(e["tags"], ensure_ascii=False))]
    add("station", ktx)
    for f in out["facilities"]:
        if f["kind"] == "university":
            cell["university"][f["cell"]] += 1
        if f["kind"] == "power":
            cell["power_mw"][f["cell"]] += f["mw"]

    # ---- roads and railways (Civ "roads" and "railroads") ---------------------------------------------------------
    near_land = np.zeros(n, bool)
    for i in np.where(G.owner >= 0)[0]:
        near_land[i] = True
        for j in G.neighbours(i):
            near_land[j] = True
    for kind, src, tol in (("motorway", "motorways", 0.12), ("railway", "railways", 0.12)):
        segs = []
        for e in _osm(src):
            geom = e.get("geometry") or []
            if len(geom) < 2:
                continue
            x, y = G.world([p["lon"] for p in geom], [p["lat"] for p in geom])
            segs.append(LineString(np.column_stack([x, y])))
        if not segs:
            continue
        merged = linemerge(unary_union(segs))
        parts = list(merged.geoms) if hasattr(merged, "geoms") else [merged]
        lines = []
        for ln in parts:
            xy = np.asarray(ln.simplify(tol).coords)
            h = G.hex_at(xy[:, 0], xy[:, 1])
            ok = (h >= 0) & near_land[np.maximum(h, 0)]
            run = []
            for p_, k_ in zip(xy, ok):
                if k_:
                    run.append([round(float(p_[0]), 2), round(float(p_[1]), 2)])
                else:
                    if len(run) > 1:
                        lines.append(run)
                    run = []
            if len(run) > 1:
                lines.append(run)
        out[kind + "s"] = [l for l in lines if LineString(l).length > 0.4]
        print(f"  {kind}: {len(out[kind + 's'])} lines, {sum(len(l) for l in out[kind + 's'])} vertices")

    # ---- faith --------------------------------------------------------------------------------------------------
    pts = {"christian": [], "buddhist": []}
    for e in _osm("worship"):
        rel = e["tags"].get("religion")
        if rel in pts:
            lon, lat = _pt(e)
            if lon is not None:
                pts[rel].append((lon, lat))
    for rel, p in pts.items():
        if p:
            x, y = G.world([a for a, _ in p], [b for _, b in p])
            h = G.hex_at(x, y)
            for i in h[(h >= 0)]:
                if G.owner[i] >= 0:
                    cell[rel][i] += 1

    print(f"  wonders {len(out['wonders'])}, sites {len(out['sites'])}, rivers {len(out['rivers'])}, parks {len(out['parks'])}, "
          f"facilities {len(out['facilities'])} ({', '.join(f'{k} {sum(1 for f in out['facilities'] if f['kind']==k)}' for k in ['university','power','airport','port','station'])})")
    return out, cell
