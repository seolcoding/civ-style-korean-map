"""부산, 해양수도·관문도시: the facts the map tells about Busan as a port, a gateway and the seat of Korea's maritime
institutions, each with the page it comes from, and where its harbours are on the grid (for the cranes and ships the
city view draws).

  python scripts/busan.py      # writes web/data/busan.json (and its line in web/data/sources.json)

Everything here is curated by hand from official releases (해양수산부, 부산광역시, 부산항만공사, e-나라지표) and, where
an agency's own page could not be reached, from the newspaper report of that release; `src` names each one. Harbour
points are lat/lon on the water just off the quay; the script finds the city's coastal tiles beside each one (where
the quay cranes stand) and a lane over open water for the ships, so the browser does no searching.
"""
from __future__ import annotations

import datetime
import json
import math
import pathlib

from landmarks import Grid, SQ3, WEB

# ---- sources (id → name, publisher, address) ----
SRC = {
    "idx": ("항만 컨테이너 처리실적", "e-나라지표 (해양수산부)", "https://www.index.go.kr/unify/idx-info.do?idxCd=1267"),
    "bpa2025": ("2025년 부산항 컨테이너 물동량 2,488만 TEU, 역대 최대", "부산항만공사 발표 (2026.1.29 보도)", "https://v.daum.net/v/20260129110326732"),
    "national": ("2025년 전국 항만 물동량", "해양수산부 발표 (2026.1 보도)", "https://www.newsseoul.co.kr/news/view/1065583216092230"),
    "lloyds": ("One Hundred Container Ports 2026: 07 Busan", "Lloyd's List", "https://www.lloydslist.com/LL1157842/07-Busan-South-Korea"),
    "gimhae": ("김해공항 국제선 여객 1,000만 명 돌파", "부산광역시 (2025.12)", "https://www.busan.go.kr/nbtnewsBU/1710730"),
    "gadeok": ("가덕도신공항 부지조성공사 기본설계 착수", "부산광역시 (2026.3.5)", "https://www.busan.go.kr/bgi/news/1721254"),
    "mof": ("해양수산부 부산청사 개청식", "대한민국 정책브리핑 (2025.12.23)", "https://m.korea.kr/multi/policyPhotoView.do?bbsKey=68612"),
    "mofsite": ("해수부, 북항 1단계 재개발 부지에 신청사 확정", "YTN (2026.8.6)", "https://www.ytn.co.kr/_ln/0102_202608061656041401"),
    "hmm": ("HMM 본사 부산 이전 확정", "한국경제 (2026.4.30)", "https://www.hankyung.com/article/2026043096131"),
    "cluster": ("'해양수도' 완성 나선 부산, 해양·금융기관 추가 유치", "서울신문 (2026.11.4)", "https://m.go.seoul.co.kr/news/publicnews/local_govern/news_local/2026/11/04/20261104022002?cp=go"),
    "biff": ("제30회 부산국제영화제 결과 보고", "부산국제영화제", "https://www.biff.kr/kor/img/cont/2025_report_kor.pdf"),
    "beach": ("부산 해수욕장 7곳 올여름 2156만명 방문 (부산시 집계)", "서울신문 (2025.9.10)", "https://m.go.seoul.co.kr/news/2025/09/10/20250910021008"),
    "mackerel": ("부산공동어시장 2025년 고등어 위판량", "한국경제 (2025.12.13)", "https://www.hankyung.com/article/2025121312937"),
    "newport": ("부산항 신항, 2006년 3선석으로 개장", "대한민국 정책브리핑", "https://m.korea.kr/news/policyNewsView.do?newsId=148820259"),
    "northport": ("북항 재개발 1단계 부지조성·기반시설 준공", "해양수산부 (정책브리핑)", "https://m.korea.kr/briefing/pressReleaseView.do?newsId=156545397"),
    "port1876": ("부산항 개항", "부산광역시", "https://www.busan.go.kr/news/specnews/view?dataNo=42012"),
    "rail": ("경부선", "한국민족문화대백과사전", "https://encykorea.aks.ac.kr/Article/E0002461"),
    "hj": ("대한조선공사 (조선중공업, 1937)", "한국민족문화대백과사전", "https://encykorea.aks.ac.kr/Article/E0015189"),
}

