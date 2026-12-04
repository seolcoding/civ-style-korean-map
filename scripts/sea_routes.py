"""뱃길: the main 연안여객선 (coastal passenger ferry) routes, as lines on the sea.

Hand-picked from the routes 한국해운조합·해양수산부 list for 연안여객선 (the long-standing island and 제주 lines), drawn
port to port along the shortest way over the sea tiles. Port positions are the passenger terminals, typed by
hand. They are a picture of where the ferries go, not a timetable: whether a line sails today, and how often, changes
with the season and the operator.

Checks every route: the stretch away from its two ports must not cross land tiles. Writes web/data/sea_routes.json.
Run: uv run python scripts/sea_routes.py
"""
import json, math, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from landmarks import Grid  # noqa: E402

# ports (lon, lat): 연안여객터미널 or the island's main harbour
P = {
    "인천": (126.598, 37.452), "백령도": (124.720, 37.952), "덕적도": (126.150, 37.228),
    "대천": (126.515, 36.325), "외연도": (126.080, 36.226), "군산": (126.645, 35.985), "어청도": (125.985, 36.120),
    "목포": (126.390, 34.783), "흑산도": (125.432, 34.681), "홍도": (125.196, 34.687), "제주": (126.540, 33.522),
    "진도": (126.215, 34.378), "완도": (126.760, 34.310), "녹동": (127.085, 34.522), "여수": (127.745, 34.737),
    "거문도": (127.310, 34.030), "통영": (128.425, 34.840), "욕지도": (128.265, 34.637), "부산": (129.045, 35.105),
    "포항": (129.385, 36.045), "후포": (129.457, 36.680), "묵호": (129.117, 37.550), "강릉": (128.950, 37.772),
    "울릉도": (130.905, 37.484),
}
# routes: from → to. The line itself is found on the grid (sea tiles, shortest way round the islands; see path()).
ROUTES = [("인천", "백령도"), ("인천", "덕적도"), ("대천", "외연도"), ("군산", "어청도"), ("목포", "흑산도"), ("흑산도", "홍도"),
          ("목포", "제주"), ("진도", "제주"), ("완도", "제주"), ("녹동", "제주"), ("여수", "제주"), ("여수", "거문도"),
          ("통영", "욕지도"), ("부산", "제주"), ("포항", "울릉도"), ("후포", "울릉도"), ("묵호", "울릉도"), ("강릉", "울릉도")]

SOURCE = {"id": "sea_routes", "name": "연안여객선 주요 항로 (뱃길)",
          "org": "한국해운조합 가보고싶은섬·해양수산부 연안여객선 항로를 바탕으로 손으로 그린 선 · scripts/sea_routes.py",
          "url": "https://island.haewoon.co.kr/",
          "used_for": "바다 위 뱃길 점선과 오가는 배. 운항 여부와 횟수는 계절·선사에 따라 바뀌며 시간표가 아님."}


SQ3 = math.sqrt(3)


def path(G, a, b):
    """shortest way from port a to port b over the hex grid: sea tiles cost their length, a sea tile beside land a
    little more (ferries keep off the rocks), a land tile a lot (only where a channel is narrower than a tile).
    Then thinned and rounded (Chaikin), with the two ports at the ends."""
    import heapq
    cols, rows = G.cols, G.rows
    def nb(i):
        r, c = divmod(i, cols)
        odd = r & 1
        for dr, dc in ((0, -1), (0, 1), (-1, -1 + odd), (-1, odd), (1, -1 + odd), (1, odd)):
            rr, cc = r + dr, c + dc
            if 0 <= rr < rows and 0 <= cc < cols:
                yield rr * cols + cc
    land = lambda i: G.owner[i] >= 0
    coast = lambda i: any(land(j) for j in nb(i))
    def cxy(i):
        r, c = divmod(i, cols)
        return SQ3 * (c + 0.5 * (r & 1)), 1.5 * r
    (ax, ay), (bx, by) = G.world(*P[a]), G.world(*P[b])
    def near_sea(x, y):
        best = None
        for dx in range(-8, 9):
            for dy in range(-8, 9):
                i = G.hex_at(x + dx * 0.5, y + dy * 0.5)
                if i >= 0 and not land(i):
                    d = dx * dx + dy * dy
                    if best is None or d < best[0]:
                        best = (d, i)
        return best[1]
    s, t = near_sea(ax, ay), near_sea(bx, by)
    tx, ty = cxy(t)
    dist, prev, heap = {s: 0.0}, {}, [(0.0, s)]
    while heap:
        _, i = heapq.heappop(heap)
        if i == t:
            break
        d0 = dist[i]
        for j in nb(i):
            w = SQ3 * (40 if land(j) else 1.35 if coast(j) else 1.0)
            nd = d0 + w
            if nd < dist.get(j, 1e18):
                dist[j], prev[j] = nd, i
                jx, jy = cxy(j)
                heapq.heappush(heap, (nd + math.hypot(jx - tx, jy - ty), j))
    cells = [t]
    while cells[-1] != s:
        cells.append(prev[cells[-1]])
    pts = [(ax, ay)] + [cxy(i) for i in reversed(cells)] + [(bx, by)]
    # thin: keep a point only where the line would otherwise cut across land
    def clear(p, q):
        L = math.dist(p, q)
        for k in range(1, int(L / 0.25)):
            f = k * 0.25 / L
            i = G.hex_at(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f)
            if i >= 0 and land(i):
                return False
        return True
    keep, k = [pts[0]], 0
    while k < len(pts) - 1:
        j = len(pts) - 1
        while j > k + 1 and not clear(pts[k], pts[j]):
            j -= 1
        keep.append(pts[j]); k = j
    for _ in range(2):  # Chaikin rounding, ends fixed
        sm = [keep[0]]
        for p, q in zip(keep, keep[1:]):
            sm += [(0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]), (0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1])]
        sm.append(keep[-1]); keep = sm
    return keep


def main():
    G = Grid()
    out, bad = [], 0
    for a, b in ROUTES:
        xy = path(G, a, b)
        total = sum(math.dist(xy[k], xy[k + 1]) for k in range(len(xy) - 1))
        land, run = 0, 0.0
        for p, q in zip(xy, xy[1:]):
            L = math.dist(p, q)
            for s_ in range(int(L / 0.3) + 1):
                f = s_ * 0.3 / L if L else 0
                d = run + s_ * 0.3
                i = G.hex_at(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f)
                if 3 < d < total - 3 and i >= 0 and G.owner[i] >= 0:
                    land += 1
            run += L
        if land > 10:
            bad += 1
        print(f"  {a}–{b}: {total:.0f} km, {len(xy)} points, {land * 0.3:.1f} km over land tiles")
        out.append({"from": a, "to": b, "km": round(total), "line": [[round(x, 2), round(y, 2)] for x, y in xy]})
    ports = [{"name": n, "x": round(G.world(*P[n])[0], 2), "y": round(G.world(*P[n])[1], 2)} for n in P]
    doc = {"source": SOURCE, "routes": out, "ports": ports}
    (ROOT / "web" / "data" / "sea_routes.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")))
    sf = ROOT / "web" / "data" / "sources.json"  # its line in the sources list (build.py adds it again when it rewrites sources.json)
    srcs = [x for x in json.loads(sf.read_text()) if x.get("id") != SOURCE["id"]] + [SOURCE]
    sf.write_text(json.dumps(srcs, ensure_ascii=False))
    print(f"{len(out)} routes, {sum(r['km'] for r in out)} km; {bad} with more than 3 km over land tiles")


if __name__ == "__main__":
    main()
