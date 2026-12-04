"""Map KOSIS 시도/시군구 rows onto this project's cities (every 기초자치단체: 시·군·자치구, plus 세종 and 제주's 행정시).

KOSIS tables differ in code systems (통계청 vs 행안부) and vintage (강원도 → 강원특별자치도, 광주·전남 → 전남광주통합특별시,
인천 2026 개편, 일반구 rows present or not). Matching is by province + name, in table order, which survives all of
those. Values must be ADDITIVE (counts, amounts): 일반구 are summed into their 시, old units are folded or split.
"""
import json, pathlib, re

PROV_ALIAS = {
    "서울특별시": "11", "부산광역시": "26", "대구광역시": "27", "인천광역시": "28", "광주광역시": "12", "대전광역시": "30",
    "울산광역시": "31", "세종특별자치시": "36", "경기도": "41", "강원도": "51", "강원특별자치도": "51", "충청북도": "43",
    "충청남도": "44", "전라북도": "52", "전북특별자치도": "52", "전라남도": "12", "경상북도": "47", "경상남도": "48",
    "제주특별자치도": "50", "제주도": "50", "전남광주통합특별시": "12",
}
# former units folded into today's cities (older KOSIS years)
FORMER = {"마산시": "창원시", "진해시": "창원시", "청원군": "청주시", "당진군": "당진시", "여주군": "여주시", "연기군": "세종특별자치시"}
FORMER_GU = {("28", "남구"): "미추홀구"}  # renamed 자치구
METRO = {"11", "26", "27", "28", "30", "31"}
_ADMIN = pathlib.Path(__file__).resolve().parent.parent / "build" / "admin.json"


def load_admin():
    """build/admin.json (scripts/grid.py) when the full pipeline ran here; otherwise the same cities rebuilt from the
    published web/data, so a script that only adds metrics (extra2.py, extra3.py) runs on a fresh checkout too.
    The 인천 2026 legacy weights are recomputed from web/data/dongs.json exactly as grid.py does."""
    if _ADMIN.exists():
        return json.loads(_ADMIN.read_text())
    web = _ADMIN.parent.parent / "web" / "data"
    pub = json.loads((web / "cities.json").read_text())
    cities = [{"id": c["id"], "name": c["short"], "province": c["province"], "metro": c.get("metro"),
               "population": c["population"], "area_km2": c.get("area_km2")} for c in pub]
    provinces = {p["id"]: {"name": p["name"], "short": p.get("short", p["name"])} for p in json.loads((web / "provinces.json").read_text())}
    dongs = json.loads((web / "dongs.json").read_text())
    ids = {c["id"] for c in cities}

    def dpop(cid, pred=lambda nm: True):
        return sum(d["pop"] for d in dongs if d["city"] == cid and pred(d["name"].split()[-1]))
    legacy = {}
    if {"28125", "28155"} <= ids:
        east = dpop("28125", lambda nm: re.match(r"^(만석|화수|화평|송현|송림|금창)", nm) is not None)  # 옛 동구
        jung_in, yj = dpop("28125") - east, dpop("28155")
        legacy["28|중구"] = {"28125": jung_in / (jung_in + yj), "28155": yj / (jung_in + yj)}
        legacy["28|동구"] = {"28125": 1.0}
    if {"28275", "28290"} <= ids:
        a, b = dpop("28275"), dpop("28290")
        legacy["28|서구"] = {"28275": a / (a + b), "28290": b / (a + b)}
    return {"cities": cities, "provinces": provinces, "legacy": legacy}


def clean(nm):
    return re.sub(r"\((통합|계)\)$", "", re.sub(r"^통합", "", re.sub(r"\s+", "", nm or "")))


