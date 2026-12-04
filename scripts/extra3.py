"""Five Korea lenses: 재정자립도, 전월세, 응급실·소아과 거리, 초등학생 수, 초미세먼지.

Outputs (build/):
  extra3_city.json      {city_id: {metric: value}}       merged into cities.json by build.py, like extra.py/extra2.py
  extra3_sources.json   [{id, name, org, vintage, url, used_for}]
  extra3_catalog.json   lens_catalog.json entries for the five lenses (build.py appends them)

Metrics
  fiscal_independence   재정자립도, 세입과목 개편 후 (%)                         KOSIS DT_1YL20921 (행정안전부)
  renter_share          일반가구 가운데 전세·월세·사글세 가구 (0–1)              KOSIS DT_1PE2502 (인구주택총조사)
  er_km                 사는 곳에서 가장 가까운 응급실까지 직선거리, 인구 가중 평균 (km)   국립중앙의료원 응급의료기관 목록
  peds_km               같은 방식, 소아청소년과가 있는 병·의원까지 (km)          건강보험심사평가원 병원정보서비스
  elem_change_10y       초등학생 수 10년 증감률 (%)                          KOSIS DT_1YL21241 (교육부 교육기본통계)
  pm25                  초미세먼지(PM2.5) 최근 12개월 평균 농도 (㎍/㎥)            KOSIS DT_106N_03_0200145 (환경부 에어코리아)

Distances use the map's own 1 km hexes (web/data/world.json): every inhabited hex is measured to its nearest facility
and the city value is the mean over its hexes weighted by their residents, i.e. how far the average resident lives.

Keys come from env (KOSIS_API_KEY, PUBLIC_DATA_API_KEY) and are never written or printed; responses are cached under
raw/. A source that fails is reported and skipped, the others still land.

  uv run python scripts/extra3.py            # build/extra3_*.json
  uv run python scripts/extra3.py --apply    # also patch web/data/* in place (when the full build can't run here)
  uv run python scripts/extra3.py --apply-only   # patch web/data/* from the last run's build/extra3_*.json
"""
import json
import math
import os
import pathlib
import re
import sys
import urllib.parse
import xml.etree.ElementTree as ET

import numpy as np

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import kosis  # noqa: E402
from extra2 import CITIES, IDS, NAME, REPORT, kurl, latest, num, period, resolve, rate_map  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
WEB = ROOT / "web" / "data"
RAW = ROOT / "raw" / "datago"

CITY = {cid: {} for cid in IDS}
SOURCES = []
INFO = {}  # metric → vintage
POP = {c["id"]: c["population"] for c in CITIES}


def put(metric, vals, nd, vintage):
    for cid, v in vals.items():
        if cid in CITY and v is not None and not math.isnan(v):
            CITY[cid][metric] = round(v, nd)
    INFO[metric] = vintage


# ---------------------------------------------------------------- 1. 재정자립도
def fiscal():
    prd, rows = latest(kosis.get("101", "DT_1YL20921", itmId="T20"))
    vals = rate_map(rows, "fiscal")
    jeju = next((num(r["DT"]) for r in rows if r["C1_NM"].strip() in ("제주특별자치도", "제주도")), None)
    for c in CITIES:  # 제주시·서귀포시 are 행정시 without a budget of their own: they take the 도's
        if c["province"] == "50" and c["id"] not in vals and jeju is not None:
            vals[c["id"]] = jeju
    put("fiscal_independence", vals, 1, period(prd))
    SOURCES.append(dict(id="fiscal", name="재정자립도(시도/시/군/구)", org="행정안전부 · KOSIS DT_1YL20921 (e-지방지표)", vintage=period(prd),
                        url=kurl(101, "DT_1YL20921"),
                        used_for="재정자립도(세입과목 개편 후) = (지방세 + 세외수입) ÷ 일반회계 예산 × 100. 시는 시 행의 값을 쓴다. 2026년에 나뉜 인천 자치구는 옛 구의 값, 제주시·서귀포시(행정시)는 제주특별자치도의 값"))


