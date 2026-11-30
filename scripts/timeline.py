"""Yearly series per city for the timeline slider → web/data/timeline.json.

- 주민등록인구 1세별 (KOSIS DT_1B04006, 2008~): population, median age, 65+ share, 지방소멸위험지수 — December of
  each year, and the latest month for the current year.
- GRDP 시군구 (DT_1C65_03E, 당해년가격) — 2015~
- 산업별 종사자 (DT_6BD1135, 기업생멸행정통계) — 2016~
- 경지면적 (DT_1EB002) — 2006~
Cities are today's boundaries; older units are folded in by resolve.py (청원군 → 청주시 etc.).
"""
import json, pathlib, sys
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import kosis  # noqa: E402
from resolve import Resolver  # noqa: E402

JOB_GROUPS = {
    "production": ["광업", "제조업", "전기 가스 증기 및 공기조절 공급업", "수도 하수 및 폐기물처리 원료재생업", "건설업"],
    "science": ["정보통신업", "전문과학기술서비스업", "교육서비스업"],
    "culture": ["예술 스포츠 및 여가관련 서비스업", "숙박 및 음식점업"],
}


def age_of(code, name):
    if code == "000":
        return None
    return 100 if "이상" in name else int(name.replace("세", ""))


def main():
    adm = json.loads((ROOT / "build" / "admin.json").read_text())
    cities = adm["cities"]
    ids = [c["id"] for c in cities]
    R = Resolver(cities)
    latest = kosis.get("101", "DT_1B04006", prdSe="M", objL1="00", objL2="000", itmId="T2")[0]["PRD_DE"]
    years = list(range(2008, int(latest[:4]) + 1))
    prov_of = {c["id"]: c["province"] for c in cities}
    pids = ["p" + p for p in sorted(adm["provinces"])]  # province series use ids like "p11"
    S = {k: {c: [None] * len(years) for c in ids + pids} for k in
         ["pop", "median_age", "old_share", "extinction", "grdp", "production", "science", "culture", "jobs", "food"]}

    # ---- population and age ----
    for yi, y in enumerate(years):
        prd = latest if y == int(latest[:4]) else f"{y}12"
        try:
            tot_rows = kosis.get("101", "DT_1B04006", prdSe="M", itmId="T2", objL2="ALL", startPrdDe=prd, endPrdDe=prd, newEstPrdCnt="")
            fem_rows = kosis.get("101", "DT_1B04006", prdSe="M", itmId="T4", objL2="ALL", startPrdDe=prd, endPrdDe=prd, newEstPrdCnt="")
        except RuntimeError as e:
            print("  skip", prd, e)
            continue
        ages = sorted({(r["C2"], r["C2_NM"]) for r in tot_rows}, key=lambda x: x[0])
        by_age = {}
        for r in tot_rows:
            by_age.setdefault(r["C2"], []).append(r)
        fby_age = {}
        for r in fem_rows:
            fby_age.setdefault(r["C2"], []).append(r)
        tot = R.resolve(by_age["000"])
        hist = {c: np.zeros(101) for c in ids}
        women = {c: 0.0 for c in ids}
        for code, name in ages:
            a = age_of(code, name)
            if a is None:
                continue
            for cid, v in R.resolve(by_age[code]).items():
                hist[cid][a] += v
            if 20 <= a <= 39:
                for cid, v in R.resolve(fby_age.get(code, [])).items():
                    women[cid] += v
        for pid in pids:  # provinces: add up their cities' age pyramids
            members = [c for c in ids if "p" + prov_of[c] == pid]
            hist[pid] = np.sum([hist[c] for c in members], axis=0)
            women[pid] = sum(women[c] for c in members)
            tot[pid] = sum(tot.get(c, 0) for c in members)
        for cid in ids + pids:
            h = hist[cid]
            t = h.sum()
            if not t or not tot.get(cid):
                continue
            cum = np.cumsum(h)
            k = int(np.argmax(cum >= t / 2))
            prev = cum[k - 1] if k else 0
            med = k + (t / 2 - prev) / h[k] if h[k] else k
            S["pop"][cid][yi] = round(tot[cid])
            S["median_age"][cid][yi] = round(float(med), 1)
            S["old_share"][cid][yi] = round(float(h[65:].sum() / t), 4)
            S["extinction"][cid][yi] = round(float(women[cid] / h[65:].sum()), 3) if h[65:].sum() else None
        print(f"  {prd}: missing {[c['name'] for c in cities if not S['pop'][c['id']][yi]]}", end=" ")
        print(f"  {prd}: {sum(1 for c in ids if S['pop'][c][yi])} cities, pop {sum(S['pop'][c][yi] or 0 for c in ids):,.0f}")

    # ---- GRDP ----
    rows = kosis.get("101", "DT_1C65_03E", newEstPrdCnt=12)
    for y in sorted({r["PRD_DE"] for r in rows}):
        if int(y) not in years:
            continue
        v = R.resolve([r for r in rows if r["PRD_DE"] == y and r["ITM_NM"] == "당해년가격"])
        for cid, x in v.items():
            S["grdp"][cid][years.index(int(y))] = round(x / 100)  # 억원
    # 세종 from the 시도 table
    sj = [r for r in kosis.get("101", "DT_1C91", objL2="ALL", newEstPrdCnt=12)
          if "세종" in r["C1_NM"] and r["C2_NM"] == "지역내총생산(시장가격)" and r["ITM_NM"] == "명목"]
    for r in sj:
        if int(r["PRD_DE"]) in years:
            S["grdp"]["36110"][years.index(int(r["PRD_DE"]))] = round(float(r["DT"]) / 100)

    # ---- jobs by industry ----
    rows = []
    for y in years:
        try:
            rows += [r for r in kosis.get("101", "DT_6BD1135", objL2="ALL", startPrdDe=str(y), endPrdDe=str(y), newEstPrdCnt="") if r["ITM_NM"] == "활동"]
        except RuntimeError:
            pass
    for y in sorted({r["PRD_DE"] for r in rows}):
        if int(y) not in years:
            continue
        yi = years.index(int(y))
        yr = [r for r in rows if r["PRD_DE"] == y]
        by_ind = {}
        for r in yr:
            by_ind.setdefault(r["C2_NM"], []).append(r)
        res = {ind: R.resolve(rs, value=lambda r: float(r["DT"]) * 1000) for ind, rs in by_ind.items()}
        for cid in ids:
            S["jobs"][cid][yi] = round(res.get("전체", {}).get(cid, 0)) or None
            for grp, inds in JOB_GROUPS.items():
                S[grp][cid][yi] = round(sum(res.get(i, {}).get(cid, 0) for i in inds))

    # ---- farmland ----
    rows = [r for r in kosis.get("101", "DT_1EB002", newEstPrdCnt=20) if r["ITM_NM"] == "경지면적: 계"]
    for y in sorted({r["PRD_DE"] for r in rows}):
        if int(y) not in years:
            continue
        for cid, x in R.resolve([r for r in rows if r["PRD_DE"] == y]).items():
            S["food"][cid][years.index(int(y))] = round(x)

    # additive series for provinces
    for key in ("grdp", "production", "science", "culture", "jobs", "food"):
        for pid in pids:
            members = [c for c in ids if "p" + prov_of[c] == pid]
            for yi in range(len(years)):
                vals = [S[key][c][yi] for c in members if S[key][c][yi] is not None]
                S[key][pid][yi] = round(sum(vals)) if len(vals) >= 0.8 * len(members) else None

    avail = {k: [y for yi, y in enumerate(years) if sum(1 for c in ids if S[k][c][yi] is not None) > len(ids) * 0.8] for k in S}
    out = {"years": years, "latest_month": latest, "available": avail, "series": S,
           "notes": {"pop": f"주민등록인구, 각 연도 12월 (마지막 해는 {latest[:4]}년 {int(latest[4:])}월)",
                     "boundaries": "도시 경계는 현재 기준. 청원군·연기군 등 옛 단위는 지금 도시에 합쳤다."}}
    (ROOT / "web" / "data" / "timeline.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    print("available:", {k: (v[0], v[-1], len(v)) if v else None for k, v in avail.items()})
    if R.unmatched:
        print("unmatched:", sorted(set(R.unmatched))[:30])


if __name__ == "__main__":
    main()