# ---- the headline figures (value as shown, what it is, the year it is for, its source) ----
STATS = [
    ("container", "2,488만 TEU", "컨테이너 물동량", "2025년, 역대 최대 · 3년 연속 늘었다", "bpa2025"),
    ("globe", "세계 7위", "컨테이너 항만 순위", "2025년 실적 기준 · Lloyd's List 100대 항만", "lloyds"),
    ("route", "1,410만 TEU", "환적 물동량", "전체의 57% · 세계 2위 환적 거점", "bpa2025"),
    ("anchor", "77%", "전국 컨테이너 중 부산항", "전국 3,211만 TEU 가운데 (2025년)", "national"),
    ("plane", "1,000만 명", "김해공항 국제선 여객", "2025년 · 지방공항 처음", "gimhae"),
    ("waves", "2,156만 명", "해수욕장 7곳 방문객", "2025년 여름 · 해운대만 1,000만 명 안팎", "beach"),
    ("clapperboard", "22만여 명", "부산국제영화제 관객", "2025년 제30회 · 1996년 시작", "biff"),
    ("fish", "8만 3,130t", "공동어시장 고등어 위판", "2025년 · 한 해 전보다 23% 늘었다", "mackerel"),
]

# ---- 관문: by sea, by air, by rail ----
GATES = [
    ("sea", "바닷길", "부산항 신항 · 북항", "2006년 3선석으로 문을 연 신항이 지금은 컨테이너의 대부분을 받는다. 북항은 옛 부두를 공원과 업무지구로 바꾸는 재개발 중이다.", ["newport", "northport"], "부산항 신항"),
    ("air", "하늘길", "김해국제공항 → 가덕도신공항", "김해공항 국제선이 2025년 처음 1,000만 명을 넘었다. 가덕도신공항은 106개월 공사로 2035년 하반기 개항을 목표로 한다.", ["gimhae", "gadeok"], "김해국제공항"),
    ("rail", "철길", "경부선 · 경부고속철도 종점 부산역", "1905년 1월 1일 경부선 전 구간 영업이 시작될 때 초량역으로 문을 열었다. 서울역에서 441.7 km.", ["rail"], "부산역"),
]

# ---- 해양 기관과 기업 (city = the 자치구 it stands in) ----
INSTITUTIONS = [
    ("해양수산부", "2025년 12월 23일 부산 동구 임시청사에서 개청했다. 북항 1단계 재개발 부지에 신청사를 짓는다.", "부산 동구", ["mof", "mofsite"]),
    ("HMM", "국적 최대 해운사. 2026년 5월 임시주총에서 본점을 서울에서 부산으로 옮겼다.", "부산 동구", ["hmm"]),
    ("동삼혁신지구 해양클러스터", "한국해양과학기술원·한국해양수산개발원·국립해양조사원 등 해양 기관 10여 곳이 모여 있다.", "부산 영도구", ["cluster"]),
    ("HJ중공업 영도조선소", "1937년 조선중공업으로 세워진, 우리 조선업의 뿌리가 된 조선소.", "부산 영도구", ["hj"]),
]

# ---- 연표 ----
TIMELINE = [
    (1876, "부산항 개항", "port1876"),
    (1905, "경부선 개통, 초량역(지금의 부산역) 영업 시작", "rail"),
    (1937, "영도에 조선중공업(지금의 HJ중공업) 설립", "hj"),
    (1996, "제1회 부산국제영화제", "biff"),
    (2006, "부산항 신항 개장", "newport"),
    (2025, "해양수산부 부산 개청 · 김해공항 국제선 1,000만 명", "mof"),
    (2026, "HMM 본점 부산 이전", "hmm"),
    (2035, "가덕도신공항 개항 목표", "gadeok"),
]