# ---------------------------------------------------------------- 2. 전월세 가구 비율
def renters():
    rows = kosis.get("101", "DT_1PE2502", prdSe="F", objL2="00")  # 5년 주기 표
    prd = max(r["PRD_DE"] for r in rows)
    rows = [r for r in rows if r["PRD_DE"] == prd]
    total = resolve([r for r in rows if r["ITM_ID"] == "T10"], "renters total")
    rent = {}
    for itm in ("T12", "T13", "T14", "T15"):  # 전세, 보증금 있는 월세, 보증금 없는 월세, 사글세
        for cid, v in resolve([r for r in rows if r["ITM_ID"] == itm], f"renters {itm}").items():
            rent[cid] = rent.get(cid, 0) + v
    put("renter_share", {c: rent[c] / total[c] for c in rent if total.get(c)}, 4, period(prd))
    SOURCES.append(dict(id="renters", name="거처의 종류별/점유형태별 가구(일반가구)-시군구", org="통계청 인구주택총조사 · KOSIS DT_1PE2502",
                        vintage=period(prd), url=kurl(101, "DT_1PE2502"),
                        used_for="전월세 가구 비율 = (전세 + 보증금 있는 월세 + 보증금 없는 월세 + 사글세) ÷ 일반가구"))


# ---------------------------------------------------------------- 3. 초등학생 수 10년 증감
def students():
    rows = kosis.get("101", "DT_1YL21241", newEstPrdCnt=11)
    years = sorted({r["PRD_DE"] for r in rows})
    a, b = years[0], years[-1]
    then = resolve([r for r in rows if r["PRD_DE"] == a], f"students {a}")
    now = resolve([r for r in rows if r["PRD_DE"] == b], f"students {b}")
    put("elem_change_10y", {c: 100 * (now[c] / then[c] - 1) for c in now if then.get(c)}, 1, f"{a}→{b}")
    SOURCES.append(dict(id="students", name="초등학교 학생수(시도/시/군/구)", org="교육부 교육기본통계 · KOSIS DT_1YL21241 (e-지방지표)",
                        vintage=f"{a}→{b}", url=kurl(101, "DT_1YL21241"),
                        used_for=f"초등학생 수 10년 증감률 = {b}년 ÷ {a}년 − 1. 2026년에 나뉜 인천 자치구는 옛 구의 학생 수를 인구 비율로 나눔"))


# ---------------------------------------------------------------- 4. 초미세먼지
METRO_NM = {"서울특별시": "11", "부산광역시": "26", "대구광역시": "27", "인천광역시": "28", "광주광역시": "12",
            "대전광역시": "30", "울산광역시": "31", "세종특별자치시": "36"}
PM_ALIAS = {"울릉도": "울릉"}


def pm_city_map(rows):
    """rows of one month, in table order → {city_id: value}. The table lists each 특별시·광역시 as one row (its 구 and 군
    all take it) and the 시·군 of each 도 by bare name ("고성", "광주"); a name used twice is told apart by the
    province of the rows around it. A 군 without a station takes its 도평균 row."""
    cands = {}
    for c in CITIES:
        if c.get("metro"):
            continue
        base = re.sub(r"(시|군)$", "", c["name"])
        cands.setdefault(base, []).append(c)
    metro_of = {}
    for c in CITIES:
        if c.get("metro"):
            key = "12m" if c["province"] == "12" else c["province"]
            metro_of.setdefault(key, []).append(c["id"])
    out, prov, avg = {}, None, {}
    for r in rows:
        nm, v = r["C1_NM"].strip(), num(str(r["DT"]).rstrip("*"))
        if v is None or nm == "총계":
            continue
        if nm in METRO_NM:
            p = METRO_NM[nm]
            for cid in (["36110"] if p == "36" else metro_of.get("12m" if p == "12" else p, [])):
                out[cid] = v
            continue
        if nm == "도평균":  # listed inside its 도's block
            if prov:
                avg[prov] = v
            continue
        cs = cands.get(PM_ALIAS.get(nm, nm), [])
        if len(cs) > 1 and prov:
            cs = [c for c in cs if c["province"] == prov] or cs
        if len(cs) != 1:
            REPORT.append(f"  pm25: unmatched {nm} ({len(cs)} candidates)")
            continue
        prov = cs[0]["province"]
        out[cs[0]["id"]] = v
    filled = []
    for c in CITIES:
        if c["id"] not in out and not c.get("metro") and avg.get(c["province"]) is not None:
            out[c["id"]] = avg[c["province"]]
            filled.append(c["id"])
    return out, filled


