"""일터 기준 종사자 분포 (읍면동) — SGIS OpenAPI stats/company → build/sgis_dong.json

시도별 `low_search=2` 한 번으로 그 시도의 모든 읍면동이 내려온다. 전체 1회 + KSIC 대분류(A~S) 19회 = 시도당 20회,
시군구 이름용 1회씩 더해 전국 약 360회 호출 (sgis.get 이 raw/sgis/ 에 캐시).
경계 파일(2026-10)과 자료 연도의 행정구역이 달라서 코드 → (시군구, 동) 이름 → 시도 내 동 이름 → 유사 이름 순으로 맞춘다.

  .venv/bin/python scripts/sgis_jobs.py [year]
"""
import collections, difflib, json, pathlib, re, sys, time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import sgis

ROOT = pathlib.Path(__file__).resolve().parent.parent
BOUNDARY = ROOT / "raw" / "admdong_20261001.geojson"
OUT = ROOT / "build" / "sgis_dong.json"
YEARS = ("2024", "2023", "2022", "2021")
LETTERS = "ABCDEFGHIJKLMNOPQRS"
GROUPS = {"production": "BCDEF", "gold": "GHKLN", "science": "JMP", "culture": "RI", "health": "Q", "food": "A"}
GROUP_OF = {l: g for g, ls in GROUPS.items() for l in ls}
KEYS = ["production", "gold", "science", "culture", "health", "food", "other"]
calls = {"n": 0, "cached": 0}
# 자료 연도 이후 개칭·통폐합 (시군구, 옛 동) → 경계 파일의 동. 분동된 동은 첫 동에 합산하고 나머지는 null.
MANUAL = {
    ("안양시만안구", "안양8동"): "명학동", ("안양시만안구", "안양9동"): "병목안동",
    ("안양시만안구", "박달1동"): "박달동", ("안양시만안구", "박달2동"): "호현동",
    ("동대문구", "용신동"): "용두동",  # 용신동 → 용두동·신설동 재분동
    ("경주시", "중부동"): "황오동",  # 중부동+황오동 통합
}


def fetch(**params):
    """sgis.get with throttle (<=4 req/s on cache miss) and retry."""
    before = len(list(sgis.CACHE.iterdir()))
    for attempt in range(4):
        try:
            r = sgis.get("stats/company", **params)
            break
        except Exception as e:  # network / transient API error
            if attempt == 3:
                raise
            time.sleep(2 * (attempt + 1))
    calls["n"] += 1
    if len(list(sgis.CACHE.iterdir())) > before:
        time.sleep(0.25)
    else:
        calls["cached"] += 1
    return r.get("result") or []


def num(v):
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return 0  # 'N/A' = 비공개(소수 사업체)


def latest_year():
    for y in YEARS:
        try:
            if fetch(year=y, low_search="1"):
                return y
        except RuntimeError:
            pass
    raise SystemExit("no SGIS year available")


def norm(s):
    return re.sub(r"\s+", "", s or "")


def base(dong):
    """고덕1동/고덕2동 → 고덕동, 종로1·2·3·4가동 → 종로가동 (분동·합동 비교용)."""
    return re.sub(r"[0-9·.,]|제(?=[0-9])", "", dong)


def collect(year):
    sidos = fetch(year=year, low_search="1")
    dongs = {}
    for s in sidos:
        sd = s["adm_cd"]
        sgg = {r["adm_cd"]: r["adm_nm"] for r in fetch(year=year, adm_cd=sd, low_search="1")}
        for r in fetch(year=year, adm_cd=sd, low_search="2"):
            c = r["adm_cd"]
            dongs[c] = {"code": c, "sido": sd, "sidonm": s["adm_nm"], "sggnm": sgg.get(c[:5], ""), "dong": r["adm_nm"],
                        "emp": num(r.get("tot_worker")), "corp": num(r.get("corp_cnt")), **{k: 0 for k in KEYS}, "_known": 0}
        for l in LETTERS:
            for r in fetch(year=year, adm_cd=sd, low_search="2", class_code=l):
                d = dongs.get(r["adm_cd"])
                if d:
                    w = num(r.get("tot_worker"))
                    d[GROUP_OF.get(l, "other")] += w
                    d["_known"] += w
        print(f"  {s['adm_nm']}: {sum(1 for d in dongs.values() if d['sido'] == sd)} dongs", file=sys.stderr)
    for d in dongs.values():  # 산업별 비공개분(전체 - 공개 합)은 other 로
        d["_resid"] = max(0, d["emp"] - d["_known"])
        d["other"] += d["_resid"]
    return sidos, dongs


