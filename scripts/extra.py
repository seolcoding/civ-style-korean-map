"""Extra per-city metrics beyond build.py: wages, land use, education, disaster damage, apartment prices,
station climate, national park visitors.

Outputs (build/):
  extra_city.json       {city_id: {metric: value}}
  extra_sources.json    [{id, name, org, vintage, url, used_for}]
  climate_stations.json [{id, name, lon, lat, temp_c, precip_mm, years}]
  park_visitors.json    {park: visitors}

Keys come from env (KOSIS_API_KEY, PUBLIC_DATA_API_KEY) and are never written or printed.
Every remote response is cached under raw/, so re-runs are free. Run: uv run python scripts/extra.py
"""
import datetime
import json
import os
import pathlib
import re
import statistics
import sys
import xml.etree.ElementTree as ET

import requests

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import kosis  # noqa: E402
from resolve import PROV_ALIAS, Resolver  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
ADM = json.loads((BUILD / "admin.json").read_text())
CITIES = ADM["cities"]
IDS = [c["id"] for c in CITIES]

# KOSIS short 시도 names (국세청·국토부 tables) → full names Resolver knows
SHORT = {"서울": "서울특별시", "부산": "부산광역시", "대구": "대구광역시", "인천": "인천광역시", "광주": "광주광역시",
         "대전": "대전광역시", "울산": "울산광역시", "세종": "세종특별자치시", "경기": "경기도", "강원": "강원특별자치도",
         "충북": "충청북도", "충남": "충청남도", "전북": "전북특별자치도", "전남": "전라남도", "경북": "경상북도",
         "경남": "경상남도", "제주": "제주특별자치도"}
DROP = {"동부", "읍부", "면부", "기타", "합계", "총계"}
RENAME = {"진해시": "창원시진해구"}  # 2010 통합 전 이름이 남은 표

CITY = {cid: {} for cid in IDS}
SOURCES = []
REPORT = []


def kurl(org, tbl):
    return f"https://kosis.kr/statHtml/statHtml.do?orgId={org}&tblId={tbl}"


def norm(rows, code_key="C1", name_key="C1_NM"):
    """Copy rows into {code, name, DT}; 시도 rows get a 1-char code and the full 시도 name."""
    out = []
    for r in rows:
        nm = re.sub(r"\s+|\(계\)$", "", r[name_key] or "")
        nm = RENAME.get(nm, nm)
        if nm in DROP:
            continue
        code = r[code_key]
        if nm in SHORT:
            nm, code = SHORT[nm], "P"
        elif nm in PROV_ALIAS:
            code = "P"
        out.append({"code": code, "name": nm, "DT": r.get("DT")})
    return out


def resolve(rows, label, code_key="C1", name_key="C1_NM"):
    res = Resolver(CITIES)
    out = res.resolve(norm(rows, code_key, name_key), code_key="code", name_key="name")
    if res.unmatched:
        REPORT.append(f"  {label}: unmatched {sorted(set(res.unmatched))[:12]}")
    return out


def put(metric, vals, nd=3):
    for cid, v in vals.items():
        if cid in CITY and v is not None:
            CITY[cid][metric] = round(v, nd)
    REPORT.append(f"{metric}: {sum(1 for c in IDS if metric in CITY[c])}/{len(IDS)} cities")


def latest(rows):
    p = max(r["PRD_DE"] for r in rows)
    return p, [r for r in rows if r["PRD_DE"] == p]


# ---------------------------------------------------------------- 1. wages (국세청)
def wages():
    rows = kosis.get("133", "DT_133001N_4215", objL1="ALL", objL2="B02")
    prd, rows = latest(rows)
    # 2023 KOSIS 표는 제주시·서귀포시 값이 뒤바뀌어 있다 (2016–2022 와 비교하면 인원·금액 모두 정확히 교차).
    # 제주시 인원이 서귀포시보다 적으면 두 행의 값을 맞바꾼다.
    jj = {(r["C1_NM"], r["ITM_ID"]): r for r in rows if r["C1_NM"] in ("제주시", "서귀포시")}
    if len(jj) == 4 and float(jj[("제주시", "T001")]["DT"]) < float(jj[("서귀포시", "T001")]["DT"]):
        rows = [dict(r) for r in rows]
        jj = {(r["C1_NM"], r["ITM_ID"]): r for r in rows if r["C1_NM"] in ("제주시", "서귀포시")}
        for it in ("T001", "T002"):
            a, b = jj[("제주시", it)], jj[("서귀포시", it)]
            a["DT"], b["DT"] = b["DT"], a["DT"]
        REPORT.append("  wage: swapped 제주시/서귀포시 (KOSIS label error)")
    n = resolve([r for r in rows if r["ITM_ID"] == "T001"], "wage persons")
    amt = resolve([r for r in rows if r["ITM_ID"] == "T002"], "wage amount")
    put("wage_avg_manwon", {c: amt[c] * 100 / n[c] for c in n if n[c] and c in amt}, 0)  # 백만원 → 만원
    put("wage_workers", n, 0)
    SOURCES.append(dict(id="wage", name="시·군·구별 근로소득 연말정산 신고현황(주소지)", org="국세청", vintage=f"{prd}년 귀속",
                        url=kurl(133, "DT_133001N_4215"),
                        used_for="1인당 평균 총급여(만원) = 과세대상근로소득 총급여 금액 ÷ 인원, 주소지 기준"))