def pm25():
    rows = kosis.get("106", "DT_106N_03_0200145", prdSe="M", newEstPrdCnt=12)
    months = sorted({r["PRD_DE"] for r in rows})
    acc, filled_any = {}, set()
    for m in months:
        vals, filled = pm_city_map([r for r in rows if r["PRD_DE"] == m])
        filled_any |= set(filled)
        for cid, v in vals.items():
            acc.setdefault(cid, []).append(v)
    vint = f"{months[0][:4]}.{months[0][4:]}~{months[-1][:4]}.{months[-1][4:]}"
    put("pm25", {c: sum(v) / len(v) for c, v in acc.items() if len(v) >= 9}, 1, vint)
    if filled_any:
        REPORT.append(f"  pm25: 도평균 for {len(filled_any)} 군 without a station: {[NAME[c] for c in sorted(filled_any)][:20]}")
    SOURCES.append(dict(id="pm25", name="미세먼지(PM2.5) 월별 도시별 대기오염도", org="환경부 국립환경과학원 에어코리아 · KOSIS DT_106N_03_0200145",
                        vintage=vint, url=kurl(106, "DT_106N_03_0200145"),
                        used_for="최근 12개월 월평균 농도의 평균. 특별시·광역시는 시 전체 값 하나를 모든 구·군에 쓰고, 측정소가 없는 군은 도 평균"))


# ---------------------------------------------------------------- 5. 응급실·소아과 거리
def datago(url, cache, **params):
    """data.go.kr XML → list of <item> dicts, every page, cached under raw/datago/."""
    RAW.mkdir(parents=True, exist_ok=True)
    cf = RAW / f"{cache}.json"
    if cf.exists():
        return json.loads(cf.read_text())
    key = urllib.parse.unquote(os.environ["PUBLIC_DATA_API_KEY"])
    items, page = [], 1
    while True:
        pf = RAW / f"{cache}.p{page}.xml"  # pages are kept as they come, so a dropped connection resumes here
        if pf.exists():
            body = pf.read_text()
        else:
            for _ in range(5):  # the gateway sometimes answers 200 with <errMsg>HTTP_ERROR</errMsg>: ask again
                body = kosis.http_get(url, {"serviceKey": key, "pageNo": page, "numOfRows": 1000, **params}, tries=20)
                if "HTTP_ERROR" not in body:
                    break
        root = ET.fromstring(body)
        msg = root.findtext(".//errMsg") or ""
        code = root.findtext(".//resultCode")
        if msg or (code not in (None, "00")):
            raise RuntimeError(f"{cache}: {msg or root.findtext('.//resultMsg')} {root.findtext('.//returnAuthMsg') or ''}".strip())
        if not pf.exists():
            pf.write_text(body)
        got = [{ch.tag: (ch.text or "").strip() for ch in it} for it in root.iter("item")]
        items += got
        total = int(root.findtext(".//totalCount") or 0)
        if not got or len(items) >= total:
            break
        page += 1
    cf.write_text(json.dumps(items, ensure_ascii=False))
    return items


