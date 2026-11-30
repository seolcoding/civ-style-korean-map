"""Second batch of per-city metrics (demography, housing stress, health, jobs), all from KOSIS.

Outputs (build/):
  extra2_city.json     {city_id: {metric: value}}
  extra2_sources.json  [{id, name, org, vintage, url, used_for}]

Metrics
  tfr                      합계출산율 (가임여자 1명당 명)
  births                   출생아 수 (명)
  vacant_share             빈집(미거주주택) ÷ 전체 주택 (0–1)
  single_hh_share          1인가구 ÷ 일반가구 (0–1)
  elderly_alone_share      65세 이상 1인가구 ÷ 일반가구 (0–1)
  foreign_share            외국인주민 ÷ 총인구 (0–1)
  doctors_per_1000         의사 수 ÷ 주민등록인구 × 1000 (명)
  youth_net_migration_rate 20~34세 순이동 ÷ 20~34세 주민등록인구 × 1000 (‰)
  employment_rate          15세 이상 고용률 (%)
  pir_years                전용 84㎡ 아파트 중위가격 ÷ 1인당 평균 총급여 (년)

Counts go through resolve.Resolver (additive: 일반구 are summed into their 시, old 인천 구 are split). Tables that
publish only a rate (tfr, employment_rate) go through rate_map() below, which takes the 시 row itself, ignores its
일반구 rows, and gives a new 인천 구 the size-weighted mean of the old 구 it was carved from.

The key comes from env KOSIS_API_KEY and is never written or printed. kosis.get caches every response under raw/.
Run: uv run python scripts/extra2.py
"""
import json
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import kosis  # noqa: E402
from resolve import FORMER_GU, PROV_ALIAS, Resolver, clean  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
ADM = json.loads((BUILD / "admin.json").read_text())
CITIES = ADM["cities"]
IDS = [c["id"] for c in CITIES]
_PROV = {k: p.get("short", k) for k, p in ADM.get("provinces", {}).items()}
_DUP = {n for n in [c["name"] for c in CITIES] if [c["name"] for c in CITIES].count(n) > 1}
NAME = {c["id"]: (f"{c['metro']} " if c.get("metro") else f"{_PROV.get(c['province'], c['province'])} " if c["name"] in _DUP else "")
        + c["name"] for c in CITIES}
POP = {c["id"]: c["population"] for c in CITIES}

SHORT = {"서울": "서울특별시", "부산": "부산광역시", "대구": "대구광역시", "인천": "인천광역시", "광주": "광주광역시",
         "대전": "대전광역시", "울산": "울산광역시", "세종": "세종특별자치시", "경기": "경기도", "강원": "강원특별자치도",
         "충북": "충청북도", "충남": "충청남도", "전북": "전북특별자치도", "전남": "전라남도", "경북": "경상북도",
         "경남": "경상남도", "제주": "제주특별자치도"}
# 통계청 시도 코드 앞 두 자리 (시도 행이 없는 표에서 도 지역 시군의 시도를 알아내는 데 쓴다)
STAT_PREFIX = {"11": "서울", "21": "부산", "22": "대구", "23": "인천", "24": "광주", "25": "대전", "26": "울산", "29": "세종",
               "31": "경기", "32": "강원", "33": "충북", "34": "충남", "35": "전북", "36": "전남", "37": "경북", "38": "경남",
               "39": "제주"}
DROP = {"전국", "전체", "합계", "총계", "계", "소계", "동부", "읍부", "면부", "기타", "국외및기타"}
RENAME = {("부산광역시", "진구"): "부산진구"}  # 심평원 표의 줄임 이름

CITY = {cid: {} for cid in IDS}
SOURCES = []
REPORT = []
INFO = {}  # metric → (unit, vintage)


def kurl(org, tbl):
    return f"https://kosis.kr/statHtml/statHtml.do?orgId={org}&tblId={tbl}"


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def latest(rows):
    p = max(r["PRD_DE"] for r in rows)
    return p, [r for r in rows if r["PRD_DE"] == p]