def regroup(rows, prov="C1_NM", name="C2_NM"):
    """Tables with an explicit 시도 column sometimes list a 시군 before its 시도 row (경남 고성군): put each 시도 row first."""
    groups = {}
    for r in rows:
        groups.setdefault(r[prov], []).append(r)
    return [r for g in groups.values() for r in sorted(g, key=lambda r: r[name] != r[prov])]


# ---------------------------------------------------------------- 2. land use (국토부 지적통계)
LAND = {"total": ["계"], "forest": ["임야"], "farm": ["전", "답", "과수원"],
        "urban": ["대", "공장용지", "학교용지", "주차장", "주유소용지", "창고용지", "도로", "철도용지"]}


def land():
    meta = {"계": "0001", "전": "0002", "답": "0003", "과수원": "0004", "임야": "0006", "대": "0009", "공장용지": "0010",
            "학교용지": "0011", "주차장": "0012", "주유소용지": "0013", "창고용지": "0014", "도로": "0015", "철도용지": "0016"}
    area, prd = {}, None
    for cat, num in meta.items():
        rows = kosis.get("116", "DT_MLTM_2300", objL1="ALL", objL2="ALL", objL3=f"13102874596C.{num}",
                         itmId="13103874596T1")
        prd, rows = latest(rows)
        area[cat] = resolve(regroup(rows), f"land {cat}", code_key="C2", name_key="C2_NM")
    tot = area["계"]
    for key in ("forest", "farm", "urban"):
        put(f"land_{key}", {c: sum(area[k].get(c, 0) for k in LAND[key]) / tot[c] for c in tot if tot[c]}, 4)
    put("land_area_km2", {c: v / 1e6 for c, v in tot.items()}, 1)
    SOURCES.append(dict(id="landuse", name="행정구역별·지목별 국토이용현황(시군구)", org="국토교통부 지적통계", vintage=f"{prd}년",
                        url=kurl(116, "DT_MLTM_2300"),
                        used_for="지목 면적 비율: 임야=산림, 전+답+과수원=농지, 대+공장·학교·주차장·주유소·창고용지+도로+철도용지=시가지"))


# ---------------------------------------------------------------- 3. education (2025 인구주택총조사)
def education():
    items = ["T10", "T61", "T70", "T80"]  # 6세+ 계, 4년제 졸업, 석사과정 계, 박사과정 계
    ages = ["000", "010", "015", "020", "025"]  # 계, 6-9, 10-14, 15-19, 20-24
    rows = kosis.get("101", "DT_1PM2501", prdSe="F", objL1="ALL", objL2="0", objL3="+".join(ages), itmId="+".join(items))
    prd, rows = latest(rows)
    v = {(i, a): resolve([r for r in rows if r["ITM_ID"] == i and r["C3"] == a], f"edu {i}/{a}") for i in items for a in ages}

    def over25(i, c):
        return v[(i, "000")].get(c, 0) - sum(v[(i, a)].get(c, 0) for a in ages[1:])

    out = {}
    for c in IDS:
        den = over25("T10", c)
        if den > 0 and c in v[("T10", "000")]:
            out[c] = sum(over25(i, c) for i in items[1:]) / den
    put("degree_share", out, 4)
    SOURCES.append(dict(id="edu", name="성, 연령 및 교육정도별 인구(6세 이상, 내국인) — 시군구", org="통계청 인구주택총조사",
                        vintage=f"{prd}년", url=kurl(101, "DT_1PM2501"),
                        used_for="대졸 이상 비율 = (4년제 대학 졸업 + 대학원 석사·박사과정 전체) ÷ 25세 이상 내국인"))