# ---- what each 자치구 does for the port city (shown in its own panel); lm = landmark names to point at ----
DISTRICTS = {
    "부산 강서구": ("하늘·바다 관문", "신항 컨테이너 부두와 김해공항, 짓고 있는 가덕도신공항이 모두 이 구에 있다.", ["부산항 신항", "김해국제공항", "가덕도신공항 (건설 중)"]),
    "부산 남구": ("컨테이너 부두", "북항의 신선대·감만 부두가 남구 바닷가에 있다. 오륙도가 부산항의 들머리다.", ["북항 신선대·감만부두"]),
    "부산 동구": ("철길 관문 · 해양 행정", "경부선 종점 부산역과 국제여객터미널, 해양수산부 청사와 HMM 본점이 모였다.", ["부산역", "북항 재개발·국제여객터미널", "해양수산부"]),
    "부산 영도구": ("조선과 해양 연구", "1937년 세운 조선소와 해양 연구기관이 모인 동삼혁신지구가 있다.", ["HJ중공업 영도조선소", "동삼혁신지구 해양클러스터"]),
    "부산 중구": ("개항장", "1876년 개항한 부산항의 옛 중심. 자갈치시장이 남항에 붙어 있다.", ["자갈치시장"]),
    "부산 서구": ("수산 1번지", "공동어시장에서 우리 바다 고등어가 가장 많이 위판된다. 송도는 국내 첫 공설 해수욕장이다.", ["부산공동어시장"]),
    "부산 해운대구": ("영화와 바다", "부산국제영화제의 영화의전당과 여름 1,000만 명이 찾는 해운대해수욕장.", ["영화의전당", "해운대해수욕장"]),
    "부산 수영구": ("바다 야경", "광안대교와 광안리해수욕장.", ["광안대교", "광안리해수욕장"]),
}

# ---- harbours (lat/lon on the water just off the quay): container terminals get quay cranes and box ships, the
# fishing harbours small boats, the passenger port a ferry and a cruise ship ----
HARBORS = [
    ("부산 강서구", "container", 35.0700, 128.8250, 5),
    ("부산 남구", "container", 35.1020, 129.0850, 4),
    ("부산 동구", "ferry", 35.1120, 129.0540, 0),
    ("부산 영도구", "shipyard", 35.0950, 129.0440, 2),
    ("부산 중구", "fishing", 35.0930, 129.0310, 0),
    ("부산 서구", "fishing", 35.0820, 129.0250, 0),
]

SOURCE = {
    "id": "busan", "name": "해양수도 부산: 항만 물동량·관문·해양 기관·연표 (수기 정리)",
    "org": "부산항만공사·해양수산부(e-나라지표)·부산광역시·정책브리핑 발표와 그 보도 · 항목마다 출처 주소 (scripts/busan.py)",
    "url": "https://www.index.go.kr/unify/idx-info.do?idxCd=1267", "used_for": "부산 시도 패널의 해양수도 부분, 부산 자치구 패널, 도시 뷰의 항만",
}


