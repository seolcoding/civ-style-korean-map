"""Step 2: terrain from a DEM.

Samples elevation for every land hex from the open Terrarium elevation tiles (AWS Open Data, derived from SRTM and
other public DEMs; for Korea the source is SRTM 1-arcsec). 37 points per hex give mean/min/max/std and a
coastal flag. Writes build/dem.json.
"""
import io, json, math, pathlib, concurrent.futures as cf
import numpy as np, requests
from PIL import Image
from pyproj import Transformer

ROOT = pathlib.Path(__file__).resolve().parent.parent
TILES = ROOT / "raw" / "terrarium"
TILES.mkdir(parents=True, exist_ok=True)
Z = 10
URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"


def tile_xy(lon, lat, z=Z):
    n = 2 ** z
    x = (lon + 180) / 360 * n
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return x, y


def fetch(t):
    x, y = t
    f = TILES / f"{Z}_{x}_{y}.png"
    if not f.exists():
        r = requests.get(URL.format(z=Z, x=x, y=y), timeout=60)
        r.raise_for_status()
        f.write_bytes(r.content)
    a = np.asarray(Image.open(f).convert("RGB"), dtype=np.float64)
    return t, a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768


def main():
    g = json.loads((ROOT / "build" / "grid.json").read_text())
    R, cols, minx, maxy = g["R"], g["cols"], g["minx"], g["maxy"]
    owner = np.array(g["owner"])
    land_idx = np.where(owner >= 0)[0]
    rr, cc = np.divmod(land_idx, cols)
    w, h = math.sqrt(3) * R, 1.5 * R
    cx = minx + w * (cc + 0.5 * (rr & 1))
    cy = maxy - h * rr
    # sample pattern: centre + 3 rings of 6/12/18 points within the hex's inscribed circle
    pts = [(0.0, 0.0)]
    for ring, k in ((0.3, 6), (0.6, 12), (0.85, 18)):
        for i in range(k):
            a = 2 * math.pi * i / k
            pts.append((ring * 0.866 * R * math.cos(a), ring * 0.866 * R * math.sin(a)))
    pts = np.array(pts)
    sx = (cx[:, None] + pts[None, :, 0]).ravel()
    sy = (cy[:, None] + pts[None, :, 1]).ravel()
    lon, lat = Transformer.from_crs(5179, 4326, always_xy=True).transform(sx, sy)
    tx, ty = zip(*(tile_xy(a, b) for a, b in zip(lon, lat)))
    tx, ty = np.array(tx), np.array(ty)
    need = sorted({(int(a), int(b)) for a, b in zip(tx, ty)})
    print(f"{len(land_idx)} land hexes, {len(sx)} samples, {len(need)} tiles at z{Z}")
    tiles = {}
    with cf.ThreadPoolExecutor(16) as ex:
        for t, arr in ex.map(fetch, need):
            tiles[t] = arr
    elev = np.empty(len(sx))
    for i, (a, b) in enumerate(zip(tx, ty)):
        arr = tiles[(int(a), int(b))]
        px = min(255, int((a - int(a)) * 256))
        py = min(255, int((b - int(b)) * 256))
        elev[i] = arr[py, px]
    elev = elev.reshape(len(land_idx), len(pts))
    land_pts = (elev > 0.5) & (elev < 2000)  # tile voids show up as absurd heights
    e = np.where(land_pts, elev, np.nan)
    with np.errstate(all="ignore"):
        out = {
            "idx": land_idx.tolist(),
            "mean": np.round(np.nan_to_num(np.nanmean(e, 1)), 1).tolist(),
            "max": np.round(np.nan_to_num(np.nanmax(e, 1)), 1).tolist(),
            "min": np.round(np.nan_to_num(np.nanmin(e, 1)), 1).tolist(),
            "std": np.round(np.nan_to_num(np.nanstd(e, 1)), 1).tolist(),
            "water_share": np.round(1 - land_pts.mean(1), 3).tolist(),
            "source": "Terrarium elevation tiles (AWS Open Data; SRTM-derived), z10",
        }
    (ROOT / "build" / "dem.json").write_text(json.dumps(out))
    m = np.array(out["max"])
    print("highest hex max elev", m.max(), "at", land_idx[m.argmax()])


if __name__ == "__main__":
    main()
