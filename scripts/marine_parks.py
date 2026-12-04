"""해상·해안 국립공원의 바다 구역 (sea areas of the marine and coastal national parks).

The grid only keeps land tiles, so the four parks that are mostly sea (한려해상, 다도해해상, 태안해안, 변산반도) showed only
their islands and shore. This adds their sea: starting from each park's land tiles (layers.json), sea tiles are taken
in order of distance until the park's land and sea tiles together cover the area of its OpenStreetMap boundary
(layers.json area_km2, which includes the sea). A sea tile that touches another city's non-park shore is skipped
unless it also touches the park. The result is an approximate area, not the legal boundary: the panel says so.

Needs no build/ directory. Writes web/data/marine_parks.json.  Run: uv run python scripts/marine_parks.py
"""
import json, math, pathlib, heapq

ROOT = pathlib.Path(__file__).resolve().parent.parent
WEB = ROOT / "web" / "data"
SQ3 = math.sqrt(3)

# park → (kind, year designated as a national park). Years: 국립공원공단 공원 소개 (한려해상 1968, 태안해안 1978 (서산해안으로
# 지정, 1990 개칭), 다도해해상 1981, 변산반도 1988 (1971 도립공원)).
PARKS = {"한려해상 국립공원": ("해상", 1968), "다도해해상 국립공원": ("해상", 1981),
         "태안해안 국립공원": ("해안", 1978), "변산반도 국립공원": ("해안", 1988)}
HEX_KM2 = 2.598

SOURCE = {"id": "marine_parks", "name": "해상·해안 국립공원 바다 구역 (근사)",
          "org": "OpenStreetMap 국립공원 경계 면적을 바탕으로 육지 칸에서 가까운 바다 칸을 채워 그림 · scripts/marine_parks.py",
          "url": "https://www.openstreetmap.org/copyright",
          "used_for": "한려해상·다도해해상·태안해안·변산반도 국립공원의 바다 쪽 표시. 법정 경계가 아닌 근사 구역."}


def main():
    W = json.loads((WEB / "world.json").read_text())
    cols, rows = W["cols"], W["rows"]
    n = cols * rows
    owner = [-1] * n
    for c, o in zip(W["cells"], W["owner"]):
        owner[c] = o
    L = json.loads((WEB / "layers.json").read_text())
    park_of = {}
    for k, pk in enumerate(L["parks"]):
        for c in pk["cells"]:
            park_of[c] = k

    def nb(i):
        r, c = divmod(i, cols)
        odd = r & 1
        for dr, dc in ((0, -1), (0, 1), (-1, -1 + odd), (-1, odd), (1, -1 + odd), (1, odd)):
            rr, cc = r + dr, c + dc
            if 0 <= rr < rows and 0 <= cc < cols:
                yield rr * cols + cc

    def xy(i):
        r, c = divmod(i, cols)
        return SQ3 * (c + 0.5 * (r & 1)), 1.5 * r

    taken = set()
    out = []
    for k, pk in enumerate(L["parks"]):
        if pk["name"] not in PARKS:
            continue
        kind, year = PARKS[pk["name"]]
        land = set(pk["cells"])
        target = max(0, round(pk["area_km2"] / HEX_KM2) - len(land))
        # Dijkstra-like growth over sea tiles, by straight distance to the nearest park land tile
        heap, seen, sea = [], set(), []
        for c in land:
            for j in nb(c):
                if owner[j] < 0 and j not in seen:
                    seen.add(j)
                    heapq.heappush(heap, (1.0, j, c))
        while heap and len(sea) < target:
            d, j, src = heapq.heappop(heap)
            if j in taken:
                continue
            touches_park = any(park_of.get(q) == k for q in nb(j))
            touches_other = any(owner[q] >= 0 and park_of.get(q) != k for q in nb(j))
            if touches_other and not touches_park:
                continue
            sea.append(j)
            taken.add(j)
            sx, sy = xy(src)
            for q in nb(j):
                if owner[q] < 0 and q not in seen:
                    seen.add(q)
                    qx, qy = xy(q)
                    heapq.heappush(heap, (math.hypot(qx - sx, qy - sy), q, src))
        sea.sort()
        out.append({"park": k, "name": pk["name"], "kind": kind, "designated": year, "sea_cells": sea,
                    "area_km2": pk["area_km2"], "sea_km2": round(len(sea) * HEX_KM2)})
        print(f"{pk['name']}: land {len(land)} tiles, sea {len(sea)}/{target} tiles (~{len(sea) * HEX_KM2:.0f} km²), OSM {pk['area_km2']} km²")
    doc = {"source": SOURCE, "parks": out}
    (WEB / "marine_parks.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")))
    sf = WEB / "sources.json"  # its line in the sources list (build.py adds it again when it rewrites sources.json)
    srcs = [x for x in json.loads(sf.read_text()) if x.get("id") != SOURCE["id"]] + [SOURCE]
    sf.write_text(json.dumps(srcs, ensure_ascii=False))


if __name__ == "__main__":
    main()
