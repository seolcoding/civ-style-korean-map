"""바다 수심(해저 지형): depth bands and isobaths for the sea around the map.

Samples the open Terrarium elevation tiles (AWS Open Data, the same tiles dem.py reads for the land; at sea they carry
bathymetry from ETOPO1/GEBCO) on a 1 km raster in the map's world coordinates, smooths it lightly and traces the
regions deeper than each level (20, 50, 100, 200, 500, 1000, 2000, 3000 m). Each level is one set of rings: filled in
order they make the depth bands, stroked they are the isobaths (등심선).

Needs no build/ directory: the grid origin comes from web/data/transport.json (see landmarks.Grid).
Writes web/data/bathymetry.json.  Run: uv run python scripts/bathymetry.py
"""
import io, json, math, pathlib, sys, concurrent.futures as cf
import numpy as np, requests, shapely
from PIL import Image
from pyproj import Transformer
from shapely.geometry import Polygon
import contourpy

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from landmarks import Grid  # noqa: E402

TILES = ROOT / "raw" / "terrarium"
TILES.mkdir(parents=True, exist_ok=True)
Z = 8  # ~470 m per pixel at 35°N: plenty for a 1 km raster
URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
LEVELS = [20, 50, 100, 200, 500, 1000, 2000, 3000]  # m below sea level
STEP = 1.0  # raster spacing in world units (1 unit = 1 km)


def fetch(t):
    x, y = t
    f = TILES / f"{Z}_{x}_{y}.png"
    if not f.exists():
        r = requests.get(URL.format(z=Z, x=x, y=y), timeout=60)
        r.raise_for_status()
        f.write_bytes(r.content)
    a = np.asarray(Image.open(f).convert("RGB"), dtype=np.float64)
    return t, a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768


def blur(a, passes=2):
    """a light 3×3 box blur, repeated: rounds the 1 km stair-steps off the contours"""
    for _ in range(passes):
        p = np.pad(a, 1, mode="edge")
        a = sum(p[1 + dy:p.shape[0] - 1 + dy, 1 + dx:p.shape[1] - 1 + dx] for dy in (-1, 0, 1) for dx in (-1, 0, 1)) / 9
    return a


def main():
    G = Grid()
    bounds = json.loads((ROOT / "web" / "data" / "surround.json").read_text())["bounds"]  # the drawn world
    x0, y0, x1, y1 = bounds
    xs = np.arange(x0, x1 + STEP, STEP)
    ys = np.arange(y0, y1 + STEP, STEP)
    X, Y = np.meshgrid(xs, ys)
    inv = Transformer.from_crs(5179, 4326, always_xy=True)
    lon, lat = inv.transform(G.minx + X * G.R, G.maxy - Y * G.R)
    n = 2 ** Z
    tx = (lon + 180) / 360 * n
    ty = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n
    need = sorted({(int(a), int(b)) for a, b in zip(tx.ravel()[::7], ty.ravel()[::7])} |
                  {(int(a), int(b)) for a, b in zip(tx[[0, -1], :].ravel(), ty[[0, -1], :].ravel())} |
                  {(int(a), int(b)) for a, b in zip(tx[:, [0, -1]].ravel(), ty[:, [0, -1]].ravel())})
    with cf.ThreadPoolExecutor(8) as ex:
        tiles = dict(ex.map(fetch, need))
    print(f"{len(tiles)} tiles at z{Z}")
    elev = np.zeros(X.shape)
    ix, iy = tx.astype(int), ty.astype(int)
    px = np.clip(((tx - ix) * 256).astype(int), 0, 255)
    py = np.clip(((ty - iy) * 256).astype(int), 0, 255)
    for (a, b), t in tiles.items():
        m = (ix == a) & (iy == b)
        elev[m] = t[py[m], px[m]]
    depth = blur(-elev)
    print(f"raster {depth.shape[1]}×{depth.shape[0]}, deepest {depth.max():.0f} m")

    gen = contourpy.contour_generator(xs, ys, depth, fill_type=contourpy.FillType.OuterOffset)
    out = []
    for lv in LEVELS:
        polys, offs = gen.filled(lv, 1e9)
        rings = []
        for pts, off in zip(polys, offs):
            for k in range(len(off) - 1):
                r = pts[off[k]:off[k + 1]]
                if len(r) < 4:
                    continue
                g = Polygon(r)
                if abs(g.area) < 1.5:  # specks under ~1.5 km²
                    continue
                s = shapely.simplify(shapely.LinearRing(r), 0.18)
                c = np.asarray(s.coords)
                if len(c) < 4:
                    continue
                rings.append([round(float(v), 1) for v in c[:-1].ravel()])
        out.append({"depth": lv, "rings": rings})
        print(f"  >{lv} m: {len(rings)} rings, {sum(len(r) for r in rings) // 2} vertices")

    res = {"levels": LEVELS, "bands": out,
           "source": {"id": "bathymetry", "name": "바다 수심 (해저 지형)", "org": "Terrarium 고도 타일 (AWS Open Data; 바다는 NOAA ETOPO1·GEBCO 기반)",
                      "url": "https://registry.opendata.aws/terrain-tiles/", "vintage": "2024",
                      "used_for": "바다 칸의 수심 음영과 등심선(20·50·100·200·500·1000·2000·3000m). 약 1km 간격 표본을 살짝 다듬은 근사값이며 항해용이 아님."}}
    p = ROOT / "web" / "data" / "bathymetry.json"
    p.write_text(json.dumps(res, ensure_ascii=False, separators=(",", ":")))
    print(f"wrote {p.relative_to(ROOT)} ({p.stat().st_size / 1024:.0f} KB)")
    sf = ROOT / "web" / "data" / "sources.json"  # its line in the sources list (build.py adds it again when it rewrites sources.json)
    srcs = [x for x in json.loads(sf.read_text()) if x.get("id") != res["source"]["id"]] + [res["source"]]
    sf.write_text(json.dumps(srcs, ensure_ascii=False))


if __name__ == "__main__":
    main()
