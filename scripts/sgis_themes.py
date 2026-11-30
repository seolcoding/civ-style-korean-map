"""Third batch of per-city metrics, all from the official SGIS OpenAPI (sgisapi.kostat.go.kr/OpenAPI3):
생활업종 사업체 수, 주택 구성, 가구·통근·종교, 농림어가, 생활 시설 접근.

Outputs
  build/extra3_city.json      {city_id: {key: value}}   (shares are fractions 0–1)
  build/extra3_sources.json   [{id, name, org, vintage, url, used_for}]
  web/data/lens_catalog.json  [{key, name, group, unit, kind, scale, higher_is, note, source_id}]

Endpoints used
  stats/population           시군구 이름표 + 가중치(인구·가구·주택 수)        2024 / 2020 / 2015
  boundary/hadmarea          2020·2015년 당시 코드 → 시군구 이름 (지방의 변화보기 옛 연도는 그해 코드를 쓴다; 이름만 보관)
  stats/company              생활업종(theme_cd)·산업분류(class_code) 사업체 수   2024
  stats/household            일반가구 수·가구원 수                              2024
  stats/farmhousehold, stats/forestryhousehold, stats/fisheryhousehold(oga_div=0)  2020
  themamap/CTGR_00x/data     통계주제도 (노후주택, 아파트, 연립·다세대, 성비, 시설 1개당 인구)  2024
  jibang/category_x/data     지방의 변화보기 (주택유형·세대·미혼·자동차·통근·종교)   2024 / 2020 / 2015

Region mapping. SGIS uses 통계청 codes of the data year, so every code is first turned into (시도 이름, 시군구 이름) with
that year's stats/population list and then matched to a city by province + name.
  counts : the 시 row if the API gives one, else the sum of its 일반구; an old 인천 구 (중구·동구·서구) is split with
           admin.json "legacy" weights.
  rates  : the 시 row if given, else the mean of its 일반구 weighted by a size (인구/가구/주택 수); a new 인천 구 gets the
           (size × legacy weight)-weighted mean of the old 구 it came from, i.e. the old 구's rate.
Per-10,000 values divide by admin.json population. Rows missing from a stats/company answer mean 0 사업체; "N/A"
(비공개, 아주 작은 수) is counted as 0.

Credentials are read by sgis.py from .env and never printed. Every response is cached under raw/sgis/.
Run: .venv/bin/python scripts/sgis_themes.py
"""
import json
import pathlib
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import requests  # noqa: E402
import sgis  # noqa: E402
from resolve import FORMER_GU, PROV_ALIAS, clean  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
WEB = ROOT / "web" / "data"
ADM = json.loads((BUILD / "admin.json").read_text())
CITIES = ADM["cities"]
LEGACY = ADM.get("legacy", {})
IDS = [c["id"] for c in CITIES]
POP = {c["id"]: c["population"] for c in CITIES}
BY_NAME = {(c["province"], clean(c["name"])): c["id"] for c in CITIES}
_names = {}
for _c in CITIES:
    _names.setdefault(clean(_c["name"]), []).append(_c["id"])
UNIQUE = {k: v[0] for k, v in _names.items() if len(v) == 1 and k.endswith(("시", "군"))}
_PROV = {k: p.get("short", k) for k, p in ADM.get("provinces", {}).items()}
LABEL = {c["id"]: (c.get("metro") or _PROV.get(c["province"], "")) + " " + c["name"] for c in CITIES}

DOC = "https://sgis.kostat.go.kr/developer/html/newOpenApi/api/dataApi/"
CALLS = {"n": 0, "net": 0}
REPORT = []


# ---------------------------------------------------------------- fetch
def fetch(path, **params):
    """sgis.get with a throttle (<= 4 requests/s on a cache miss) and retries. Returns the 'result' payload."""
    before = sum(1 for _ in sgis.CACHE.iterdir())
    for attempt in range(4):
        try:
            r = sgis.get(path, **params)
            break
        except RuntimeError:
            raise
        except Exception:  # network / transient
            if attempt == 3:
                raise
            time.sleep(2 * (attempt + 1))
    CALLS["n"] += 1
    if sum(1 for _ in sgis.CACHE.iterdir()) > before:
        CALLS["net"] += 1
        time.sleep(0.25)
    return r.get("result") or []


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None  # 'N/A'


