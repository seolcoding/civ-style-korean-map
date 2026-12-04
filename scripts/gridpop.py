"""Grid population (dasymetric): 통계청 SGIS 1 km 격자 통계 2024 → hexes.

Source: 공공데이터포털 15141768 "국가데이터처_SGIS 격자 통계 및 경계" (one zip, 98 MB, no key needed). The zip holds
1 km cells only, one CSV per 100 km block and theme: 인구, 가구, 주택, 사업체, 종사자 (long format:
기준연도, 격자코드, 통계항목, 통계값; CP949). Only the total items are used here:
  to_in_001 총인구 · to_ga_001 총가구 · to_ho_001 총주택 · to_fa_010 총사업체수 · to_em_020 총종사자수

Grid id (국가지점번호 scheme, EPSG:5179 metres): "다사5045"
  1st letter → easting  of the 100 km block: 가=700 km, 나=800, 다=900, 라=1000, 마=1100, 바=1200, 사=1300
  2nd letter → northing of the 100 km block: 가=1300 km, 나=1400, … 사=1900, 아=2000
  digits     → EE NN, km inside the block.   다사5045 = SW corner (950 000, 1 945 000), cell = 1 km square.
The decoding is checked against every polygon of the shipped grid shapefiles (main() asserts it).

Each 1 km cell is spread over the hexes it covers with SUB×SUB sample points (area weighting, cell → hex), so the
1 km lattice does not beat against the 1.73 km hex lattice. Values landing on a non-land hex move to the nearest
land hex within 3 km (coastal cells), else they are dropped and counted.

UN degree of urbanisation on the 1 km cells:
  urban centre  = 4-connected cells ≥ 1,500 inh. each, ≥ 50,000 in total
  urban cluster = 8-connected cells ≥ 300 inh. each, ≥ 5,000 in total
A hex is a centre (2) when centre cells cover at least half of its land, a cluster (1) when centre+cluster cells do.

Writes build/gridpop.json. Downloads are cached in raw/sgis_grid/zip/ and read straight from the zip (never extracted
or executed).
"""
import csv, io, json, math, pathlib, struct, sys, zipfile
from collections import deque
import numpy as np
import requests

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import layers  # noqa: E402

DATA_GO = "https://www.data.go.kr"
UA = {"User-Agent": "Mozilla/5.0"}
PK, DPK = "15141768", "uddi:2d720442-85fd-4ab6-b23c-a924da535c58"
ZIP = ROOT / "raw" / "sgis_grid" / "zip" / "sgis_grid.zip"
OUT = ROOT / "build" / "gridpop.json"

E0 = {c: 700_000 + 100_000 * i for i, c in enumerate("가나다라마바사")}
N0 = {c: 1_300_000 + 100_000 * i for i, c in enumerate("가나다라마바사아")}
ITEMS = {"to_in_001": "pop", "to_ga_001": "households", "to_ho_001": "housing", "to_fa_010": "businesses", "to_em_020": "employees"}
SUB = 5  # sample points per cell side
CELL = 1000.0


def fetch():
    if ZIP.exists() and zipfile.is_zipfile(ZIP):
        return ZIP
    ZIP.parent.mkdir(parents=True, exist_ok=True)
    meta = requests.get(f"{DATA_GO}/tcs/dss/selectFileDataDownload.do", headers=UA, timeout=60,
                        params=dict(publicDataPk=PK, publicDataDetailPk=DPK, fileDetailSn=1)).json()
    tmp = ZIP.with_suffix(".part")
    with requests.get(f"{DATA_GO}/cmm/cmm/fileDownload.do", headers=UA, timeout=600, stream=True,
                      params=dict(atchFileId=meta["atchFileId"], fileDetailSn=meta["fileDetailSn"])) as r:
        r.raise_for_status()
        with tmp.open("wb") as f:
            for chunk in r.iter_content(1 << 20):
                f.write(chunk)
    if not zipfile.is_zipfile(tmp):
        raise SystemExit("download is not a zip")
    tmp.rename(ZIP)
    return ZIP


def decode(code):
    """Grid id → SW corner (E, N) in EPSG:5179 metres."""
    return E0[code[0]] + int(code[2:4]) * 1000, N0[code[1]] + int(code[4:6]) * 1000