def period(p):
    if len(p) == 6:  # 분기 표 (YYYYQQ)
        return f"{p[:4]}년 {int(p[4:])}분기"
    return f"{p}년"


# ---------------------------------------------------------------- additive values → Resolver
def norm(rows, code_key="C1", name_key="C1_NM"):
    """Copy rows into {code, name, DT} in table order. 시도 rows get code "P" and the full 시도 name; a 시군 listed
    after the 세종 block (where Resolver drops every row) is moved under its own 시도."""
    out, cur = [], None
    for r in rows:
        nm = re.sub(r"\s+|\(계\)$", "", r[name_key] or "")
        if nm in DROP:
            continue
        code = r[code_key]
        if nm == "세종시":
            nm = "세종특별자치시"
        if nm in SHORT:
            nm = SHORT[nm]
        if nm in PROV_ALIAS:
            code, cur = "P", nm
        else:
            nm = RENAME.get((cur, nm), nm)
        out.append({"code": code, "name": nm, "DT": r.get("DT"), "prov": cur})
    res = Resolver(CITIES)
    prov_of = {c["id"]: c["province"] for c in CITIES}
    stray = [x for x in out if x["code"] != "P" and x["prov"] == "세종특별자치시" and x["name"] in res.unique]
    for x in stray:
        out.remove(x)
        home = prov_of[res.unique[x["name"]]]
        at = next((k for k, y in enumerate(out) if y["code"] == "P" and PROV_ALIAS[y["name"]] == home), None)
        out.insert(at + 1 if at is not None else 0, x)
    return out


def resolve(rows, label, code_key="C1", name_key="C1_NM"):
    res = Resolver(CITIES)
    out = res.resolve(norm(rows, code_key, name_key), code_key="code", name_key="name")
    if res.unmatched:
        REPORT.append(f"  {label}: unmatched {sorted(set(res.unmatched))[:12]}")
    return out


# ---------------------------------------------------------------- rates → own mapping
def rate_map(rows, label, weights=None, code_key="C1", name_key="C1_NM"):
    """rows: one item/period of a table that publishes a rate. Returns {city_id: rate}.

    Province comes from a "서울 종로구" style prefix, else the last 시도 row, else the 통계청 code prefix. A 시 keeps
    its own row; 일반구 rows are ignored. An old 자치구 that no longer exists (인천 2026) is spread over its successors
    with the legacy area weights × weights[code] (a size such as births or 15세 이상 인구), averaged per successor."""
    res = Resolver(CITIES)
    weights = weights or {}
    direct, parts, unmatched, prov = {}, {}, [], None
    for r in rows:
        raw, code = (r[name_key] or "").strip(), r[code_key]
        row_prov = None
        head = raw.split(" ", 1)
        if len(head) == 2 and head[0] in SHORT:
            row_prov, raw = PROV_ALIAS[SHORT[head[0]]], head[1]
        nm = clean(raw)
        nm = SHORT.get(nm, nm)
        v = num(r.get("DT"))
        if row_prov is None and nm in PROV_ALIAS:
            prov = PROV_ALIAS[nm]
            if prov == "36" and v is not None:
                direct["36110"] = v
            continue
        if nm in DROP or v is None:
            continue
        p = row_prov or prov or PROV_ALIAS.get(SHORT.get(STAT_PREFIX.get(code[:2], ""), ""))
        if p is None:
            unmatched.append(nm)
            continue
        if p == "36":
            direct["36110"] = v
            continue
        nm = FORMER_GU.get((p, nm), nm)
        split = res.legacy.get(f"{p}|{nm}")
        if split and (p, nm) not in res.by_name:
            size = weights.get(code) or 1.0
            for cid, w in split.items():
                a = parts.setdefault(cid, [0.0, 0.0])
                a[0] += v * w * size
                a[1] += w * size
            continue
        if re.match(r"^.+?시.+구$", nm):  # "수원시장안구"
            continue
        cid = res.by_name.get((p, nm)) or res.unique.get(nm)
        if cid:
            direct.setdefault(cid, v)
        elif not nm.endswith("구"):  # a bare 구 outside the 특별시·광역시 is an 일반구
            unmatched.append(nm)
    out = dict(direct)
    for cid, (s, w) in parts.items():
        if cid not in out and w > 0:
            out[cid] = s / w
    if unmatched:
        REPORT.append(f"  {label}: unmatched {sorted(set(unmatched))[:12]}")
    return out