# ---------------------------------------------------------------- regions of one data year
class Year:
    """시군구 list of one year: code → name, sizes, and the code → city mapping."""

    def __init__(self, year, old_codes=False):
        self.year = year
        self.sidos = {s["adm_cd"]: s["adm_nm"] for s in fetch("stats/population", year=year, low_search="1")}
        self.rows = {}
        for sd in self.sidos:
            for r in fetch("stats/population", year=year, adm_cd=sd, low_search="1"):
                self.rows[r["adm_cd"]] = r
        if old_codes:  # same year, but keyed by the codes of that year's boundary (지방의 변화보기 2020·2015)
            by = {(PROV_ALIAS.get(self.sidos[c[:2]]), clean(r["adm_nm"])): r for c, r in self.rows.items()}
            uniq = {clean(r["adm_nm"]): r for r in self.rows.values()}
            self.sidos, self.rows = {}, {}
            for code, (sido, nm) in boundary_names(year).items():
                self.sidos[code[:2]] = sido
                size = by.get((PROV_ALIAS.get(sido), clean(nm))) or (uniq.get(clean(nm)) if clean(nm) in UNIQUE else None) or {}
                self.rows[code] = {**size, "adm_cd": code, "adm_nm": nm}
        self.target = {}  # code → ("whole"|"part"|"legacy", [(city_id, share)])
        self.unmatched = []
        for code, r in self.rows.items():
            t = self.locate(self.sidos[code[:2]], r["adm_nm"])
            if t:
                self.target[code] = t
            else:
                self.unmatched.append(f"{self.sidos[code[:2]]} {r['adm_nm']}")
        if self.unmatched:
            REPORT.append(f"  {year}: unmatched {self.unmatched}")

    @staticmethod
    def locate(sido, name):
        prov = PROV_ALIAS.get(sido)
        if prov == "36":
            return "whole", [("36110", 1.0)]
        parts = name.split()
        nm = clean(name)
        nm = FORMER_GU.get((prov, nm), nm)
        if len(parts) == 2 and parts[0].endswith("시"):  # "수원시 장안구"
            cid = BY_NAME.get((prov, parts[0])) or UNIQUE.get(parts[0])
            return ("part", [(cid, 1.0)]) if cid else None
        if (prov, nm) in BY_NAME:
            return "whole", [(BY_NAME[(prov, nm)], 1.0)]
        split = LEGACY.get(f"{prov}|{nm}")
        if split:
            return "legacy", list(split.items())
        if nm in UNIQUE:  # 군위군: 경북 → 대구 (2023)
            return "whole", [(UNIQUE[nm], 1.0)]
        return None

    def size(self, field):
        return {c: num(r.get(field)) for c, r in self.rows.items()}

    def si_code(self, code):
        """통계주제도·지방의 변화보기 also give the 시 itself (31010) next to its 일반구 (31011…)."""
        if code in self.target:
            return None
        kids = [c for c in self.target if c[:4] == code[:4] and self.target[c][0] == "part"]
        return self.target[kids[0]][1][0][0] if code.endswith("0") and kids else None

    def count(self, vals):
        """vals {code: number} (additive) → {city_id: number}."""
        whole, parts = {}, {}
        for code, v in vals.items():
            if v is None:
                continue
            si = self.si_code(code)
            if si:
                whole[si] = v
                continue
            t = self.target.get(code)
            if not t:
                continue
            for cid, w in t[1]:
                parts[cid] = parts.get(cid, 0.0) + v * w
        return {**parts, **whole}

    def rate(self, vals, weight):
        """vals {code: rate}, weight {code: size} → {city_id: rate}."""
        whole, acc = {}, {}
        for code, v in vals.items():
            if v is None:
                continue
            si = self.si_code(code)
            if si:
                whole[si] = v
                continue
            t = self.target.get(code)
            if not t:
                continue
            for cid, w in t[1]:
                acc.setdefault(cid, []).append((v, weight.get(code), w))
        out = {}
        for cid, xs in acc.items():
            if any(not s for _, s, _ in xs):  # a size is missing → plain mean
                xs = [(v, 1.0, w) for v, _, w in xs]
            out[cid] = sum(v * s * w for v, s, w in xs) / sum(s * w for _, s, w in xs)
        return {**out, **whole}


