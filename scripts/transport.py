"""Intercity passenger transport: station boardings and rail OD flows → build/transport.json.

Sources (downloaded once, cached under raw/):
  - KOSIS 357 DT_357001_LD008 역별 여객승하차 실적(총계), 한국철도공사, 2024 (KTX·ITX·새마을·무궁화·통근 합계)
  - 공공데이터포털 15039959 (주)에스알_SRT역별 여객착발정보 (연도별 승·하차)
  - 공공데이터포털 15042894 (주)에스알_역간 이용인원 (2025 상반기, 출발역×도착역 행렬)
Station coordinates: raw/osm/stations.json (+ raw/osm/stations_extra.json from Overpass for names not found).
Downloaded files are parsed as data only.
"""
import csv, json, pathlib, sys, time
import requests

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import kosis
from layers import Grid

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / "raw"
UA = {"User-Agent": "korea-civ-map/0.1"}
DATA_GO = "https://www.data.go.kr"

FILES = {  # dir: (publicDataPk, publicDataDetailPk)
    "srt": ("15042894", "uddi:6117096f-f543-499a-9191-91d33ec6047d"),
    "srt_station": ("15039959", "uddi:541fcd58-d967-4547-97e7-b08175922aad"),
}
# station key → OSM name (and optional latitude band for names used twice in Korea)
ALIAS = {"여수EXPO": "여수엑스포", "김천구미": "김천(구미)", "판교(경기)": "판교", "판교(충남)": "판교"}
LAT_BAND = {"판교(경기)": (37.2, 37.6), "판교(충남)": (35.9, 36.4)}
RENAME = {"신경주": "경주", "여수엑스포": "여수EXPO", "여수엑수포": "여수EXPO"}  # unify station keys across sources
# KOSIS LD008 already includes the SRT stations (rows after "㈜SR"), so the SRT station file only splits SRT from Korail.
STATION_YEAR = "2024"
SKIP = {"한국철도공사", "㈜SR"}


def fetch(d):
    pk, dpk = FILES[d]
    out = RAW / d / f"{d}.csv"
    if out.exists():
        return out
    out.parent.mkdir(parents=True, exist_ok=True)
    meta = requests.get(f"{DATA_GO}/tcs/dss/selectFileDataDownload.do", headers=UA, timeout=60,
                        params=dict(publicDataPk=pk, publicDataDetailPk=dpk, fileDetailSn=1)).json()
    r = requests.get(f"{DATA_GO}/cmm/cmm/fileDownload.do", headers=UA, timeout=120,
                     params=dict(atchFileId=meta["atchFileId"], fileDetailSn=meta["fileDetailSn"], dataNm=d))
    r.raise_for_status()
    out.write_bytes(r.content)
    return out


def read_csv(p):
    raw = p.read_bytes()
    for enc in ("utf-8-sig", "cp949"):
        try:
            return list(csv.reader(raw.decode(enc).splitlines()))
        except UnicodeDecodeError:
            pass
    raise ValueError(p)


def num(x):
    x = (x or "").replace(",", "").strip()
    return float(x) if x else None


def norm(n):
    return n.strip().removesuffix("역").replace(" ", "")


def key(n):
    n = norm(n)
    return RENAME.get(n, n)


class Stations:
    def __init__(self, G):
        self.G = G
        self.by = {}
        for f in ("stations.json", "stations_extra.json"):
            p = RAW / "osm" / f
            if p.exists():
                for e in json.loads(p.read_text())["elements"]:
                    t = e.get("tags", {})
                    for k in ("name", "name:ko"):
                        if t.get(k):
                            self.by.setdefault(norm(t[k]), []).append(e)

    @staticmethod
    def _rank(e):
        t = e.get("tags", {})
        s = 0
        if "한국철도공사" in t.get("operator", "") or "에스알" in t.get("operator", ""):
            s -= 4
        if t.get("train") == "yes":
            s -= 2
        if t.get("station") == "subway" or t.get("subway") == "yes" and t.get("train") != "yes":
            s += 3
        return s

    def find(self, name):
        n = norm(ALIAS.get(name, name))
        lo, hi = LAT_BAND.get(name, (33, 39))
        cands = []
        for e in self.by.get(n, []):
            lon, lat = (e["lon"], e["lat"]) if "lat" in e else (e.get("center", {}).get("lon"), e.get("center", {}).get("lat"))
            if lon is None or not (124 < lon < 132 and lo < lat < hi):
                continue
            cands.append((self._rank(e), lon, lat))
        if not cands:
            return None
        cands.sort()
        return cands[0][1], cands[0][2]

    def overpass(self, names):
        """Look up missing station names in Korea once; cache to raw/osm/stations_extra.json."""
        p = RAW / "osm" / "stations_extra.json"
        if p.exists() or not names:
            return
        rx = "|".join(sorted({norm(ALIAS.get(n, n)) for n in names}))
        q = (f'[out:json][timeout:180];area["ISO3166-1"="KR"]->.a;(nwr["railway"~"station|halt"]["name"~"^({rx})(역)?$"](area.a);'
             f'nwr["public_transport"="station"]["name"~"^({rx})(역)?$"](area.a););out center tags;')
        for attempt in range(3):
            r = requests.post("https://overpass-api.de/api/interpreter", data={"data": q}, headers=UA, timeout=240)
            if r.ok:
                p.write_text(r.text)
                break
            time.sleep(20)
        self.__init__(self.G)