def grid_origin():
    """MINX/MAXY of the map grid, read from web/js/geo.js so the app and this script can't disagree."""
    src = (ROOT / "web" / "js" / "geo.js").read_text()
    m = re.search(r"MINX\s*=\s*([\d.]+),\s*MAXY\s*=\s*([\d.]+)", src)
    return float(m.group(1)), float(m.group(2))


def utmk(lon, lat):
    from pyproj import Transformer
    return Transformer.from_crs(4326, 5179, always_xy=True).transform(lon, lat)


def hexes():
    """Inhabited land hexes of the map: EPSG:5179 centres (m), residents, owning city id."""
    W = json.loads((WEB / "world.json").read_text())
    minx, maxy = grid_origin()
    cols, R = W["cols"], W["R"]
    r_, c_ = np.divmod(np.array(W["cells"]), cols)
    x = minx + math.sqrt(3) * R * (c_ + 0.5 * (r_ & 1))
    y = maxy - 1.5 * R * r_
    pop = np.array([p or 0 for p in W["pop"]], dtype=float)
    owner = np.array(W["owner"])
    ids = sorted(IDS)  # owner indexes the sorted city ids (web/js/app.js cityOfOwner)
    keep = (pop > 0) & (owner >= 0)
    return x[keep], y[keep], pop[keep], [ids[o] for o in owner[keep]]


def nearest_km(hx, hy, fx, fy):
    out = np.empty(len(hx))
    for s in range(0, len(hx), 2000):
        dx = hx[s:s + 2000, None] - fx[None, :]
        dy = hy[s:s + 2000, None] - fy[None, :]
        out[s:s + 2000] = np.sqrt((dx * dx + dy * dy).min(axis=1)) / 1000
    return out


def access_metric(metric, pts, label):
    fx, fy = (np.asarray(v) for v in utmk([p[0] for p in pts], [p[1] for p in pts]))
    hx, hy, pop, owner = hexes()
    d = nearest_km(hx, hy, fx, fy)
    num_, den = {}, {}
    for di, pi, cid in zip(d, pop, owner):
        num_[cid] = num_.get(cid, 0) + di * pi
        den[cid] = den.get(cid, 0) + pi
    put(metric, {c: num_[c] / den[c] for c in num_ if den[c] > 0}, 1, INFO.get(metric, ""))
    nat = float((d * pop).sum() / pop.sum())
    REPORT.append(f"  {label}: {len(pts)} facilities, national resident-weighted mean {nat:.1f} km")


def emergency():
    items = datago("https://apis.data.go.kr/B552657/ErmctInfoInqireService/getEgytListInfoInqire", "egyt_list")
    pts = [(float(i["wgs84Lon"]), float(i["wgs84Lat"])) for i in items if i.get("wgs84Lon") and i.get("wgs84Lat")]
    INFO["er_km"] = "2026.12"
    access_metric("er_km", pts, "er_km")
    SOURCES.append(dict(id="er", name="전국 응급의료기관 목록", org="국립중앙의료원 · 공공데이터포털 응급의료기관 정보 조회 서비스",
                        vintage="2026.12", url="https://www.data.go.kr/data/15000563/openapi.do",
                        used_for=f"응급실 거리: 응급의료기관·응급실운영신고기관 {len(pts)}곳. 사람이 사는 1 km 칸마다 가장 가까운 곳까지 직선거리를 재고, 시군구 안에서 주민 수로 가중평균"))