def match(dongs):
    feats = [f["properties"] for f in json.loads(BOUNDARY.read_text())["features"]]
    B = []
    for p in feats:
        parts = p["adm_nm"].split()
        B.append({"id": p["adm_cd2"], "code": p["adm_cd"], "sidonm": parts[0], "sggnm": norm(p.get("sggnm") or "".join(parts[1:-1])),
                  "dong": parts[-1], "full": p["adm_nm"]})
    by_code = {b["code"]: b for b in B}
    by_sgg = collections.defaultdict(list)
    by_sido = collections.defaultdict(list)
    for b in B:
        by_sgg[(b["sggnm"], b["dong"])].append(b)
        by_sido[(b["sidonm"][:2], b["dong"])].append(b)
    sido_key = lambda d: {"광주": "전남", "전라": "전남"}.get(d["sidonm"][:2], d["sidonm"][:2]) if d["sido"] in ("24", "36") else d["sidonm"][:2]
    # 경계 파일의 시도 표기 (통합·개칭 대비): SGIS 시도코드 → 경계 시도 이름 앞 2글자 후보
    bsidos = collections.Counter(b["sidonm"] for b in B)

    assign, how = {}, {}  # sgis code -> boundary id

    def put(d, b, h):
        assign[d["code"]] = b["id"]
        how[d["code"]] = h

    # 1) 코드 + 이름 일치
    for d in dongs.values():
        b = by_code.get(d["code"])
        if b and b["dong"] == d["dong"]:
            put(d, b, "code")
    used = lambda: set(assign.values())
    # 2) (시군구, 동) 이름
    for d in dongs.values():
        if d["code"] in assign:
            continue
        c = [b for b in by_sgg.get((norm(d["sggnm"]), d["dong"]), []) if same_sido(d, b)]
        if len(c) == 1:
            put(d, c[0], "sgg+dong")
    # 3) 시도 안에서 동 이름이 유일 (시군구 개편: 인천 제물포·영종·검단구, 화성 일반구 등)
    u = used()
    for d in dongs.values():
        if d["code"] in assign:
            continue
        c = [b for b in B if b["dong"] == d["dong"] and same_sido(d, b) and b["id"] not in u]
        c2 = [b for b in c if sgg_close(d, b)] or c
        if len(c2) == 1:
            put(d, c2[0], "sido+dong")
            u.add(c2[0]["id"])
    # 3b) 수동 개칭·통폐합표, 면→읍 승격
    u = used()
    for d in dongs.values():
        if d["code"] in assign:
            continue
        t = MANUAL.get((norm(d["sggnm"]), d["dong"]))
        c = [b for b in B if same_sido(d, b) and sgg_close(d, b) and
             (b["dong"] == t if t else (b["dong"][:-1] == d["dong"][:-1] and d["dong"][-1] in "읍면" and b["dong"][-1] in "읍면동"))]
        if len(c) == 1:
            put(d, c[0], "manual" if t else "promoted")
            u.add(c[0]["id"])
    # 4) 코드 일치 + 이름 변경(개칭)
    u = used()
    for d in dongs.values():
        if d["code"] in assign:
            continue
        b = by_code.get(d["code"])
        if b and b["id"] not in u and same_sido(d, b) and sgg_close(d, b) and \
                difflib.SequenceMatcher(None, base(d["dong"]), base(b["dong"])).ratio() >= 0.5:
            put(d, b, "code~rename")
            u.add(b["id"])
    # 5) 분동·합동: 같은 시군구(또는 시도)에서 숫자를 뗀 이름이 같은 경계 동으로 합산
    u = used()
    for d in sorted(dongs.values(), key=lambda d: d["code"]):
        if d["code"] in assign:
            continue
        c = [b for b in B if same_sido(d, b) and sgg_close(d, b) and base(b["dong"]) == base(d["dong"])]
        if not c:
            c = [b for b in B if same_sido(d, b) and sgg_close(d, b) and
                 difflib.SequenceMatcher(None, base(d["dong"]), base(b["dong"])).ratio() >= 0.75]
        if c:
            free = [b for b in c if b["id"] not in u] or c  # 분동이면 데이터 없는 쪽 첫 동, 합동이면 남은 동
            b = sorted(free, key=lambda b: b["code"])[0]
            put(d, b, "split/merge")
            u.add(b["id"])
    return B, assign, how