# ---------------------------------------------------------------- 4. disasters (행안부 재난연감, 우심피해)
def disasters():
    rows = kosis.get("110", "DT_156003_001", newEstPrdCnt=10, objL1="ALL", itmId="T001+T002")
    years = sorted({r["PRD_DE"] for r in rows})
    dmg, cnt = {c: 0.0 for c in IDS}, {c: 0.0 for c in IDS}
    for y in years:
        for item, acc in (("T002", dmg), ("T001", cnt)):
            for c, val in resolve([r for r in rows if r["PRD_DE"] == y and r["ITM_ID"] == item], f"disaster {y}").items():
                if c in acc:
                    acc[c] += val
    put("disaster_damage_eokwon", {c: x / 1e5 for c, x in dmg.items()}, 1)  # 천원 → 억원
    put("disaster_events", cnt, 0)
    SOURCES.append(dict(id="disaster", name="시군구별 우심피해 발생현황", org="행정안전부 재난연감",
                        vintage=f"{years[0]}–{years[-1]}년 합계", url=kurl(110, "DT_156003_001"),
                        used_for=f"자연재난 우심피해 피해액 합계(억원)와 발생 횟수, {years[0]}–{years[-1]}년. 표에 없는 시군은 0"))
    REPORT.append(f"  disaster years {years}")


# ---------------------------------------------------------------- 5. apartment prices (국토부 실거래가, data.go.kr)
RTMS = ROOT / "raw" / "rtms"
RTMS_URL = "https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade"
MAX_CALLS = int(os.environ.get("RTMS_MAX_CALLS", "900"))
CALLS = {"n": 0}


class Quota(Exception):
    pass


def rtms_page(lawd, ym, page):
    cf = RTMS / f"{lawd}_{ym}_p{page}.xml"
    if cf.exists():
        return cf.read_text()
    if CALLS["n"] >= MAX_CALLS:
        raise Quota("local call cap")
    key = os.environ["PUBLIC_DATA_API_KEY"]
    # the key is URL-encoded already; requests would encode it twice, so build the query by hand
    url = f"{RTMS_URL}?serviceKey={key}&LAWD_CD={lawd}&DEAL_YMD={ym}&numOfRows=1000&pageNo={page}"
    CALLS["n"] += 1
    r = requests.get(url, timeout=60)
    text = r.text.replace(key, "***")
    code = re.findall(r"<resultCode>(.*?)</resultCode>", text) or re.findall(r"<returnReasonCode>(.*?)</returnReasonCode>", text)
    if not code or code[0] not in ("000", "00"):
        msg = re.findall(r"<(?:resultMsg|errMsg)>(.*?)</", text)
        if code and code[0] in ("22", "30", "31", "32", "33"):
            raise Quota(f"RTMS {code} {msg}")
        raise RuntimeError(f"RTMS {lawd} {ym} p{page}: HTTP {r.status_code} {code} {msg}")
    cf.write_text(text)
    return text


def rtms_month(lawd, ym):
    items, page = [], 1
    while True:
        root = ET.fromstring(rtms_page(lawd, ym, page))
        items += root.findall(".//item")
        total = int(root.findtext(".//totalCount") or 0)
        if page * 1000 >= total:
            return items
        page += 1


def housing():
    RTMS.mkdir(parents=True, exist_ok=True)
    today = datetime.date.today()
    # last 3 months whose 30-day reporting window has closed: today 2026-11-26 → 2026-07..09
    m0 = datetime.date(today.year, today.month, 1)
    months = []
    for k in (4, 3, 2):
        y, m = m0.year, m0.month - k
        while m <= 0:
            y, m = y - 1, m + 12
        months.append(f"{y}{m:02d}")
    price, trades, stopped = {}, {}, None
    for c in CITIES:
        try:
            vals = []
            for lawd in c["sgg"]:
                for ym in months:
                    for it in rtms_month(lawd, ym):
                        if (it.findtext("cdealType") or "").strip():  # 해제된 거래 제외
                            continue
                        amt = float((it.findtext("dealAmount") or "0").replace(",", ""))
                        ar = float(it.findtext("excluUseAr") or 0)
                        if amt > 0 and ar > 0:
                            vals.append(amt / ar)
        except Quota as e:
            stopped = f"{c['name']}: {e}"
            break
        trades[c["id"]] = len(vals)
        if vals:
            price[c["id"]] = statistics.median(vals)
    put("apt_price_per_m2_manwon", price, 1)
    put("apt_trades", trades, 0)
    REPORT.append(f"  RTMS months {months}, data.go.kr calls this run: {CALLS['n']}" + (f", STOPPED at {stopped}" if stopped else ""))
    SOURCES.append(dict(id="rtms", name="아파트 매매 실거래가 자료", org="국토교통부 (공공데이터포털 OpenAPI)",
                        vintage=f"{months[0][:4]}.{months[0][4:]}–{months[-1][:4]}.{months[-1][4:]} 계약",
                        url="https://www.data.go.kr/data/15126469/openapi.do",
                        used_for="전용면적 ㎡당 거래금액(만원)의 중앙값과 거래 건수, 해제 거래 제외, 최근 신고기한 지난 3개월"))