def boundary_names(year):
    """{code: (시도 이름, 시군구 이름)} in the code system of that year, from the official boundary API
    (boundary/hadmarea). Only the names are kept (raw/sgis/themes_names_<year>.json); the geometry is dropped."""
    cf = sgis.CACHE / f"themes_names_{year}.json"
    if cf.exists():
        return {k: tuple(v) for k, v in json.loads(cf.read_text()).items()}
    out = {}
    for sd in [s["adm_cd"] for s in fetch("stats/population", year=year, low_search="1")]:
        r = requests.get(f"{sgis.BASE}/boundary/hadmarea.geojson", timeout=180,
                         params={"accessToken": sgis.token(), "year": year, "adm_cd": sd, "low_search": "1"}).json()
        CALLS["n"] += 1
        CALLS["net"] += 1
        time.sleep(0.25)
        for f in r.get("features") or []:
            p = f["properties"]
            sido, _, nm = p["adm_nm"].partition(" ")
            out[p["adm_cd"]] = (sido, nm or sido)
    cf.write_text(json.dumps(out, ensure_ascii=False))
    return out


# ---------------------------------------------------------------- API readers
def company(y, **sel):
    """사업체 수 by 시군구 for one theme_cd / class_code. A 시군구 with none is simply absent → 0."""
    vals = {c: 0.0 for c in y.rows}
    for sd in y.sidos:
        for r in fetch("stats/company", year=y.year, adm_cd=sd, low_search="1", **sel):
            vals[r["adm_cd"]] = num(r.get("corp_cnt")) or 0.0
    return vals


def census(y, path, field, **sel):
    vals = {}
    for sd in y.sidos:
        for r in fetch(path, year=y.year, adm_cd=sd, low_search="1", **sel):
            vals[r["adm_cd"]] = r.get(field)
    return vals


def thema(cat, map_id, year, data_no=None):
    p = {"stat_thema_map_id": map_id, "region_div": "2", "adm_cd": "00", "year": year}
    if data_no:
        p["data_no"] = data_no
    res = fetch(f"themamap/{cat}/data", **p)
    d = (res or {}).get("resultData") or [{}]
    if not d[0].get("data"):
        raise RuntimeError(f"themamap {map_id}: no data")
    if d[0].get("year") != year:
        raise RuntimeError(f"themamap {map_id}: year {d[0].get('year')} != {year}")
    return {x["adm_cd"].strip(): num(x["value"]) for x in d[0]["data"]}


def jibang(cat, idx, year):
    res = fetch(f"jibang/category_{cat}/data", jibang_idx_id=idx, year=year)
    d = (res or {}).get("resultData") or [{}]
    if not d[0].get("data"):
        raise RuntimeError(f"jibang {idx} {year}: no data")
    return {x["adm_cd"].strip(): num(x["value"]) for x in d[0]["data"]}


# ---------------------------------------------------------------- catalogue
CITY = {cid: {} for cid in IDS}
LENS = []


def put(key, vals, name, group, unit, kind, note, source, scale="linear", higher="neutral", digits=4):
    n = 0
    for cid in IDS:
        v = vals.get(cid)
        if v is None:
            continue
        CITY[cid][key] = round(v, digits)
        n += 1
    LENS.append({"key": key, "name": name, "group": group, "unit": unit, "kind": kind, "scale": scale,
                 "higher_is": higher, "note": note, "source_id": source})
    have = sorted((CITY[c][key], LABEL[c]) for c in IDS if key in CITY[c])
    fmt = lambda p: f"{p[1]} {p[0]:g}"
    REPORT.append(f"  {key:28s} {n:3d}/230  top: {', '.join(fmt(p) for p in have[::-1][:3])}  |  bottom: "
                  f"{', '.join(fmt(p) for p in have[:3])}")


def per10k(counts):
    return {cid: counts.get(cid, 0.0) / POP[cid] * 1e4 for cid in IDS if POP.get(cid)}


def ratio(a, b, scale=1.0):
    return {cid: a[cid] / b[cid] * scale for cid in a if b.get(cid)}