def put(metric, vals, nd, unit, vintage):
    for cid, v in vals.items():
        if cid in CITY and v is not None:
            CITY[cid][metric] = round(v, nd)
    INFO[metric] = (unit, vintage)


def ratio(a, b, k=1.0):
    return {c: a[c] / b[c] * k for c in a if b.get(c)}


# ---------------------------------------------------------------- 1. fertility
def fertility():
    prd_b, rows_b = latest(kosis.get("101", "DT_1B81A23", itmId="T1"))
    births = resolve(rows_b, "births")
    put("births", births, 0, "명", period(prd_b))
    prd, rows = latest(kosis.get("101", "DT_1B81A17", itmId="T1"))
    w = {r["C1"]: num(r["DT"]) for r in rows_b}
    put("tfr", rate_map(rows, "tfr", weights=w), 3, "가임여자 1명당 명", period(prd))
    SOURCES.append(dict(id="tfr", name="시군구/합계출산율, 모의 연령별 출산율", org="통계청 인구동향조사", vintage=period(prd),
                        url=kurl(101, "DT_1B81A17"),
                        used_for="합계출산율. 시 행의 값을 그대로 쓰고 일반구 행은 쓰지 않음. 2026년에 나뉜 인천 자치구는 옛 구의 값을 출생아 수로 가중평균"))
    SOURCES.append(dict(id="births", name="시군구/출생아수, 합계출산율", org="통계청 인구동향조사", vintage=period(prd_b),
                        url=kurl(101, "DT_1B81A23"), used_for="출생아 수(명)"))


# ---------------------------------------------------------------- 2. vacant homes
def vacant():
    prd, rows = latest(kosis.get("101", "DT_1YL202005", itmId="T20+T30"))
    a = resolve([r for r in rows if r["ITM_ID"] == "T20"], "vacant homes")
    b = resolve([r for r in rows if r["ITM_ID"] == "T30"], "all homes")
    put("vacant_share", ratio(a, b), 4, "비율(0–1)", period(prd))
    SOURCES.append(dict(id="vacant", name="미거주주택(빈집) 비율(시도/시/군/구)", org="통계청 인구주택총조사 (e-지방지표)", vintage=period(prd),
                        url=kurl(101, "DT_1YL202005"),
                        used_for="빈집 비율 = 미거주주택(빈집) 수 ÷ 전체 주택 수. 11월 1일 기준 사람이 살지 않는 주택으로 미분양·일시적 빈집 포함"))


# ---------------------------------------------------------------- 3. households
def households():
    prd, rows = latest(kosis.get("101", "DT_1YL12701", itmId="T001+T002"))
    old1 = resolve([r for r in rows if r["ITM_ID"] == "T001"], "65+ alone")
    hh = resolve([r for r in rows if r["ITM_ID"] == "T002"], "households")
    put("elderly_alone_share", ratio(old1, hh), 4, "비율(0–1)", period(prd))
    SOURCES.append(dict(id="elderly_alone", name="독거노인가구 비율(시도/시/군/구)", org="통계청 인구주택총조사 (e-지방지표)", vintage=period(prd),
                        url=kurl(101, "DT_1YL12701"),
                        used_for="독거노인 비율 = 65세 이상 1인가구 ÷ 전체 일반가구. 1인가구 비율의 분모(일반가구)도 이 표"))
    prd1, rows1 = latest(kosis.get("101", "DT_1PL1502", itmId="T00", objL2="000"))
    one = resolve(rows1, "1-person hh")
    if prd1 != prd:
        REPORT.append(f"  single_hh_share: 1인가구 {prd1}년 ÷ 일반가구 {prd}년 (연도 다름)")
    put("single_hh_share", ratio(one, hh), 4, "비율(0–1)", period(prd1))
    SOURCES.append(dict(id="single_hh", name="성 및 연령별 1인가구 — 시군구", org="통계청 인구주택총조사", vintage=period(prd1),
                        url=kurl(101, "DT_1PL1502"), used_for="1인가구 비율 = 1인가구 ÷ 전체 일반가구"))