def read_stats(z):
    """{cell id: {key: value}} from the total items; N/A (suppressed) values are counted, not summed."""
    cells, na = {}, {k: 0 for k in ITEMS.values()}
    for name in z.namelist():
        if not name.endswith("_1K.csv") or "중분류" in name:
            continue
        raw = z.read(name)
        try:
            text = raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = raw.decode("cp949")
        for r in csv.reader(io.StringIO(text)):
            key = ITEMS.get(r[2]) if len(r) == 4 else None
            if not key or r[0] != "2024":
                continue
            try:
                v = float(r[3])
            except ValueError:
                na[key] += 1
                continue
            cells.setdefault(r[1], {})[key] = v
    return cells, na


def check_shapes(z):
    """Compare decode() with the SW corner of every polygon in the shipped grid shapefiles. Returns (n, max error m)."""
    n, worst = 0, 0.0
    for name in z.namelist():
        if not name.endswith(".shp"):
            continue
        shp, dbf = z.read(name), z.read(name[:-4] + ".dbf")
        nrec, hlen, rlen = struct.unpack("<IHH", dbf[4:12])
        fields, off, p = [], 1, 32
        while dbf[p] != 0x0D:
            fields.append((dbf[p:p + 11].split(b"\0")[0].decode(), off, dbf[p + 16]))
            off += dbf[p + 16]
            p += 32
        _, o, ln = next(f for f in fields if f[0].upper() == "GRID_CD")
        codes = []
        for i in range(nrec):
            b = dbf[hlen + i * rlen + o: hlen + i * rlen + o + ln]
            try:
                codes.append(b.decode("utf-8").strip())
            except UnicodeDecodeError:
                codes.append(b.decode("cp949").strip())
        p, i = 100, 0
        while p < len(shp):
            clen = struct.unpack(">i", shp[p + 4:p + 8])[0] * 2
            xmin, ymin = struct.unpack("<2d", shp[p + 12:p + 28])  # record: type(4) + bbox
            e, nn = decode(codes[i])
            worst = max(worst, abs(xmin - e), abs(ymin - nn))
            p += 8 + clen
            i += 1
            n += 1
    return n, worst


def components(mask_cells, diag):
    """Connected components over a set of (i, j) cells."""
    nb = [(1, 0), (-1, 0), (0, 1), (0, -1)] + ([(1, 1), (1, -1), (-1, 1), (-1, -1)] if diag else [])
    seen, out = set(), []
    for s in mask_cells:
        if s in seen:
            continue
        seen.add(s)
        comp, dq = [s], deque([s])
        while dq:
            i, j = dq.popleft()
            for a, b in nb:
                t = (i + a, j + b)
                if t in mask_cells and t not in seen:
                    seen.add(t)
                    comp.append(t)
                    dq.append(t)
        out.append(comp)
    return out


def degurba(pop_ij):
    cls = {}
    for comp in components({c for c, v in pop_ij.items() if v >= 300}, diag=True):
        if sum(pop_ij[c] for c in comp) >= 5000:
            cls.update(dict.fromkeys(comp, 1))
    n_centres = 0
    for comp in components({c for c, v in pop_ij.items() if v >= 1500}, diag=False):
        if sum(pop_ij[c] for c in comp) >= 50000:
            cls.update(dict.fromkeys(comp, 2))
            n_centres += 1
    return cls, n_centres


