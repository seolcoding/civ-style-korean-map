"""Expressway route-number shields for the map (web/data/road_shields.json).

The motorway lines in layers.json come from OSM without their route numbers, so the shields are placed by hand: for
each 고속국도 a point or two along it (lon/lat), snapped to the nearest motorway vertex. lon/lat -> map units uses a
quadratic fitted on the stations in transport.json, which carry both (error well under 0.1 km). A point that lands more
than MAX_KM from any motorway is dropped and reported, so a wrong anchor never puts a number on the wrong road.

    uv run python scripts/road_shields.py
"""
import json
from pathlib import Path

import numpy as np

WEB = Path(__file__).resolve().parent.parent / "web" / "data"
MAX_KM = 4.0
ALONG_KM = 10.0

# number, name, anchors (lon, lat) on stretches where no other expressway runs close by
ROUTES = [
    (1, "경부고속도로", [(127.57, 36.30), (128.12, 36.15)]),
    (10, "남해고속도로", [(127.80, 35.07), (128.75, 35.25)]),
    (12, "광주대구고속도로", [(127.55, 35.48)]),
    (15, "서해안고속도로", [(126.62, 36.55), (126.68, 35.43)]),
    (25, "호남고속도로", [(127.05, 36.07), (126.85, 35.45)]),
    (27, "순천완주고속도로", [(127.30, 35.27)]),
    (30, "당진영덕고속도로", [(128.45, 36.40)]),
    (35, "중부·통영대전고속도로", [(127.52, 37.10), (127.88, 35.35)]),
    (45, "중부내륙고속도로", [(128.05, 36.80), (128.45, 35.50)]),
    (50, "영동고속도로", [(128.40, 37.55)]),
    (55, "중앙고속도로", [(128.68, 36.68), (128.10, 37.20)]),
    (60, "서울양양고속도로", [(127.95, 37.75)]),
    (65, "동해고속도로", [(129.05, 37.60), (129.25, 35.75)]),
]


def main():
    st = json.loads((WEB / "transport.json").read_text())["stations"]
    feats = lambda lon, lat: np.array([1, lon, lat, lon * lon, lat * lat, lon * lat])
    A = np.array([feats(s["lon"], s["lat"]) for s in st])
    coef, *_ = np.linalg.lstsq(A, np.array([[s["x"], s["y"]] for s in st]), rcond=None)
    lines = json.loads((WEB / "layers.json").read_text())["motorways"]
    pts = np.array([p for ln in lines for p in ln])
    owner = [(li, vi) for li, ln in enumerate(lines) for vi in range(len(ln))]
    out = []
    for num, name, anchors in ROUTES:
        for lon, lat in anchors:
            x, y = feats(lon, lat) @ coef
            d = np.hypot(pts[:, 0] - x, pts[:, 1] - y)
            k = int(d.argmin())
            if d[k] > MAX_KM:
                print(f"  dropped {num} {name} at {lon},{lat}: nearest motorway {d[k]:.1f} km")
                continue
            # the snapped vertex first, then other spots along the same line (every ~2 km, up to ALONG_KM either way), so
            # the map can move the shield along its road when something else holds the first place
            li, vi = owner[k]
            ln = np.asarray(lines[li])
            seg = np.r_[0, np.cumsum(np.hypot(*np.diff(ln, axis=0).T))]
            cand, last = [], None
            for j in sorted(range(len(ln)), key=lambda j: abs(seg[j] - seg[vi])):
                if abs(seg[j] - seg[vi]) > ALONG_KM:
                    break
                if all(abs(seg[j] - seg[c]) >= 2 for c in cand):
                    cand.append(j)
            spots = [[round(float(ln[j, 0]), 2), round(float(ln[j, 1]), 2)] for j in cand]
            out.append({"n": num, "name": name, "at": spots})
            print(f"  {num:>3} {name} {lon},{lat} -> {d[k]:.1f} km")
    doc = {"source": "고속국도 노선번호(국토교통부 도로표지규칙의 노선번호 표지 양식). 위치는 OSM 고속도로 선에 맞췄다.", "shields": out}
    (WEB / "road_shields.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(out)} shields")


if __name__ == "__main__":
    main()