def main():
    g = json.loads((ROOT / "build" / "grid.json").read_text())
    adm = json.loads((ROOT / "build" / "admin.json").read_text())
    G = Grid(g)
    city_ids = g["city_ids"]
    cname = {c["id"]: c["name"] for c in adm["cities"]}
    # grid.json and admin.json are rebuilt by grid.py; refuse to mix two different builds
    if len(g["owner"]) != g["cols"] * g["rows"] or not set(city_ids) <= set(cname) or max(g["owner"]) >= len(city_ids):
        raise RuntimeError("build/grid.json and build/admin.json are inconsistent (grid rebuild in progress?) — retry later")

    # point-in-polygon on 행정동 boundaries → 시군구 → our city; hex grid as fallback (offshore points)
    import shapely
    from shapely.geometry import shape, Point
    feats = json.loads((RAW / "admdong_20261001.geojson").read_text())["features"]
    polys = [shape(f["geometry"]) for f in feats]
    tree = shapely.STRtree(polys)
    # city ids are whatever the current admin.json defines; if a 시군구 code appears in several cities,
    # the most specific one (fewest 시군구) wins, so 자치구-level cities beat a whole 광역시
    sgg2city = {}
    for c in sorted(adm["cities"], key=lambda c: -len(c.get("sgg") or [])):
        for s in c.get("sgg") or []:
            sgg2city[s] = c["id"]

    def city(lon, lat):
        pt = Point(lon, lat)
        for i in tree.query(pt, predicate="intersects"):
            c = sgg2city.get(feats[int(i)]["properties"]["sgg"])
            if c:
                return c
        h = G.snap([lon], [lat], rings=2)[0]
        if h < 0 or G.owner[h] < 0:
            return None
        return city_ids[int(G.owner[h])]

    # --- station boardings: Korail (KOSIS, all train types) + SRT
    acc = {}
    for x in kosis.get("357", "DT_357001_LD008", objL2="ALL"):
        if x["PRD_DE"] != STATION_YEAR or x["C1_NM"] in SKIP or x["ITM_NM"] not in ("승차", "하차"):
            continue
        s = acc.setdefault(key(x["C1_NM"]), {"total_b": 0, "total_a": 0, "srt_b": 0, "srt_a": 0})
        s["total_b" if x["ITM_NM"] == "승차" else "total_a"] += float(x["DT"] or 0)
    rows = read_csv(fetch("srt_station"))
    hdr = rows[0]
    ib, ia = hdr.index(f"{STATION_YEAR}년승차"), hdr.index(f"{STATION_YEAR}년하차")
    for r in rows[1:]:
        if not r or not r[0].strip() or r[0].strip() in ("합계", "계"):
            continue
        s = acc.setdefault(key(r[0]), {"total_b": 0, "total_a": 0, "srt_b": 0, "srt_a": 0})
        s["srt_b"] += num(r[ib]) or 0
        s["srt_a"] += num(r[ia]) or 0

    # --- SRT OD matrix (rows = 출발역, columns = 도착역)
    od = read_csv(fetch("srt"))
    dest = [key(c) for c in od[0][1:]]
    pairs = []
    for r in od[1:]:
        if not r or not r[0].strip():
            continue
        for j, v in enumerate(r[1:]):
            v = num(v)
            if v and dest[j] != key(r[0]):
                pairs.append((key(r[0]), dest[j], v))

    S = Stations(G)
    names = set(acc) | {a for a, _, _ in pairs} | {b for _, b, _ in pairs}
    S.overpass([n for n in names if not S.find(n)])
    pos = {n: S.find(n) for n in names}
    missing = sorted(n for n, p in pos.items() if not p)

    stations = []
    for n, s in sorted(acc.items(), key=lambda kv: -kv[1]["total_b"]):
        p = pos.get(n)
        if not p or not (s["total_b"] or s["total_a"]):
            continue
        stations.append({"name": n, "lon": round(p[0], 5), "lat": round(p[1], 5), "city_id": city(*p),
                         "city_name": cname.get(city(*p)),
                         "boardings": int(s["total_b"]), "alightings": int(s["total_a"]),
                         "korail_boardings": int(s["total_b"] - s["srt_b"]), "srt_boardings": int(s["srt_b"]),
                         "year": int(STATION_YEAR)})

    flows_dir = []
    for a, b, v in pairs:
        if pos.get(a) and pos.get(b):
            flows_dir.append((a, b, v))
    # undirected pair totals are what a flow line shows; keep both directions as fields
    und = {}
    for a, b, v in flows_dir:
        k = tuple(sorted((a, b)))
        e = und.setdefault(k, {"ab": 0, "ba": 0})
        e["ab" if (a, b) == k else "ba"] += v
    flows = []
    for (a, b), e in sorted(und.items(), key=lambda kv: -(kv[1]["ab"] + kv[1]["ba"])):
        (x1, y1), (x2, y2) = pos[a], pos[b]
        ca, cb = city(x1, y1), city(x2, y2)
        flows.append({"from": a, "to": b, "from_city": ca, "to_city": cb,
                      "from_city_name": cname.get(ca), "to_city_name": cname.get(cb),
                      "lon1": round(x1, 5), "lat1": round(y1, 5), "lon2": round(x2, 5), "lat2": round(y2, 5),
                      "volume": int(e["ab"] + e["ba"]), "volume_ab": int(e["ab"]), "volume_ba": int(e["ba"]),
                      "mode": "rail", "operator": "SRT", "year": 2025, "period": "2025년 1~6월 누계(양방향 합)"})

    sources = [
        {"id": "kosis_357_ld008", "name": "역별 여객승하차 실적(총계)", "org": "한국철도공사 (KOSIS 357 DT_357001_LD008)",
         "vintage": "2024년", "url": "https://kosis.kr/statHtml/statHtml.do?orgId=357&tblId=DT_357001_LD008",
         "used_for": "역별 승하차 인원(코레일 KTX·ITX·새마을·무궁화·통근 합계)"},
        {"id": "srt_station", "name": "(주)에스알_SRT역별 여객착발정보", "org": "(주)에스알 (공공데이터포털 15039959)",
         "vintage": "2016~2025년 연간 (2024년 사용)", "url": "https://www.data.go.kr/data/15039959/fileData.do",
         "used_for": "SRT 역별 승하차 인원"},
        {"id": "srt_od", "name": "(주)에스알_역간 이용인원", "org": "(주)에스알 (공공데이터포털 15042894)",
         "vintage": "2025년 상반기", "url": "https://www.data.go.kr/data/15042894/fileData.do",
         "used_for": "SRT 출발역×도착역 수송 인원 흐름선. 설명에는 '일평균'으로 적혀 있으나 합계가 반기 승차 인원과 맞아 1~6월 누계로 본다"},
        {"id": "osm_stations", "name": "OpenStreetMap 철도역", "org": "OpenStreetMap 기여자 (ODbL)", "vintage": "2026년",
         "url": "https://www.openstreetmap.org", "used_for": "역 좌표"},
    ]
    out = {"stations": stations, "flows": flows, "sources": sources,
           "notes": ["KTX(코레일) 역간 OD와 고속·시외버스 노선별 수송 인원은 공개 파일이 없어 흐름선은 SRT만 담았다."],
           "unmatched_stations": missing}
    (ROOT / "build" / "transport.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
    print(f"stations {len(stations)}  flows {len(flows)}  unmatched {len(missing)}: {missing}")
    print("no city:", [s["name"] for s in stations if not s["city_id"]])
    for f in flows[:12]:
        print(f'{f["from"]}({f["from_city_name"]}) – {f["to"]}({f["to_city_name"]}): {f["volume"]:,}')
    for s in stations[:10]:
        print(s["name"], cname.get(s["city_id"]), f'{s["boardings"]:,}')


if __name__ == "__main__":
    main()