def main():
    z = zipfile.ZipFile(fetch())
    nshape, err = check_shapes(z)
    print(f"id decoding vs shapefile: {nshape} polygons, max corner error {err:.3f} m")
    assert nshape > 0 and err < 0.5, "grid id decoding does not match the shipped boundaries"

    cells, na = read_stats(z)
    ids = sorted(cells)
    sw = np.array([decode(c) for c in ids], float)
    vals = {k: np.array([cells[c].get(k, 0.0) for c in ids]) for k in ITEMS.values()}
    print(f"cells {len(ids)}; totals " + ", ".join(f"{k} {v.sum():,.0f}" for k, v in vals.items()))
    print("suppressed (N/A) total-item rows:", na)

    g = json.loads((ROOT / "build" / "grid.json").read_text())
    G = layers.Grid(g)
    land = np.array(g["land"])
    owned = G.owner >= 0
    n = G.rows * G.cols

    # cell → hexes with SUB×SUB sample points
    offs = (np.arange(SUB) + 0.5) / SUB * CELL
    ox, oy = [a.ravel() for a in np.meshgrid(offs, offs)]
    X = (sw[:, 0, None] + ox[None, :]).ravel()
    Y = (sw[:, 1, None] + oy[None, :]).ravel()
    hx = G.hex_at((X - G.minx) / G.R, (G.maxy - Y) / G.R)
    inside = hx >= 0
    rep = np.repeat(np.arange(len(ids)), SUB * SUB)

    # hexes that are not land hand their share to the nearest land hex within 3 km
    w, h = math.sqrt(3) * G.R, 1.5 * G.R
    rr, cc = np.divmod(np.arange(n), G.cols)
    cx, cy = G.minx + w * (cc + 0.5 * (rr & 1)), G.maxy - h * rr
    target = np.arange(n)
    for i in np.unique(hx[inside & ~owned[np.where(inside, hx, 0)]]):
        cand = [i]
        for _ in range(2):
            cand = list({k for j in cand for k in G.neighbours(int(j))} | set(cand))
        cand = np.array([j for j in cand if owned[j]], int)
        target[i] = cand[np.argmin((cx[cand] - cx[i]) ** 2 + (cy[cand] - cy[i]) ** 2)] if len(cand) else -1
    th = np.where(inside, target[np.where(inside, hx, 0)], -1)
    ok = th >= 0

    out, dropped = {}, {}
    for k, v in vals.items():
        acc = np.zeros(n)
        np.add.at(acc, th[ok], (v[rep] / (SUB * SUB))[ok])
        dropped[k] = float(v.sum() - acc.sum())
        out[k] = {str(i): round(float(acc[i]), 1) for i in np.nonzero(acc >= 0.05)[0]}
    moved = float((vals["pop"][rep] / (SUB * SUB))[ok & (th != hx)].sum())
    print(f"pop on hexes {sum(out['pop'].values()):,.0f} (moved off water {moved:,.0f}, dropped {dropped['pop']:,.0f}); "
          f"hexes with pop > 0: {len(out['pop'])} of {int(owned.sum())} land hexes")

    # UN degree of urbanisation on the 1 km cells
    ij = [(int(e // 1000), int(nn // 1000)) for e, nn in sw]
    cls, n_centres = degurba(dict(zip(ij, vals["pop"])))
    ccls = np.array([cls.get(c, 0) for c in ij])
    area = np.zeros((3, n))
    np.add.at(area, (ccls[rep][inside], hx[inside]), (CELL / SUB) ** 2 / 1e6)
    eff = np.maximum(land, 0.12) * g["hex_area_km2"]
    urban = np.where(area[2] >= 0.5 * eff, 2, np.where(area[1] + area[2] >= 0.5 * eff, 1, 0))
    urban[~owned] = 0
    for c in (2, 1):
        sel = ccls == c
        print(f"class {c}: {int(sel.sum())} cells, pop {vals['pop'][sel].sum():,.0f}; hexes {int((urban == c).sum())}")
    print(f"urban centres (components): {n_centres}")

    small = int((vals["pop"] < 5).sum())
    OUT.write_text(json.dumps({
        "year": 2024, "resolution_m": 1000, "method": f"1 km cell → hex by {SUB}x{SUB} sample points (area-weighted)",
        **out,
        "urban_class": {str(i): int(urban[i]) for i in np.nonzero(urban)[0]},
        "totals": {k: round(float(v.sum())) for k, v in vals.items()},
        "cells": len(ids),
        "suppressed_note": (
            "총괄항목(총인구·총가구·총주택·총사업체·총종사자)은 통계값 제외(N/A)가 없다. 대신 5 미만(사업체 부문 3 미만) 값은 0 또는 5(3)로 "
            f"확률 대체되고 그 이상은 최대 ±7(사업체 ±4)의 노이즈가 들어 있다(iLBA). 총인구 5 미만 격자 {small}개. "
            "인구는 2024 인구주택총조사(등록센서스, 외국인 포함) 기준이라 주민등록인구보다 많다."),
        "source": {"id": "sgis_grid", "name": "SGIS 격자 통계 및 경계 (1 km, 2024)",
                   "org": "통계청 SGIS 격자통계 (공공데이터포털 15141768)", "vintage": "2024",
                   "used_for": "칸별 인구 분포(대시메트릭)"},
    }, ensure_ascii=False))
    print("wrote", OUT.relative_to(ROOT), f"{OUT.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