def pediatrics():
    items = datago("https://apis.data.go.kr/B551182/hospInfoServicev2/getHospBasisList", "hosp_peds", dgsbjtCd="11")
    # dgsbjtCd=11 returns every place that lists 소아청소년과 among its 진료과목 (most 내과·가정의학과 의원 do). Keep
    # the ones a parent would call a 소아과: 상급종합·종합병원 (a pediatrics department with its own doctors) and 병·의원
    # whose name says 소아/어린이/아동/아이.
    keep = [i for i in items if i.get("clCd") in ("01", "11") or re.search(r"소아|어린이|아동|아이", i.get("yadmNm", ""))]
    REPORT.append(f"  peds_km: {len(keep)} of {len(items)} places listing 소아청소년과 kept")
    pts = [(float(i["XPos"]), float(i["YPos"])) for i in keep if i.get("XPos") and i.get("YPos")]
    INFO["peds_km"] = "2026.12"
    access_metric("peds_km", pts, "peds_km")
    SOURCES.append(dict(id="peds", name="병원정보서비스(진료과목 소아청소년과)", org="건강보험심사평가원 · 공공데이터포털",
                        vintage="2026.12", url="https://www.data.go.kr/data/15001698/openapi.do",
                        used_for=f"소아과 거리: 상급종합·종합병원과 이름에 소아·어린이·아동·아이가 들어간 병·의원 {len(pts)}곳(소아청소년과를 진료과목으로 둔 곳 가운데). 응급실 거리와 같은 방식"))


# ---------------------------------------------------------------- lens catalog entries
CATALOG = [
    dict(key="fiscal_independence", name="재정자립도", group="산출", unit="%", kind="share", scale="linear", higher_is="good",
         note="지방세와 세외수입으로 살림의 몇 %를 스스로 버는지(재정자립도, 세입과목 개편 후). 나머지는 국가·도에서 받는 돈이다. 행정안전부 {v}.",
         source_id="fiscal"),
    dict(key="renter_share", name="전월세", group="주택", unit="%", kind="share", scale="linear", higher_is="neutral",
         note="일반가구 가운데 전세·월세·사글세로 사는 가구의 비율. 통계청 인구주택총조사 {v}.", source_id="renters"),
    dict(key="er_km", name="응급실 거리", group="사람", unit="km", kind="distance", scale="log", higher_is="bad",
         note="사는 곳에서 가장 가까운 응급실(응급의료기관·응급실운영신고기관)까지 직선거리를 주민 수로 평균했다. 길로 가면 더 멀다. 국립중앙의료원 {v}.",
         source_id="er"),
    dict(key="peds_km", name="소아과 거리", group="사람", unit="km", kind="distance", scale="log", higher_is="bad",
         note="사는 곳에서 가장 가까운 소아과(이름에 소아·어린이가 들어간 병·의원, 또는 종합병원)까지 직선거리를 주민 수로 평균했다. 건강보험심사평가원 {v}.", source_id="peds"),
    dict(key="elem_change_10y", name="초등학생 증감", group="사람", unit="%", kind="change", scale="linear", higher_is="good", center=0,
         note="초등학생 수가 10년 사이 몇 % 늘거나 줄었는지({v}). 많이 줄어든 곳일수록 학교가 문을 닫을 걱정이 크다. 교육부 교육기본통계.",
         source_id="students"),
    dict(key="pm25", name="초미세먼지", group="땅", unit="㎍/㎥", kind="level", scale="linear", higher_is="bad",
         note="초미세먼지(PM2.5) 농도의 12개월 평균({v}). 특별시·광역시는 시 전체 값, 측정소가 없는 군은 도 평균. 환경부 에어코리아.",
         source_id="pm25"),
]


def catalog():
    return [{**e, "note": e["note"].format(v=INFO[e["key"]])} for e in CATALOG if e["key"] in INFO]