class Resolver:
    def __init__(self, cities, legacy=None):
        self.by_name = {(c["province"], clean(c["name"])): c["id"] for c in cities}
        names = {}
        for c in cities:
            names.setdefault(clean(c["name"]), []).append(c["id"])
        # a name unique in the country also matches across a province change (군위군: 경북 → 대구, 2023)
        self.unique = {k: v[0] for k, v in names.items() if len(v) == 1 and k.endswith(("시", "군"))}
        # 자치구 of each 특별시·광역시 (and of the former 광주광역시) with their areas, to spread a metro-only total
        self.gu = {}
        for c in cities:
            if c.get("metro") and c["name"].endswith("구"):
                key = "gwangju" if c["province"] == "12" else c["province"]
                self.gu.setdefault(key, {})[c["id"]] = c.get("area_km2", 1.0)
        if legacy is None:
            legacy = load_admin().get("legacy", {})
        self.legacy = legacy or {}
        self.unmatched = []

    def resolve(self, rows, code_key="C1", name_key="C1_NM", value=lambda r: float(r["DT"])):
        """rows: KOSIS rows for one item/period, in table order. Returns {city_id: value}."""
        out, direct, former = {}, set(), {}
        gu_sum = {}  # 일반구 sums per 시
        sido_val, child_sum, gu_hit = {}, {}, set()  # per metro key
        prov, mkey, last_si = None, None, None
        for r in rows:
            code, nm = r[code_key], clean(r[name_key])
            if nm in PROV_ALIAS and (len(code) <= 2 or nm.endswith(("도", "특별시", "광역시"))):
                prov, last_si = PROV_ALIAS[nm], None
                mkey = "gwangju" if nm == "광주광역시" else prov if prov in METRO else None
                v = _num(value, r)
                if mkey and v is not None:
                    sido_val[mkey] = v
                if prov == "36" and v is not None:
                    out["36110"] = v
                continue
            if prov is None or nm in ("전국", "계", "합계", "소계") or len(code) < 4 and not nm:
                continue
            v = _num(value, r)
            if v is None or prov == "36":
                continue
            nm = FORMER_GU.get((prov, nm), nm)
            split = self.legacy.get(f"{prov}|{nm}")
            if split and (prov, nm) not in self.by_name:  # an old 자치구 that no longer exists
                for cid, w in split.items():
                    out[cid] = out.get(cid, 0) + v * w
                child_sum[mkey] = child_sum.get(mkey, 0) + v
                gu_hit.add(mkey)
                continue
            m = re.match(r"^(.+?시)(.+구)$", nm)
            if m:  # "수원시장안구"
                cid = self.by_name.get((prov, m.group(1)))
                if cid:
                    gu_sum[cid] = gu_sum.get(cid, 0) + v
                    if cid not in direct:
                        out[cid] = out.get(cid, 0) + v
                continue
            if nm in FORMER:
                cid = "36110" if FORMER[nm].startswith("세종") else self.unique.get(FORMER[nm])
                if cid:
                    former[cid] = former.get(cid, 0) + v
                continue
            cid = self.by_name.get((prov, nm)) or self.unique.get(nm)
            if cid:
                # additive: a table can list one city under two code vintages (12110 and 46110 목포시), only one filled
                out[cid] = out.get(cid, 0) + v if cid in direct else v
                direct.add(cid)
                last_si = cid if nm.endswith("시") else None
                if mkey:
                    child_sum[mkey] = child_sum.get(mkey, 0) + v
                    if nm.endswith("구"):
                        gu_hit.add(mkey)
                continue
            if nm.endswith("구") and last_si:  # 일반구 listed under its 시
                gu_sum[last_si] = gu_sum.get(last_si, 0) + v
                if last_si not in direct:
                    out[last_si] = out.get(last_si, 0) + v
                continue
            self.unmatched.append((prov, nm))
        # some tables carry a 시 total smaller than its own 구 (e.g. 창원시 in 기업생멸행정통계 2025); trust the 구
        for cid, gs in gu_sum.items():
            if cid in direct and gs > out.get(cid, 0):
                out[cid] = gs
        for cid, v in former.items():
            out[cid] = out.get(cid, 0) + v
        # tables that list only the 특별시·광역시 total (and its 군): spread the rest over the 자치구 by area
        for mk, sv in sido_val.items():
            if mk in gu_hit or mk not in self.gu:
                continue
            rest = sv - child_sum.get(mk, 0)
            tot = sum(self.gu[mk].values())
            for cid, a in self.gu[mk].items():
                out[cid] = rest * a / tot
        return out


def _num(value, r):
    try:
        return value(r)
    except (ValueError, TypeError):
        return None