def harbor(G, city_idx, lat, lon, cranes):
    """the water point, the city's coastal edges nearest it (for cranes), and a lane over open water through it"""
    x, y = G.world(lon, lat)
    centre = lambda i: (SQ3 * ((i % G.cols) + 0.5 * ((i // G.cols) & 1)), 1.5 * (i // G.cols))
    c0 = G.hex_at(x, y)
    if c0 < 0 or G.owner[c0] >= 0:  # the grid's coast is a tile wide: the nearest water tile, best one that touches the city
        r0, k0, best = int(y / 1.5), int(x / SQ3), None
        for row in range(r0 - 4, r0 + 5):
            for col in range(k0 - 4, k0 + 5):
                i = row * G.cols + col
                if G.owner[i] >= 0: continue
                sx, sy = centre(i)
                touch = any(G.owner[j] == city_idx for j in (G.hex_at(sx + SQ3 * math.cos(a), sy + SQ3 * math.sin(a)) for a in (k * math.pi / 3 for k in range(6))) if j >= 0)
                d = math.hypot(sx - x, sy - y) + (0 if touch else 1.2)  # (a 구 too small to reach the grid's sea gets the water nearest it)
                if best is None or d < best[0]: best = (d, sx, sy)
        assert best and best[0] < 4, f"harbour point {lat},{lon}: no water near"
        x, y = best[1], best[2]
    # the city's land tiles within 4 units that touch the sea: one quay edge per such tile, nearest first
    quays = []
    r0, c00 = int(y / 1.5), int(x / SQ3)
    for row in range(r0 - 4, r0 + 5):
        for col in range(c00 - 4, c00 + 5):
            i = row * G.cols + col
            if G.owner[i] != city_idx: continue
            lx, ly = centre(i)
            best = None
            for dr in (-1, 0, 1):
                for dc in (-1, 0, 1):
                    j = (row + dr) * G.cols + col + dc
                    if j == i or G.owner[j] >= 0: continue
                    sx, sy = centre(j)
                    if abs(math.hypot(sx - lx, sy - ly) - SQ3) > 0.01: continue  # not a neighbour
                    d = math.hypot((lx + sx) / 2 - x, (ly + sy) / 2 - y)
                    if best is None or d < best[0]: best = (d, (lx + sx) / 2, (ly + sy) / 2, math.atan2(sy - ly, sx - lx))
            if best: quays.append(best)
    quays.sort()
    q = [[round(a, 3), round(b, 3), round(h, 3)] for _, a, b, h in quays[:cranes]]
    # the lane: of 24 headings, the one with the longest run of water either side of the point (up to 2.4 units)
    def run(h, sign):
        n = 0
        for k in range(1, 25):
            px, py = x + sign * math.cos(h) * k * 0.1, y + sign * math.sin(h) * k * 0.1
            j = G.hex_at(px, py)
            if j < 0 or G.owner[j] >= 0: break
            n = k
        return n * 0.1
    lanes = sorted(((run(h, 1) + run(h, -1), h) for h in (math.pi * k / 24 for k in range(24))), reverse=True)
    L, h = lanes[0]
    a, b = max(0, run(h, -1) - 0.05), max(0, run(h, 1) - 0.05)  # (a little short of the last water sample, off the tile's rim)
    lane = [round(x - math.cos(h) * a, 3), round(y - math.sin(h) * a, 3), round(x + math.cos(h) * b, 3), round(y + math.sin(h) * b, 3)]
    assert L >= 0.6, f"no open water around {lat},{lon}"
    return {"x": round(x, 3), "y": round(y, 3), "quays": q, "lane": lane}


def main():
    G = Grid()
    ids = dict(G.city_names)
    by_name = G.city_by_name
    idx = {cid: k for k, cid in enumerate(G.city_ids)}
    lms = {it["name"] for it in json.loads((WEB / "landmarks.json").read_text())["items"]}
    for _, _, _, _, s in STATS: assert s in SRC, s
    for g in GATES: assert all(s in SRC for s in g[4]) and g[5] in lms, g
    for nm, (_, _, names) in DISTRICTS.items():
        assert nm in by_name, nm
        for n in names: assert n in lms, f"{nm}: landmark {n} is not in landmarks.json"
    harbors = []
    for nm, kind, lat, lon, cranes in HARBORS:
        h = harbor(G, idx[by_name[nm]], lat, lon, cranes)
        assert len(h["quays"]) >= min(1, cranes), f"{nm}: no quay"
        harbors.append({"city": by_name[nm], "kind": kind, **h})
    src = lambda k: {"id": k, "name": SRC[k][0], "org": SRC[k][1], "url": SRC[k][2]}
    doc = {
        "generated": datetime.date.today().isoformat(),
        "province": "26", "title": "해양수도 부산", "tagline": "바닷길·하늘길·철길이 만나는 관문도시",
        "stats": [{"icon": i, "value": v, "label": l, "sub": s, "src": k} for i, v, l, s, k in STATS],
        "gates": [{"kind": k, "label": lb, "name": n, "text": t, "src": s, "lm": lm} for k, lb, n, t, s, lm in GATES],
        "institutions": [{"name": n, "text": t, "city": by_name[c], "src": s} for n, t, c, s in INSTITUTIONS],
        "timeline": [{"year": y, "text": t, "src": s} for y, t, s in TIMELINE],
        "districts": {by_name[nm]: {"role": r, "text": t, "lm": names} for nm, (r, t, names) in DISTRICTS.items()},
        "harbors": harbors,
        "sources": {k: src(k) for k in SRC},
        "source": SOURCE,
    }
    (WEB / "busan.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")))
    sf = WEB / "sources.json"
    srcs = [x for x in json.loads(sf.read_text()) if x.get("id") != SOURCE["id"]] + [SOURCE]
    sf.write_text(json.dumps(srcs, ensure_ascii=False))
    print(f"busan.json: {len(STATS)} figures, {len(harbors)} harbours, quays {[len(h['quays']) for h in harbors]}", ids[by_name["부산 강서구"]])


if __name__ == "__main__":
    main()