# ---------------------------------------------------------------- 4. foreign residents
def foreign():
    rows = kosis.get("110", "TX_11025_A001_A", objL2="15110AA0AA+15110AA000", objL3="C001")
    prd, rows = latest(rows)
    f = resolve([r for r in rows if r["C2"] == "15110AA000"], "foreign residents")
    tot = resolve([r for r in rows if r["C2"] == "15110AA0AA"], "foreign: total pop")
    put("foreign_share", ratio(f, tot), 4, "비율(0–1)", period(prd))
    SOURCES.append(dict(id="foreign", name="지방자치단체 외국인주민 현황(시군구별)", org="행정안전부", vintage=period(prd),
                        url=kurl(110, "TX_11025_A001_A"),
                        used_for="외국인주민 비율 = 외국인주민 합계(한국국적 미취득자 + 국적취득자 + 외국인주민 자녀) ÷ 같은 표의 총인구"))


# ---------------------------------------------------------------- 5. doctors
def doctors():
    rows = kosis.get("354", "DT_HIRA4T", prdSe="Q", objL2="1535413102140072B02.1")
    prd, rows = latest(rows)
    n = resolve(rows, "doctors")
    put("doctors_per_1000", ratio(n, POP, 1000), 2, "인구 천 명당 명", period(prd))
    SOURCES.append(dict(id="doctors", name="시군구별 의료인력현황(의사, 약사 등)", org="건강보험심사평가원 건강보험통계", vintage=period(prd),
                        url=kurl(354, "DT_HIRA4T"),
                        used_for="인구 천 명당 의사 수 = 요양기관 소재지 기준 의사(일반의·인턴·레지던트·전문의, 치과의사·한의사 제외) ÷ 주민등록인구 × 1000"))


# ---------------------------------------------------------------- 6. youth migration
def youth():
    web = ROOT / "web" / "data" / "cities.json"
    if not web.exists():
        REPORT.append("!! youth_net_migration_rate skipped: web/data/cities.json 없음 (20~34세 인구 분모)")
        return
    pop2034 = {c["id"]: sum(c["age_hist"][4:7]) for c in json.loads(web.read_text()) if len(c.get("age_hist") or []) >= 7}
    rows = kosis.get("101", "DT_1B26002", objL2="0", objL3="120+130+150")
    prd, rows = latest(rows)
    net = {}
    for age in ("120", "130", "150"):
        for c, v in resolve([r for r in rows if r["C3"] == age], f"youth net {age}").items():
            net[c] = net.get(c, 0) + v
    put("youth_net_migration_rate", ratio(net, pop2034, 1000), 2, "‰ (20~34세 인구 천 명당 명)", period(prd))
    SOURCES.append(dict(id="youth_migration", name="시군구/성/연령(5세)별 순이동", org="통계청 국내인구이동통계", vintage=period(prd),
                        url=kurl(101, "DT_1B26002"),
                        used_for="청년 순이동률(‰) = 20~34세 순이동(전입 − 전출) ÷ 20~34세 주민등록인구 × 1000"))