def same_sido(d, b):
    a, c = d["sidonm"], b["sidonm"]
    if a[:2] == c[:2]:
        return True
    if d["sido"] in ("24", "36"):  # 광주·전남 통합
        return "광주" in c or "전남" in c or "전라남" in c
    short = {"강원": "강원", "전북": "전북", "전라북도": "전북", "제주": "제주"}
    return short.get(a[:4], a[:2]) == short.get(c[:4], c[:2])


def sgg_close(d, b):
    """같은 시군구로 볼 수 있는가: 이름이 같거나 한쪽이 다른 쪽의 앞부분 (화성시 ↔ 화성시동탄구)."""
    x, y = norm(d["sggnm"]), b["sggnm"]
    if not x or not y:
        return True
    if x == y or x.startswith(y) or y.startswith(x):
        return True
    if d["sido"] == "23":  # 인천 2026-07 개편: 중구·동구 → 제물포구·영종구, 서구 → 서구·검단구
        return (x, y) in {("중구", "제물포구"), ("중구", "영종구"), ("동구", "제물포구"), ("서구", "검단구"), ("서구", "서해구")}
    if d["sido"] in ("24", "36"):  # 통합시: '광주광역시 동구' → '동구' 등
        return x.endswith(y) or y.endswith(x)
    return False


def main():
    year = sys.argv[1] if len(sys.argv) > 1 else latest_year()
    print(f"year {year}", file=sys.stderr)
    sidos, dongs = collect(year)
    B, assign, how = match(dongs)
    out = {}
    for code, bid in assign.items():
        d = dongs[code]
        o = out.setdefault(bid, {"emp": 0, "corp": 0, **{k: 0 for k in KEYS}})
        for k in ["emp", "corp"] + KEYS:
            o[k] += d[k]
    unmatched = [{"adm_cd": d["code"], "name": f"{d['sidonm']} {d['sggnm']} {d['dong']}", "emp": d["emp"], "corp": d["corp"]}
                 for d in dongs.values() if d["code"] not in assign]
    for b in B:
        out.setdefault(b["id"], None)  # 자료 없는 경계 동
    bname = {b["id"]: b["full"] for b in B}
    approx = [{"adm_cd": c, "name": f"{dongs[c]['sidonm']} {dongs[c]['sggnm']} {dongs[c]['dong']}", "to": assign[c], "to_name": bname[assign[c]],
               "how": h, "emp": dongs[c]["emp"]} for c, h in how.items() if h in ("code~rename", "split/merge", "manual", "promoted")]
    tot = sum(d["emp"] for d in dongs.values())
    stats = {
        "sgis_dongs": len(dongs), "matched": len(assign), "match_rate_count": round(len(assign) / len(dongs), 4),
        "emp_total": tot, "emp_matched": sum(dongs[c]["emp"] for c in assign),
        "match_rate_emp": round(sum(dongs[c]["emp"] for c in assign) / tot, 4),
        "how": dict(collections.Counter(how.values())),
        "boundary_dongs": len(B), "boundary_null": sum(1 for v in out.values() if v is None),
        "sido_total_emp": sum(num(s["tot_worker"]) for s in sidos),
        "industry_suppressed_emp_in_other": sum(d["_resid"] for d in dongs.values()),
        "api_calls": calls["n"], "api_calls_from_cache": calls["cached"],
    }
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps({
        "year": int(year), "dongs": out, "unmatched": unmatched, "approx": approx, "stats": stats,
        "groups": {**GROUPS, "other": "O,S + 산업별 비공개분"},
        "source": {"id": "sgis", "name": f"전국사업체조사 {year} (읍면동별 사업체수·종사자수, KSIC 대분류)", "org": "통계청 SGIS OpenAPI",
                   "vintage": int(year), "used_for": "일터 기준 종사자 분포"},
    }, ensure_ascii=False))
    print(json.dumps(stats, ensure_ascii=False, indent=1))
    print("unmatched:", [(u["name"], u["emp"]) for u in sorted(unmatched, key=lambda u: -u["emp"])][:40])


if __name__ == "__main__":
    main()
