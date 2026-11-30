"""City specialisations → Civ districts and titles.

A city earns a district when its workforce leans on an industry more than the country does (location quotient,
LQ = city share / national share). Manufacturing is split by KSIC 중분류 from the 광업·제조업조사 (10인 이상),
so a city can be a 자동차 도시 or 반도체 도시, not just "industrial".
"""
import kosis

MFG = {  # KSIC 중분류 → title
    "C10": "식품 도시", "C13": "섬유 도시", "C14": "의류 도시", "C17": "제지 도시", "C19": "정유 도시", "C20": "석유화학 도시",
    "C21": "바이오 도시", "C22": "고무·플라스틱 도시", "C23": "시멘트·유리 도시", "C24": "철강 도시", "C25": "금속가공 도시",
    "C26": "반도체·전자 도시", "C27": "정밀기기 도시", "C28": "전기장비 도시", "C29": "기계 도시", "C30": "자동차 도시",
    "C31": "조선 도시", "C33": "기타제조 도시",
}

# 대분류 (기업 종사자) → Civ district
DISTRICTS = [
    ("campus", "캠퍼스", ["정보통신업", "전문과학기술서비스업", "교육서비스업"], 1.25),
    ("commercial", "상업 지구", ["도매 및 소매업", "금융 및 보험업", "부동산업"], 1.15),
    ("industrial", "산업 지구", ["광업", "제조업", "전기 가스 증기 및 공기조절 공급업"], 1.3),
    ("theater", "극장가", ["예술 스포츠 및 여가관련 서비스업", "숙박 및 음식점업"], 1.3),
    ("logistics", "물류 거점", ["운수 및 창고업"], 1.6),
    ("farm", "농어촌", ["농업 임업 및 어업"], 3.0),
    ("health", "의료 지구", ["보건업 및 사회복지 서비스업"], 1.3),
]


def manufacturing(R, cities):
    """{city_id: {code: workers}} for KSIC 중분류 (2024 광업·제조업조사, 10인 이상 사업체)."""
    out, year = {}, None
    for code in MFG:
        rows = kosis.get("101", "DT_1FS1101", itmId="T02", objL2=code)
        year = rows[0]["PRD_DE"] if rows else year
        for cid, v in R.resolve(rows).items():
            out.setdefault(cid, {})[code] = v
    return out, year


def assign(out_cities, mfg, facilities_by_city):
    nat_jobs, nat_total = {}, 0.0
    for c in out_cities:
        for ind, v in c["jobs"].items():
            nat_jobs[ind] = nat_jobs.get(ind, 0) + v
        nat_total += c["jobs_total"]
    nat_mfg = {}
    for m in mfg.values():
        for k, v in m.items():
            nat_mfg[k] = nat_mfg.get(k, 0) + v
    nat_mfg_total = sum(nat_mfg.values())
    for c in out_cities:
        tot = max(c["jobs_total"], 1)
        ds = []
        for key, name, inds, thr in DISTRICTS:
            v = sum(c["jobs"].get(i, 0) for i in inds)
            nv = sum(nat_jobs.get(i, 0) for i in inds)
            lq = (v / tot) / (nv / nat_total) if nv else 0
            if lq >= thr and v >= 1000:
                ds.append({"key": key, "name": name, "lq": round(lq, 2), "share": round(v / tot, 3),
                           "why": f"{'·'.join(i.split()[0] for i in inds)} 종사자 {v / tot:.0%}, 전국의 {lq:.1f}배"})
        fac = facilities_by_city.get(c["id"], {})
        if fac.get("port"):
            ds.append({"key": "harbor", "name": "항만", "why": ", ".join(fac["port"][:3])})
        if fac.get("airport"):
            ds.append({"key": "aerodrome", "name": "비행장", "why": ", ".join(fac["airport"][:2])})
        if fac.get("university", 0) >= 3 and not any(d["key"] == "campus" for d in ds):
            ds.append({"key": "campus", "name": "캠퍼스", "why": f"대학 캠퍼스 {fac['university']}곳"})
        if c.get("wonders"):
            ds.append({"key": "heritage", "name": "유산 지구", "why": ", ".join(c["wonders"])})
        c["districts_civ"] = sorted(ds, key=lambda d: -d.get("lq", 0))

        # a title from the dominant manufacturing branch
        m = mfg.get(c["id"], {})
        title = None
        if m:
            # biggest branch among the strongly over-represented ones
            cands = [k for k in m if nat_mfg.get(k) and (m[k] / tot) / (nat_mfg[k] / nat_total) >= 2] or list(m)
            best = max(cands, key=lambda k: m[k])
            share = m[best] / tot
            lq = share / (nat_mfg[best] / nat_total)
            if lq >= 2 and m[best] >= 2000 and share >= 0.05:
                title = {"name": MFG[best], "why": f"{MFG[best][:-3]} 제조 종사자 {m[best]:,.0f}명, 일자리의 {share:.0%} (전국의 {lq:.1f}배)"}
        c["mfg"] = {k: round(v) for k, v in sorted(m.items(), key=lambda kv: -kv[1]) if v >= 100}
        if not title and ds:
            d = ds[0]
            if d["key"] == "campus" and d.get("lq", 0) >= 1.6:
                title = {"name": "지식 도시", "why": d["why"]}
            elif d["key"] == "theater" and d.get("lq", 0) >= 1.6:
                title = {"name": "관광 도시", "why": d["why"]}
            elif d["key"] == "farm":
                title = {"name": "곡창", "why": d["why"]}
        c["title"] = title
    return nat_mfg_total