# ---------------------------------------------------------------- 6. climate (기상청 종관기상관측 ASOS)
# stations whose name is not a 시군 (or would match the wrong one): approximate KMA station coordinates
STATION_LL = {"93": (127.754, 37.947), "100": (128.718, 37.677), "102": (124.712, 37.974), "104": (128.855, 37.804),
              "115": (130.899, 37.481), "135": (127.995, 36.220), "156": (126.892, 35.173), "169": (125.451, 34.687),
              "175": (126.324, 34.473), "181": (127.441, 36.640), "184": (126.530, 33.514), "185": (126.163, 33.294),
              "188": (126.880, 33.387), "189": (126.565, 33.246), "255": (128.673, 35.226), "296": (129.015, 35.229),
              "201": (126.446, 37.707), "239": (127.240, 36.487), "108": (126.966, 37.571), "112": (126.625, 37.478),
              "133": (127.372, 36.372), "143": (128.653, 35.885), "152": (129.320, 35.582), "159": (129.032, 35.105)}


def climate():
    grid = json.loads((BUILD / "grid.json").read_text())

    def base(n):
        return re.sub(r"(특별자치시|특별자치도|특별시|광역시|시|군)$", "", n)

    by = {}
    for c in CITIES:
        by.setdefault(base(c["name"]), []).append(c)
    rows = kosis.get("141", "DT_14102_B001", newEstPrdCnt=10, objL1="ALL", itmId="200.0+250.0")
    years = sorted({r["PRD_DE"] for r in rows})
    acc = {}
    for r in rows:
        try:
            v = float(r["DT"])
        except (TypeError, ValueError):
            continue
        acc.setdefault((r["C1"], r["C1_NM"]), {}).setdefault(r["ITM_ID"], []).append(v)
    out, seen, skipped = [], set(), []
    for (sid, nm), d in sorted(acc.items(), key=lambda x: int(x[0][0])):
        if sid in STATION_LL:
            lon, lat = STATION_LL[sid]
        else:
            cand = by.get(base(nm), [])
            if len(cand) != 1 or cand[0]["id"] in seen:
                skipped.append(nm)
                continue
            seen.add(cand[0]["id"])
            cell = cand[0]["centre"]
            lon, lat = grid["lon"][cell], grid["lat"][cell]
        t, p = d.get("200.0", []), d.get("250.0", [])
        if len(t) < 3:
            skipped.append(nm)
            continue
        out.append(dict(id=sid, name=nm, lon=round(lon, 4), lat=round(lat, 4), temp_c=round(sum(t) / len(t), 2),
                        precip_mm=round(sum(p) / len(p), 0) if len(p) >= 3 else None, years=len(t)))
    (BUILD / "climate_stations.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
    REPORT.append(f"climate_stations: {len(out)} stations ({years[0]}–{years[-1]} mean), skipped {skipped}")
    SOURCES.append(dict(id="climate", name="[종관기상] 지점별 연·월 통계", org="기상청 (KOSIS)", vintage=f"{years[0]}–{years[-1]}년 평균",
                        url=kurl(141, "DT_14102_B001"),
                        used_for="ASOS 지점별 연평균기온(℃)·연강수량(mm)의 10년 평균. 좌표는 지점이 있는 시군의 중심 셀(근사), 일부 지점은 기상청 지점 좌표(근사)"))


# ---------------------------------------------------------------- 7. national park visitors
def parks():
    rows = kosis.get("355", "TX_35501_A042", newEstPrdCnt=1, objL1="ALL")
    prd, rows = latest(rows)
    out = {r["C1_NM"]: int(float(r["DT"])) for r in rows if r["C1_NM"] != "총계" and r.get("DT") not in (None, "-", "")}
    (BUILD / "park_visitors.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
    REPORT.append(f"park_visitors: {len(out)} parks, {prd}")
    SOURCES.append(dict(id="parks", name="연간 탐방객 수(국립공원별)", org="국립공원공단", vintage=f"{prd}년",
                        url=kurl(355, "TX_35501_A042"), used_for="국립공원별 연간 탐방객 수(명)"))


SKIPPED = [
    ("wildfire", "산불 발생 시군구별 통계가 KOSIS에 없음(산림청 표는 시도별만); data.go.kr 산림청 서비스는 이 키로 미등록"),
]


def main():
    for name, fn in [("wages", wages), ("land", land), ("education", education), ("disasters", disasters),
                     ("housing", housing), ("climate", climate), ("parks", parks)]:
        try:
            fn()
        except Exception as e:  # keep the other sources going
            REPORT.append(f"!! {name} failed: {type(e).__name__}: {e}")
    (BUILD / "extra_city.json").write_text(json.dumps({c: CITY[c] for c in IDS if CITY[c]}, ensure_ascii=False, indent=1))
    (BUILD / "extra_sources.json").write_text(json.dumps(SOURCES, ensure_ascii=False, indent=1))
    print("\n".join(REPORT))
    for k, why in SKIPPED:
        print(f"skipped {k}: {why}")


if __name__ == "__main__":
    main()