# ---------------------------------------------------------------- 7. employment
def employment():
    rows = kosis.get("101", "DT_1ES3A03_A01S", prdSe="H", itmId="T00+T12", objL2="000")
    prd, rows = latest(rows)
    rate = [r for r in rows if r["ITM_ID"] == "T12"]
    emp = {r["C1"]: num(r["DT"]) for r in rows if r["ITM_ID"] == "T00"}
    w = {r["C1"]: emp[r["C1"]] / num(r["DT"]) for r in rate if emp.get(r["C1"]) and num(r["DT"])}  # ∝ 15세 이상 인구
    half = f"{prd[:4]}년 {'상' if prd[4:] == '01' else '하'}반기" if len(prd) == 6 else period(prd)
    put("employment_rate", rate_map(rate, "employment", weights=w), 1, "%", half)
    SOURCES.append(dict(id="employment", name="시군구별 주요고용지표 (취업자, 고용률)", org="통계청 지역별고용조사", vintage=half,
                        url=kurl(101, "DT_1ES3A03_A01S"),
                        used_for="고용률(%) = 취업자 ÷ 15세 이상 인구. 2026년에 나뉜 인천 자치구는 옛 구의 고용률을 15세 이상 인구로 가중평균"))


# ---------------------------------------------------------------- 8. price-to-income (derived)
def pir():
    web = ROOT / "web" / "data" / "cities.json"
    if not web.exists():
        REPORT.append("!! pir_years skipped: web/data/cities.json 없음")
        return
    out = {c["id"]: c["apt_price_per_m2_manwon"] * 84 / c["wage_avg_manwon"] for c in json.loads(web.read_text())
           if c.get("apt_price_per_m2_manwon") and c.get("wage_avg_manwon")}
    if not out:
        REPORT.append("!! pir_years skipped: cities.json 에 apt_price_per_m2_manwon / wage_avg_manwon 없음")
        return
    put("pir_years", out, 1, "년", "실거래가·급여 자료의 시점")
    SOURCES.append(dict(id="pir", name="소득 대비 아파트값(파생)", org="국토교통부 실거래가 ÷ 국세청 근로소득 연말정산", vintage="각 원자료 시점",
                        url="", used_for="전용 84㎡ 아파트 중위가격(㎡당 중위 실거래가 × 84) ÷ 1인당 평균 총급여 = 급여를 모두 모을 때 걸리는 햇수"))


def summary():
    order = ["tfr", "births", "vacant_share", "single_hh_share", "elderly_alone_share", "foreign_share",
             "doctors_per_1000", "youth_net_migration_rate", "employment_rate", "pir_years"]
    for m in order:
        if m not in INFO:
            print(f"{m}: 없음")
            continue
        have = sorted(((CITY[c][m], NAME[c]) for c in IDS if m in CITY[c]))
        miss = [NAME[c] for c in IDS if m not in CITY[c]]
        unit, vintage = INFO[m]
        print(f"{m}: {len(have)}/{len(IDS)} · {vintage} · {unit}")
        print("   top   ", ", ".join(f"{n} {v}" for v, n in have[::-1][:3]))
        print("   bottom", ", ".join(f"{n} {v}" for v, n in have[:3]))
        if miss:
            print("   missing", miss[:15])


def main():
    for name, fn in [("fertility", fertility), ("vacant", vacant), ("households", households), ("foreign", foreign),
                     ("doctors", doctors), ("youth", youth), ("employment", employment), ("pir", pir)]:
        try:
            fn()
        except Exception as e:  # keep the other sources going
            REPORT.append(f"!! {name} failed: {type(e).__name__}: {e}")
    (BUILD / "extra2_city.json").write_text(json.dumps({c: CITY[c] for c in IDS if CITY[c]}, ensure_ascii=False, indent=1))
    (BUILD / "extra2_sources.json").write_text(json.dumps(SOURCES, ensure_ascii=False, indent=1))
    summary()
    print("\n".join(REPORT))


if __name__ == "__main__":
    main()