# ---------------------------------------------------------------- --apply: patch the published data in place
def apply_web(city, sources, cat, vintages):
    """Same merge build.py does, for a checkout without raw/: city fields, 시도·전국 values (population-weighted
    means, as build.py does for rates), catalog, sources, vintages."""
    def rw(name, fn):
        f = WEB / name
        data = json.loads(f.read_text())
        data = fn(data)
        # each file keeps the layout build.py gives it
        if name in ("cities.json", "provinces.json"):
            f.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
        elif name == "lens_catalog.json":
            f.write_text(json.dumps(data, ensure_ascii=False, indent=1))
        else:
            f.write_text(json.dumps(data, ensure_ascii=False))
        return data

    keys = sorted({k for v in city.values() for k in v})

    def cities_fn(cs):
        for c in cs:
            for k in keys:
                c.pop(k, None)
            c.update(city.get(c["id"], {}))
        return cs
    cs = rw("cities.json", cities_fn)

    def wmean(group, k):
        vals = [(c[k], c["population"]) for c in group if c.get(k) is not None]
        w = sum(p for _, p in vals)
        return round(sum(v * p for v, p in vals) / w, 4) if w else None

    def prov_fn(ps):
        for p in ps:
            group = [c for c in cs if c["province"] == p["id"]]
            for k in keys:
                v = wmean(group, k)
                if v is None:
                    p["agg"].pop(k, None)
                else:
                    p["agg"][k] = v
        return ps
    rw("provinces.json", prov_fn)

    def nation_fn(n):
        for k in keys:
            n.setdefault("agg", {})[k] = wmean(cs, k)
        return n
    rw("nation.json", nation_fn)
    rw("agg_methods.json", lambda a: {**a, **{k: "mean weighted by population" for k in keys}})
    rw("lens_catalog.json", lambda old: [e for e in old if e["key"] not in {x["key"] for x in cat}] + cat)
    rw("sources.json", lambda old: [s for s in old if s["id"] not in {x["id"] for x in sources}] + sources)
    rw("vintages.json", lambda v: {**v, **vintages})


def summary():
    for e in CATALOG:
        m = e["key"]
        if m not in INFO:
            print(f"{m}: 없음")
            continue
        have = sorted(((CITY[c][m], NAME[c]) for c in IDS if m in CITY[c]))
        miss = [NAME[c] for c in IDS if m not in CITY[c]]
        print(f"{m}: {len(have)}/{len(IDS)} · {INFO[m]}")
        print("   top   ", ", ".join(f"{n} {v}" for v, n in have[::-1][:3]))
        print("   bottom", ", ".join(f"{n} {v}" for v, n in have[:3]))
        if miss:
            print("   missing", miss[:15])


def main():
    if "--apply-only" in sys.argv:  # re-patch web/data from the last run's build/extra3_*.json, no fetching
        rd = lambda n: json.loads((BUILD / f"extra3_{n}.json").read_text())  # noqa: E731
        cat = rd("catalog")
        apply_web(rd("city"), rd("sources"), cat, json.loads((BUILD / "extra3_vintages.json").read_text()))
        print("web/data patched")
        return
    steps = [("fiscal", fiscal), ("renters", renters), ("students", students), ("pm25", pm25)]
    if os.environ.get("PUBLIC_DATA_API_KEY"):
        steps += [("emergency", emergency), ("pediatrics", pediatrics)]
    else:
        REPORT.append("!! PUBLIC_DATA_API_KEY 없음: 응급실·소아과 거리 건너뜀")
    for name, fn in steps:
        try:
            fn()
        except Exception as e:  # keep the other sources going
            REPORT.append(f"!! {name} failed: {type(e).__name__}: {e}")
    BUILD.mkdir(exist_ok=True)
    city = {c: CITY[c] for c in IDS if CITY[c]}
    cat = catalog()
    (BUILD / "extra3_city.json").write_text(json.dumps(city, ensure_ascii=False, indent=1))
    (BUILD / "extra3_sources.json").write_text(json.dumps(SOURCES, ensure_ascii=False, indent=1))
    (BUILD / "extra3_catalog.json").write_text(json.dumps(cat, ensure_ascii=False, indent=1))
    (BUILD / "extra3_vintages.json").write_text(json.dumps({e["key"]: INFO[e["key"]] for e in cat}, ensure_ascii=False))
    summary()
    print("\n".join(REPORT))
    if "--apply" in sys.argv:
        apply_web(city, SOURCES, cat, {e["key"]: INFO[e["key"]] for e in cat})
        print("web/data patched")


if __name__ == "__main__":
    main()