def main():
    y24, y20 = Year("2024"), Year("2020")
    pop24, fam24, house24 = y24.size("tot_ppltn"), y24.size("tot_family"), y24.size("tot_house")
    fam20 = y20.size("tot_family")
    o20, o15 = Year("2020", old_codes=True), Year("2015", old_codes=True)
    pop20o, fam20o, pop15o = o20.size("tot_ppltn"), o20.size("tot_family"), o15.size("tot_ppltn")

    # ------------------------------------------------ 생활업종 (전국사업체조사 2024)
    def biz(*sels):
        tot = {}
        for sel in sels:
            for c, v in company(y24, **sel).items():
                tot[c] = tot.get(c, 0.0) + v
        return per10k(y24.count(tot))

    th = lambda *codes: [{"theme_cd": c} for c in codes]
    src = "sgis_company_2024"
    shops = [
        ("chicken_per10k", "치킨집", th("5008"), "치킨 전문점 사업체 수(SGIS 생활업종 '치킨')"),
        ("cafe_per10k", "카페", th("5010"), "커피전문점 등 카페 사업체 수(SGIS 생활업종 '카페')"),
        ("convenience_per10k", "편의점", th("2003"), "편의점 사업체 수(SGIS 생활업종 '편의점')"),
        ("restaurant_per10k", "음식점", [{"class_code": "I561"}], "음식점업(KSIC 561: 한식·중식·일식·분식·치킨 등, 주점·카페 제외) 사업체 수"),
        ("pub_per10k", "호프·주점", th("5009"), "호프 및 간이주점 사업체 수(SGIS 생활업종)"),
        ("hagwon_per10k", "학원", th("1003", "1004", "1005"), "교습학원·어학원·예체능학원 사업체 수 합(SGIS 생활업종)"),
        ("hospital_per10k", "병의원", th("9003"), "병원·의원 사업체 수(SGIS 생활업종 '병원')"),
        ("pc_room_per10k", "PC방", th("1010"), "PC방 사업체 수(SGIS 생활업종)"),
        ("karaoke_per10k", "노래방", th("1011"), "노래방 사업체 수(SGIS 생활업종)"),
        ("lodging_per10k", "숙박업소", th("4001", "4002", "4003", "G001"), "호텔·여관(모텔)·펜션·민박 사업체 수 합(SGIS 생활업종)"),
    ]
    for key, name, sels, what in shops:
        put(key, biz(*sels), name, "생활", "곳/만 명", "per10k",
            f"{what}를 주민등록인구 1만 명당으로 환산, 통계청 전국사업체조사 2024년(SGIS).", src, digits=2,
            scale="log" if key == "lodging_per10k" else "linear")

    # ------------------------------------------------ 시설 접근 (통계주제도 2024: 시설 1개당 인구 → 인구당 시설)
    src = "sgis_thema_2024"
    inv = lambda vals, k: {c: (k / v if v else None) for c, v in vals.items() if v is not None}
    put("culture_per10k", y24.rate(inv(thema("CTGR_003", "orJwxH8I6z20160121115806987yFL0ovrKrx", "2024"), 1e4), pop24),
        "문화시설", "생활", "곳/만 명", "per10k",
        "인구 1만 명당 문화시설 수(통계주제도 '문화시설 1개당 인구'의 역수), 인구주택총조사·전국사업체조사 2024년(SGIS).",
        src, scale="log", higher="good", digits=2)
    put("daycare_per_1000_kids", y24.rate(inv(thema("CTGR_003", "Mupzt7zwus20160121115806986Gn0IDrJIoz", "2024"), 1e3), pop24),
        "보육시설", "생활", "곳/어린이 천 명", "rate",
        "어린이 인구 1,000명당 보육시설 수(통계주제도 '보육시설 1개당 어린이 인구'의 역수), 2024년(SGIS).",
        src, higher="good", digits=2)
    put("health_per_1000_elderly", y24.rate(inv(thema("CTGR_003", "H3Gn9rLznD20141030095228163Lo1DnuEFuL", "2024"), 1e3), pop24),
        "노인당 보건시설", "생활", "곳/노인 천 명", "rate",
        "65세 이상 인구 1,000명당 보건시설 수(통계주제도 '보건시설 1개당 65세 이상 노인인구'의 역수), 2024년(SGIS).",
        src, higher="good", digits=2)

    # ------------------------------------------------ 주택 (인구주택총조사 2024)
    houses = y24.count(house24)
    put("old_house_share", ratio(y24.count(thema("CTGR_002", "zzqotqrsxL20160629174353400oKqKEww6Gn", "2024")), houses),
        "노후주택", "주택", "%", "share", "지은 지 30년 이상 된 주택 ÷ 전체 주택, 통계청 인구주택총조사 2024년(SGIS 통계주제도).",
        src, higher="bad")
    put("apt_share", ratio(y24.count(thema("CTGR_002", "rLvGnxrtvo20160121115806982pvp4FKMFFn", "2024")), houses),
        "아파트 비율", "주택", "%", "share", "아파트 ÷ 전체 주택, 통계청 인구주택총조사 2024년(SGIS 통계주제도).", src)
    put("row_house_share", ratio(y24.count(thema("CTGR_002", "pJyDuMqvpp20160121115806982JxKIIqoDrM", "2024")), houses),
        "연립·다세대 비율", "주택", "%", "share", "연립주택·다세대주택 ÷ 전체 주택, 통계청 인구주택총조사 2024년(SGIS 통계주제도).", src)
    src = "sgis_jibang"
    pct = lambda vals: {c: v / 100 for c, v in vals.items() if v is not None}
    put("detached_share", y24.rate(pct(jibang("c", "e3", "2024")), house24), "단독주택 비율", "주택", "%", "share",
        "단독주택 ÷ 전체 주택, 통계청 인구주택총조사 2024년(SGIS 지방의 변화보기).", src)
    put("small_house_share", y24.rate(pct(jibang("c", "m1", "2024")), house24), "소형주택 비율", "주택", "%", "share",
        "연면적 60㎡ 이하 주택 ÷ 전체 주택, 통계청 인구주택총조사 2024년(SGIS 지방의 변화보기).", src)

    # ------------------------------------------------ 사람
    hh = y24.count({c: num(v) for c, v in census(y24, "stats/household", "household_cnt").items()})
    mem = y24.count({c: num(v) for c, v in census(y24, "stats/household", "family_member_cnt").items()})
    put("avg_household_size", ratio(mem, hh), "평균 가구원 수", "사람", "명", "rate",
        "일반가구 가구원 수 ÷ 일반가구 수, 통계청 인구주택총조사 2024년(SGIS).", "sgis_census_2024", digits=3)
    put("three_gen_hh_share", y24.rate(pct(jibang("a", "d2", "2024")), fam24), "3세대 가구", "사람", "%", "share",
        "3세대 이상이 함께 사는 가구 ÷ 전체 가구, 통계청 인구주택총조사 2024년(SGIS 지방의 변화보기).", src)
    put("sex_ratio", y24.rate(thema("CTGR_001", "qwnF6vrGvI20160121115806975tsn9uJMsrp", "2024"), pop24), "성비",
        "사람", "남/여 100명", "rate", "여자 100명당 남자 수, 통계청 인구주택총조사 2024년(SGIS 통계주제도).",
        "sgis_thema_2024", digits=2)
    put("unmarried_30s_share", o20.rate(pct(jibang("a", "b2", "2020")), pop20o), "30대 미혼", "사람", "%", "share",
        "30대 인구 가운데 미혼자 비율, 통계청 인구주택총조사 2020년(SGIS 지방의 변화보기).", src)
    put("car_hh_share", o20.rate(pct(jibang("d", "n8", "2020")), fam20o), "자동차 보유 가구", "사람", "%", "share",
        "자동차를 가진 가구 ÷ 전체 가구, 통계청 인구주택총조사 2020년(SGIS 지방의 변화보기).", src)
    put("commute_transit_share", o20.rate(pct(jibang("d", "c4", "2020")), pop20o), "대중교통 통근", "사람", "%", "share",
        "통근·통학 인구 가운데 대중교통 이용 비율, 통계청 인구주택총조사 2020년(SGIS 지방의 변화보기).", src)
    f1 = jibang("e", "f1", "2015")
    put("religious_share", o15.rate(pct(f1), pop15o), "종교 인구", "사람", "%", "share",
        "종교가 있는 인구 ÷ 총인구, 통계청 인구주택총조사 2015년(SGIS 지방의 변화보기).", src)
    for key, idx, name in (("buddhist_share", "f2", "불교"), ("protestant_share", "f4", "개신교")):
        sub = jibang("e", idx, "2015")
        vals = {c: f1[c] * sub[c] / 1e4 for c in f1 if f1[c] is not None and sub.get(c) is not None}
        put(key, o15.rate(vals, pop15o), f"{name} 인구", "사람", "%", "share",
            f"{name} 인구 ÷ 총인구(종교 인구 비율 × 종교 인구 중 {name} 비율), 통계청 인구주택총조사 2015년(SGIS 지방의 변화보기).", src)

    # ------------------------------------------------ 땅 (농림어업총조사 2020)
    src = "sgis_agri_2020"
    fam = y20.count(fam20)
    n0 = lambda vals: {c: num(vals.get(c)) or 0.0 for c in y20.rows}  # absent / N/A(비공개) = 0
    put("farm_hh_share", ratio(y20.count(n0(census(y20, "stats/farmhousehold", "farm_cnt"))), fam), "농가 비율", "땅",
        "%", "share", "농가 수 ÷ 전체 가구 수, 통계청 농림어업총조사·인구주택총조사 2020년(SGIS).", src)
    put("forestry_hh_share", ratio(y20.count(n0(census(y20, "stats/forestryhousehold", "forestry_cnt"))), fam), "임가 비율",
        "땅", "%", "share", "임가 수 ÷ 전체 가구 수, 통계청 농림어업총조사·인구주택총조사 2020년(SGIS).", src)
    put("fishery_hh_share", ratio(y20.count(n0(census(y20, "stats/fisheryhousehold", "fishery_cnt", oga_div="0"))), fam),
        "어가 비율", "땅", "%", "share", "어가(내수면+해수면) 수 ÷ 전체 가구 수, 통계청 농림어업총조사·인구주택총조사 2020년(SGIS).", src)

    # ------------------------------------------------ write
    used = lambda sid: [l["key"] for l in LENS if l["source_id"] == sid]
    sources = [
        {"id": "sgis_company_2024", "name": "전국사업체조사 — 생활업종·산업분류별 사업체 수 (SGIS OpenAPI stats/company)",
         "org": "통계청(국가데이터처) 통계지리정보서비스", "vintage": "2024년", "url": DOC + "census.html#company"},
        {"id": "sgis_thema_2024", "name": "SGIS 통계주제도 (OpenAPI themamap) — 인구주택총조사·전국사업체조사",
         "org": "통계청(국가데이터처) 통계지리정보서비스", "vintage": "2024년", "url": DOC + "thematicMapCTGR.html"},
        {"id": "sgis_jibang", "name": "SGIS 지방의 변화보기 (OpenAPI jibang) — 인구주택총조사",
         "org": "통계청(국가데이터처) 통계지리정보서비스", "vintage": "2024년(주택·세대) · 2020년(미혼·자동차·통근) · 2015년(종교)",
         "url": DOC + "jibang.html"},
        {"id": "sgis_census_2024", "name": "인구주택총조사 — 가구 통계 (SGIS OpenAPI stats/household)",
         "org": "통계청(국가데이터처) 통계지리정보서비스", "vintage": "2024년", "url": DOC + "census.html#household"},
        {"id": "sgis_agri_2020", "name": "농림어업총조사 — 농가·임가·어가 (SGIS OpenAPI stats/farmhousehold 외)",
         "org": "통계청(국가데이터처) 통계지리정보서비스", "vintage": "2020년", "url": DOC + "census.html#farmhousehold"},
    ]
    for s in sources:
        s["used_for"] = used(s["id"])
    (BUILD / "extra3_city.json").write_text(json.dumps(CITY, ensure_ascii=False))
    (BUILD / "extra3_sources.json").write_text(json.dumps(sources, ensure_ascii=False, indent=1))
    WEB.mkdir(parents=True, exist_ok=True)
    (WEB / "lens_catalog.json").write_text(json.dumps(LENS, ensure_ascii=False, indent=1))
    print(f"{len(LENS)} indicators, {len(CITY)} cities; API calls {CALLS['n']} ({CALLS['net']} over the network)")
    print("\n".join(REPORT))


if __name__ == "__main__":
    main()
