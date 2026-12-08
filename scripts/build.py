"""Step 3: join everything onto the hex grid and write the web data files (web/data/*.json).

Inputs: build/grid.json, build/dem.json, build/overlap.json, build/admin.json (from grid.py and dem.py) and KOSIS.
"""
import json, math, pathlib, sys
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import kosis  # noqa: E402
from resolve import Resolver  # noqa: E402
import layers  # noqa: E402
import specialize  # noqa: E402

OUT = ROOT / "web" / "data"
OUT.mkdir(parents=True, exist_ok=True)

AGE_CODES = [str(c) for c in range(5, 106, 5)]  # 0-4 ... 100+
TERRAINS = ["ocean", "coast", "grassland", "plains", "hills", "mountain"]
FEATURES = ["none", "forest", "snow"]

# KSIC 대분류 → Civ yields
JOB_GROUPS = {
    "food": ["농업 임업 및 어업"],
    "production": ["광업", "제조업", "전기 가스 증기 및 공기조절 공급업", "수도 하수 및 폐기물처리 원료재생업", "건설업"],
    "gold": ["도매 및 소매업", "운수 및 창고업", "금융 및 보험업", "부동산업", "사업시설관리 사업지원 및 임대 서비스업"],
    "science": ["정보통신업", "전문과학기술서비스업", "교육서비스업"],
    "culture": ["예술 스포츠 및 여가관련 서비스업", "숙박 및 음식점업"],
    "health": ["보건업 및 사회복지 서비스업"],
}


def neighbours(i, cols, rows):
    r, c = divmod(i, cols)
    if r & 1:
        d = [(0, -1), (0, 1), (-1, 0), (-1, 1), (1, 0), (1, 1)]
    else:
        d = [(0, -1), (0, 1), (-1, -1), (-1, 0), (1, -1), (1, 0)]
    for dr, dc in d:
        rr, cc = r + dr, c + dc
        if 0 <= rr < rows and 0 <= cc < cols:
            yield rr * cols + cc


def median_from_bins(hist):
    """hist over 5-year bins (21 bins, last is 100+). Linear interpolation inside the median bin."""
    tot = hist.sum(-1, keepdims=True)
    cum = np.cumsum(hist, -1)
    half = tot / 2
    k = np.argmax(cum >= half, -1)
    prev = np.take_along_axis(cum, np.maximum(k - 1, 0)[..., None], -1)[..., 0]
    prev = np.where(k == 0, 0, prev)
    inbin = np.take_along_axis(hist, k[..., None], -1)[..., 0]
    with np.errstate(all="ignore"):
        med = 5 * k + 5 * (half[..., 0] - prev) / inbin
    return np.where(tot[..., 0] > 0, med, np.nan)


def main():
    g = json.loads((ROOT / "build" / "grid.json").read_text())
    dem = json.loads((ROOT / "build" / "dem.json").read_text())
    ov = json.loads((ROOT / "build" / "overlap.json").read_text())
    adm = json.loads((ROOT / "build" / "admin.json").read_text())
    cols, rows = g["cols"], g["rows"]
    n = cols * rows
    owner = np.array(g["owner"])
    pop = np.array(g["pop"], dtype=float)
    land = owner >= 0
    hex_km2 = g["hex_area_km2"]
    cities = adm["cities"]
    city_ids = g["city_ids"]
    cidx = {c: i for i, c in enumerate(city_ids)}
    prov_ids = sorted(adm["provinces"])
    pidx = {p: i for i, p in enumerate(prov_ids)}

    # ---- elevation ------------------------------------------------------------------------------------------------
    emean, emax, estd = np.zeros(n), np.zeros(n), np.zeros(n)
    di = np.array(dem["idx"])
    emean[di], emax[di], estd[di] = dem["mean"], dem["max"], dem["std"]

    # ---- 행정동 age structure → hexes and cities ---------------------------------------------------------------------
    dongs = ov["dongs"]
    dcode = {d["code"]: k for k, d in enumerate(dongs)}
    for kc, ac in ov.get("alias", {}).items():  # 출장소 and split dongs map onto a boundary dong
        if ac in dcode:
            dcode[kc] = dcode[ac]
    age = np.zeros((len(dongs), len(AGE_CODES)))
    for j, code in enumerate(AGE_CODES):
        for r in kosis.get("101", "DT_1B04005N", prdSe="M", itmId="T2", objL2=code):
            k = dcode.get(r["C1"])
            if k is not None:
                age[k, j] += float(r["DT"])
    oh, od, of = np.array(ov["hex"]), np.array(ov["dong"]), np.array(ov["frac"])
    # Dasymetric refinement: inside each 행정동, people go where the 2024 SGIS 1 km grid says people are
    # (scripts/gridpop.py), not evenly over its area. 행정동 totals stay the 주민등록 figures.
    gp_f = ROOT / "build" / "gridpop.json"
    gp = json.loads(gp_f.read_text()) if gp_f.exists() else None

    def hexvec(d):
        v = np.zeros(n)
        for k, x in d.items():
            v[int(k)] = x
        return v

    def dasy(weight_hex):
        """share of each 행정동 that falls in each overlapping hex, weighted by a per-hex density proxy"""
        w = of * (weight_hex[oh] + 1e-9)
        tot = np.zeros(len(dongs))
        np.add.at(tot, od, w)
        area_tot = np.zeros(len(dongs))
        np.add.at(area_tot, od, of)
        return np.where(tot[od] > 1e-6, w / np.maximum(tot[od], 1e-12), of / np.maximum(area_tot[od], 1e-12))
    grid_pop = hexvec(gp["pop"]) if gp else None
    grid_emp = hexvec(gp["employees"]) if gp and "employees" in gp else None
    urban_class = hexvec(gp["urban_class"]).astype(int) if gp and "urban_class" in gp else np.zeros(n, int)
    if gp:
        of_area = of
        of = dasy(grid_pop)
        dpop = np.array([d["pop"] for d in dongs])
        pop = np.zeros(n)
        np.add.at(pop, oh, dpop[od] * of)
        # people assigned to a water hex move to the nearest land hex of the overlap set (rare)
        stray = (~land) & (pop > 0)
        print(f"  dasymetric population: {pop[land].sum():,.0f} on land, {pop[stray].sum():,.0f} on water hexes dropped")
        pop[~land] = 0
    # Each city's hexes hold exactly its 주민등록 population. A 행정동 along a city border overlaps hexes that belong to
    # the neighbour (a hex goes to the city that covers most of it), so without this its people were counted on the
    # other side: 서울 중구's hexes summed to +68 % of its population, 성동구's to −37 %. The pattern inside the city
    # (dasymetric) stays; a city whose hexes got nobody gets its people spread evenly.
    for c in cities:
        cells = np.array(c["cells"])
        cells = cells[land[cells]]  # (a city's cells are its land hexes; never put people on water)
        got = pop[cells].sum()
        pop[cells] = pop[cells] * (c["population"] / got) if got > 0 else c["population"] / len(cells)
    hex_age = np.zeros((n, len(AGE_CODES)))
    np.add.at(hex_age, oh, age[od] * of[:, None])
    hex_median = median_from_bins(hex_age)
    with np.errstate(all="ignore"):
        hex_old = hex_age[:, 13:].sum(1) / hex_age.sum(1)  # 65+
        hex_young = hex_age[:, :3].sum(1) / hex_age.sum(1)  # 0-14
    city_age = np.zeros((len(city_ids), len(AGE_CODES)))
    for k, d in enumerate(dongs):
        city_age[cidx[d["city"]]] += age[k]
    # 지방소멸위험지수 = 20~39세 여성 / 65세 이상 (한국고용정보원 정의)
    women = np.zeros(len(dongs))
    for code in ("25", "30", "35", "40"):
        for r in kosis.get("101", "DT_1B04005N", prdSe="M", itmId="T4", objL2=code):
            k = dcode.get(r["C1"])
            if k is not None:
                women[k] += float(r["DT"])
    hex_women = np.zeros(n)
    np.add.at(hex_women, oh, women[od] * of)
    with np.errstate(all="ignore"):
        hex_risk = hex_women / hex_age[:, 13:].sum(1)
    city_women = np.zeros(len(city_ids))
    for k, d in enumerate(dongs):
        city_women[cidx[d["city"]]] += women[k]

    # ---- terrain ----------------------------------------------------------------------------------------------------
    terrain = np.zeros(n, dtype=int)
    feature = np.zeros(n, dtype=int)
    density = np.where(land, pop / hex_km2, 0)
    for i in range(n):
        if not land[i]:
            terrain[i] = 1 if any(land[j] for j in neighbours(i, cols, rows)) else 0
            continue
        m, mx, sd = emean[i], emax[i], estd[i]
        if m >= 650 or (mx >= 1000 and sd >= 70):
            t = 5
        elif sd >= 22 or m >= 200:
            t = 4
        elif m < 40:
            t = 2
        else:
            t = 3
        terrain[i] = t
        if t >= 4 and density[i] < 300:
            feature[i] = 1
        if mx >= 1500:
            feature[i] = 2
    # widen the coastal shelf one more ring so coasts read as light water
    coast2 = [i for i in range(n) if terrain[i] == 0 and any(terrain[j] == 1 and land[j] == 0 for j in neighbours(i, cols, rows))
              and any(land[k] for j in neighbours(i, cols, rows) for k in neighbours(j, cols, rows))]
    for i in coast2:
        terrain[i] = 1

    # ---- city statistics (KOSIS) -----------------------------------------------------------------------------------
    R = Resolver(cities)
    jobs_rows = [r for r in kosis.get("101", "DT_6BD1135", objL2="ALL") if r["ITM_NM"] == "활동"]
    jobs_year = jobs_rows[0]["PRD_DE"]
    by_ind = {}
    for r in jobs_rows:
        by_ind.setdefault(r["C2_NM"], []).append(r)
    jobs = {ind: R.resolve(rs, value=lambda r: float(r["DT"]) * 1000) for ind, rs in by_ind.items()}

    farm_rows = kosis.get("101", "DT_1EB002")
    farm_year = farm_rows[0]["PRD_DE"]
    farm_items = {}
    for r in farm_rows:
        farm_items.setdefault(r["ITM_NM"], []).append(r)
    farm_total = R.resolve(farm_items["경지면적: 계"])
    farm_paddy = R.resolve(farm_items["논"])
    if R.unmatched:
        print("unmatched names:", sorted(set(R.unmatched))[:20])

    # GRDP (시군구, 백만원): 당해년가격 for gold, 2020년 기준년가격 for real growth
    grdp_rows = kosis.get("101", "DT_1C65_03E", newEstPrdCnt=6)
    grdp_year = max(r["PRD_DE"] for r in grdp_rows)
    first_year = min(r["PRD_DE"] for r in grdp_rows)
    def grdp(item, year):
        return R.resolve([r for r in grdp_rows if r["ITM_NM"] == item and r["PRD_DE"] == year])
    grdp_now = grdp("당해년가격", grdp_year)
    years = sorted({r["PRD_DE"] for r in grdp_rows})
    real = {yr: grdp("2020년 기준년가격", yr) for yr in years}
    if "36110" not in grdp_now:  # 세종 has no 시군구 row; take it from the 시도 table (DT_1C91)
        sj = [r for r in kosis.get("101", "DT_1C91", objL2="ALL", newEstPrdCnt=6)
              if "세종" in r["C1_NM"] and r["C2_NM"] == "지역내총생산(시장가격)"]
        val = {(r["ITM_NM"], r["PRD_DE"]): float(r["DT"]) for r in sj}
        if ("명목", grdp_year) in val:
            grdp_now["36110"] = val[("명목", grdp_year)]
        for yr in years:
            if ("실질", yr) in val:
                real[yr]["36110"] = val[("실질", yr)]

    # 주민등록인구 10년 변화 (시군구)
    pm = g["pop_month"]
    then_m = f"{int(pm[:4]) - 10}{pm[4:]}"
    trend_rows = kosis.get("101", "DT_1B040A3", prdSe="M", itmId="T20", startPrdDe=then_m, endPrdDe=then_m, newEstPrdCnt="")
    pop_then = R.resolve(trend_rows)

    # ---- workplace-based jobs per hex (SGIS 읍면동 사업체 종사자, scripts/sgis_jobs.py) ------------------------------
    sj_f = ROOT / "build" / "sgis_dong.json"
    GROUPS = ["production", "gold", "science", "culture", "health", "food", "other"]
    hex_jobs = None
    sgis_year = None
    if sj_f.exists():
        sj = json.loads(sj_f.read_text())
        sgis_year = sj["year"]
        dj = np.zeros((len(dongs), len(GROUPS)))
        for code, v in sj["dongs"].items():
            k = dcode.get(code)
            if k is not None and v:
                dj[k] = [v.get(gname) or 0 for gname in GROUPS]
        wshare = dasy(grid_emp) if grid_emp is not None else (of_area if gp else of)
        hex_jobs = np.zeros((n, len(GROUPS)))
        np.add.at(hex_jobs, oh, dj[od] * wshare[:, None])
        hex_jobs[~land] = 0
        print(f"  workplace jobs on hexes: {hex_jobs.sum():,.0f} ({sgis_year})")

    # ---- yields -----------------------------------------------------------------------------------------------------
    flat_w = np.where(land & (terrain <= 3), 1.0, np.where(land & (terrain == 4), 0.35, 0.0))
    flat_w = flat_w * np.clip(1 - density / 8000, 0.05, 1)  # towns are not fields
    hex_y = {k: np.zeros(n) for k in ["food", "production", "gold", "science", "culture"]}
    out_cities = []
    nat = {k: 0.0 for k in ["population", "food", "production", "gold", "science", "culture", "health", "farmland_ha", "jobs"]}
    for c in cities:
        k = cidx[c["id"]]
        cells = np.array(c["cells"])
        pw = pop[cells] / max(pop[cells].sum(), 1)

        def jw(grp):  # where the city's jobs of this kind are; falls back to where its people live
            if hex_jobs is None:
                return pw
            v = hex_jobs[cells].sum(1) if grp == "gold" else hex_jobs[cells, GROUPS.index(grp)]
            return v / v.sum() if v.sum() > 0 else pw
        fw = flat_w[cells] / max(flat_w[cells].sum(), 1e-9)
        cj = {ind: jobs[ind].get(c["id"], 0.0) for ind in jobs}
        y = {grp: sum(cj.get(ind, 0) for ind in inds) for grp, inds in JOB_GROUPS.items()}
        fa = farm_total.get(c["id"], 0.0)
        y["food"] = fa  # 경지면적(ha) is the food yield; farm jobs shown alongside
        y["commerce_jobs"] = y.pop("gold")
        y["gold"] = grdp_now.get(c["id"], 0.0) / 100  # 억원
        y0 = next((yr for yr in years if real[yr].get(c["id"])), None)
        growth = None
        if y0 and y0 < grdp_year and real[grdp_year].get(c["id"]):
            growth = (real[grdp_year][c["id"]] / real[y0][c["id"]]) ** (1 / (int(grdp_year) - int(y0))) - 1
        hex_y["food"][cells] += fa * fw
        for grp in ["production", "gold", "science", "culture"]:
            hex_y[grp][cells] += y[grp] * jw(grp)
        ah = city_age[k]
        med = float(median_from_bins(ah[None])[0])
        tot = ah.sum()
        out_cities.append({
            "id": c["id"], "name": f"{c['metro']} {c['name']}" if c.get("metro") else c["name"], "short": c["name"],
            "metro": c.get("metro"), "province": c["province"], "centre": c["centre"], "cells": c["cells"],
            "population": round(c["population"]), "area_km2": round(c["area_km2"], 1),
            "density": round(c["population"] / max(c["area_km2"], 0.01), 1),
            "median_age": round(med, 1), "old_share": round(float(ah[13:].sum() / tot), 4) if tot else None,
            "young_share": round(float(ah[:3].sum() / tot), 4) if tot else None,
            "age_hist": [int(x) for x in ah],
            "extinction_risk": round(float(city_women[k] / ah[13:].sum()), 3) if ah[13:].sum() else None,
            "pop_change_10y": round(c["population"] / pop_then[c["id"]] - 1, 4) if pop_then.get(c["id"]) else None,
            "jobs": {ind: round(v) for ind, v in cj.items() if ind != "전체"},
            "jobs_total": round(cj.get("전체", 0)),
            "workers_here": round(float(hex_jobs[cells].sum())) if hex_jobs is not None else None,
            "farmland_ha": round(fa), "grdp_eok": round(y["gold"]), "grdp_per_capita_manwon": round(y["gold"] * 1e4 / max(c["population"], 1)),
            "growth": round(growth, 4) if growth is not None else None, "growth_from": y0 if growth is not None else None, "paddy_ha": round(farm_paddy.get(c["id"], 0.0)),
            "yields": {k2: round(v) for k2, v in y.items()},
            "districts": [{"name": d["name"], "population": round(d["population"]), "area_km2": round(d["area_km2"], 1)} for d in c["districts"]],
        })
        nat["population"] += c["population"]
        nat["farmland_ha"] += fa
        nat["jobs"] += cj.get("전체", 0)
        for k2 in ["food", "production", "gold", "science", "culture", "health"]:
            nat[k2] += y[k2]

    # ---- layers: wonders, heritage, rivers, parks, facilities, faith -----------------------------------------------
    L, lc = layers.build(g)
    city_of = {i: cities[o]["id"] for i, o in enumerate(owner) if o >= 0}
    oc = {c["id"]: c for c in out_cities}
    for c in out_cities:
        c.update({"wonders": [], "heritage": {}, "universities": [], "power": [], "airports": [], "ports": [], "stations": [],
                  "parks": [], "faith": {"christian": 0, "buddhist": 0}})
    for wd in L["wonders"]:
        oc[city_of[wd["cell"]]]["wonders"].append(wd["name"])
    for h in L["sites"]:
        if h["cell"] not in city_of:  # an island too small for a land hex
            continue
        c = oc[city_of[h["cell"]]]
        c["heritage"][h["kind"]] = c["heritage"].get(h["kind"], 0) + 1
    key = {"university": "universities", "power": "power", "airport": "airports", "port": "ports", "station": "stations"}
    for f in L["facilities"]:
        c = oc[city_of[f["cell"]]]
        c[key[f["kind"]]].append({k: v for k, v in f.items() if k not in ("kind", "cell")})
    for pk in L["parks"]:
        cs = sorted({city_of[i] for i in pk["cells"]})
        pk["cities"] = cs
        for cid in cs:
            oc[cid]["parks"].append(pk["name"])
    for rel in ("christian", "buddhist"):
        for i in np.where(lc[rel] > 0)[0]:
            oc[city_of[i]]["faith"][rel] += int(lc[rel][i])
    for c in out_cities:
        c["heritage_total"] = int(sum(lc["heritage"][c["cells"]]))
        c["power_mw"] = sum(p["mw"] for p in c["power"])
    pv_f = ROOT / "build" / "park_visitors.json"
    if pv_f.exists():
        pv = json.loads(pv_f.read_text())
        for pk in L["parks"]:
            short = pk["name"].replace(" 국립공원", "").replace("해상", "해상").strip()
            v = pv.get(short) or pv.get(short.replace("해안", "해안"))
            if short == "한려해상" and "오동도" in pv:
                v = (v or 0) + pv["오동도"]  # 오동도 is part of 한려해상 but counted apart
            pk["visitors"] = v
    (OUT / "layers.json").write_text(json.dumps(L, ensure_ascii=False, separators=(",", ":")))

    # ---- specialisations → districts and titles ---------------------------------------------------------------------
    mfg, mfg_year = specialize.manufacturing(R, cities)
    fac_by_city = {}
    for f in L["facilities"]:
        d = fac_by_city.setdefault(city_of[f["cell"]], {})
        if f["kind"] in ("port", "airport"):
            d.setdefault(f["kind"], []).append(f["name"])
        elif f["kind"] == "university":
            d["university"] = d.get("university", 0) + 1
    specialize.assign(out_cities, mfg, fac_by_city)

    # ---- extra city metrics (scripts/extra.py: income, land use, education, disasters, housing) --------------------
    extra_sources = []
    for extra_f in sorted((ROOT / "build").glob("extra*_city.json")):  # extra.py, extra2.py, …
        extra = json.loads(extra_f.read_text())
        for c in out_cities:
            c.update(extra.get(c["id"], {}))
        es = extra_f.with_name(extra_f.name.replace("_city", "_sources"))
        extra_sources += json.loads(es.read_text()) if es.exists() else []

    # ranks
    for key in ["population", "density", "median_age", "jobs_total", "farmland_ha", "heritage_total", "power_mw", "grdp_per_capita_manwon", "growth",
                "pop_change_10y", "extinction_risk", "wage_avg_manwon", "apt_price_per_m2_manwon", "degree_share"]:
        order = sorted(out_cities, key=lambda c: -(c.get(key) or 0))
        for r_, c in enumerate(order, 1):
            c.setdefault("ranks", {})[key] = r_
    for key in ["food", "production", "gold", "science", "culture"]:
        order = sorted(out_cities, key=lambda c: -c["yields"][key])
        for r_, c in enumerate(order, 1):
            c["ranks"][key] = r_

    # ---- provinces --------------------------------------------------------------------------------------------------
    provinces = []
    for p in prov_ids:
        pc = [c for c in out_cities if c["province"] == p]
        provinces.append({**adm["provinces"][p], "cities": [c["id"] for c in pc],
                          "population": sum(c["population"] for c in pc),
                          "area_km2": round(sum(c["area_km2"] for c in pc), 1),
                          "yields": {k2: sum(c["yields"][k2] for c in pc) for k2 in ["food", "production", "gold", "science", "culture", "health"]},
                          "capital": max(pc, key=lambda c: c["population"])["id"]})

    # Province-level value of every numeric city field, so lenses can compare 시도 with 시도 (서울 vs 충청).
    # Counts are summed; rates are rebuilt from their parts where the parts exist, otherwise population-weighted.
    ADDITIVE = {"population", "area_km2", "jobs_total", "workers_here", "farmland_ha", "paddy_ha", "grdp_eok", "heritage_total",
                "power_mw", "births", "apt_trades", "wage_workers", "disaster_damage_eokwon", "disaster_events", "land_area_km2"}
    WEIGHT = {"wage_avg_manwon": "wage_workers", "apt_price_per_m2_manwon": "apt_trades", "growth": "grdp_eok",
              "land_forest": "land_area_km2", "land_farm": "land_area_km2", "land_urban": "land_area_km2"}
    num_keys = sorted({k2 for c in out_cities for k2, v in c.items() if isinstance(v, (int, float)) and not isinstance(v, bool)} - {"centre"})
    agg_method = {}
    for pr in provinces:
        pc = [c for c in out_cities if c["province"] == pr["id"]]
        agg = {}
        for k2 in num_keys:
            vals = [(c[k2], c) for c in pc if c.get(k2) is not None]
            if not vals:
                continue
            if k2 in ADDITIVE:
                agg[k2] = round(sum(v for v, _ in vals), 2)
                agg_method[k2] = "sum"
            else:
                wk = WEIGHT.get(k2, "population")
                wsum = sum((c.get(wk) or 0) for _, c in vals)
                if wsum > 0:
                    agg[k2] = round(sum(v * (c.get(wk) or 0) for v, c in vals) / wsum, 4)
                    agg_method[k2] = f"mean weighted by {wk}"
        ah = np.sum([c["age_hist"] for c in pc], axis=0)
        old = sum(c["old_share"] * c["population"] for c in pc)
        agg.update({
            "density": round(agg["population"] / agg["area_km2"], 1),
            "grdp_per_capita_manwon": round(agg["grdp_eok"] * 1e4 / agg["population"]),
            "median_age": round(float(median_from_bins(ah[None])[0]), 1),
            "old_share": round(float(ah[13:].sum() / ah.sum()), 4), "young_share": round(float(ah[:3].sum() / ah.sum()), 4),
            # risk = women 20–39 ÷ 65+, so weight each city's index by its 65+ population
            "extinction_risk": round(sum((c["extinction_risk"] or 0) * c["old_share"] * c["population"] for c in pc) / old, 3),
            # change = now ÷ then − 1, so rebuild "then" per city
            "pop_change_10y": round(agg["population"] / sum(c["population"] / (1 + c["pop_change_10y"]) for c in pc if c.get("pop_change_10y") is not None) - 1, 4),
        })
        if all(c.get("tfr") and c.get("births") for c in pc):
            agg["tfr"] = round(sum(c["births"] for c in pc) / sum(c["births"] / c["tfr"] for c in pc), 3)
        if agg.get("workers_here"):
            agg["pir_years"] = round(agg["apt_price_per_m2_manwon"] * 84 / agg["wage_avg_manwon"], 1) if agg.get("apt_price_per_m2_manwon") and agg.get("wage_avg_manwon") else None
        pr["agg"] = agg
        pr["age_hist"] = [int(x) for x in ah]
        pr["jobs"] = {}
        for c in pc:
            for ind, v in c["jobs"].items():
                pr["jobs"][ind] = pr["jobs"].get(ind, 0) + v
        # label position: the land hex nearest the population-weighted centre of the province
        cells_p = np.concatenate([np.array(c["cells"]) for c in pc])
        wts = pop[cells_p] + 1
        px = (np.sqrt(3) * ((cells_p % cols) + 0.5 * ((cells_p // cols) & 1)) * wts).sum() / wts.sum()
        py = (1.5 * (cells_p // cols) * wts).sum() / wts.sum()
        d2 = (np.sqrt(3) * ((cells_p % cols) + 0.5 * ((cells_p // cols) & 1)) - px) ** 2 + (1.5 * (cells_p // cols) - py) ** 2
        pr["centre"] = int(cells_p[np.argmin(d2)])
    for k2 in ("density", "grdp_per_capita_manwon", "median_age", "old_share", "young_share", "extinction_risk", "pop_change_10y", "tfr", "pir_years"):
        agg_method[k2] = "rebuilt from parts"
    (OUT / "agg_methods.json").write_text(json.dumps(agg_method, ensure_ascii=False))

    # 한국은행 ECOS 시도 지표 (scripts/ecos_regions.py) → province treasuries
    ecos_f = ROOT / "build" / "ecos_province.json"
    ecos_sources = []
    if ecos_f.exists():
        ej = json.loads(ecos_f.read_text())
        for pr in provinces:
            pr["treasury"] = ej["provinces"].get(pr["id"], {})
        ecos_sources = ej.get("sources", [])

    # ---- world.json -------------------------------------------------------------------------------------------------
    def q(a, nd=1):
        return [None if (isinstance(v, float) and math.isnan(v)) else round(float(v), nd) for v in a]

    owner_prov = np.array([pidx[cities[o]["province"]] if o >= 0 else -1 for o in owner])
    world = {
        "version": 1, "R": g["R"], "cols": cols, "rows": rows, "hex_km2": round(hex_km2, 3),
        "terrains": TERRAINS, "features": FEATURES,
        "terrain": terrain.tolist(), "feature": feature.tolist(),
        "owner": owner.tolist(), "province": owner_prov.tolist(),
        "elev": q(np.where(land, emean, 0), 0), "elev_max": q(np.where(land, emax, 0), 0), "relief": q(np.where(land, estd, 0), 0),
        "pop": q(pop, 0),
        "jobs": q(hex_jobs.sum(1), 0) if hex_jobs is not None else [0] * n,
        "urban_class": urban_class.tolist(),
        "median_age": q(np.where(land & (pop > 30), hex_median, np.nan)),
        "old_share": q(np.where(land & (pop > 30), hex_old, np.nan), 3),
        "young_share": q(np.where(land & (pop > 30), hex_young, np.nan), 3),
        "extinction_risk": q(np.where(land & (pop > 30), hex_risk, np.nan), 3),
        "yields": {k2: q(v, 1) for k2, v in hex_y.items()},
        **{k: v.tolist() for k, v in lc.items()},
    }
    # climate: inverse-distance interpolation of 기상청 station normals onto land hexes
    cl_f = ROOT / "build" / "climate_stations.json"
    if cl_f.exists():
        st = [x for x in json.loads(cl_f.read_text()) if x.get("temp_c") is not None]
        sx, sy = layers.Grid(g).world([x["lon"] for x in st], [x["lat"] for x in st])
        hx = np.array([math.sqrt(3) * ((i % cols) + 0.5 * ((i // cols) & 1)) for i in range(n)])
        hy = np.array([1.5 * (i // cols) for i in range(n)])
        d2 = (hx[:, None] - sx[None, :]) ** 2 + (hy[:, None] - sy[None, :]) ** 2 + 1.0
        wgt = 1 / d2 ** 1.5
        near = np.argsort(d2, 1)[:, 6:]  # 6 nearest stations only
        np.put_along_axis(wgt, near, 0, 1)
        wgt /= wgt.sum(1, keepdims=True)
        temp = wgt @ np.array([x["temp_c"] for x in st])
        prec = wgt @ np.array([x["precip_mm"] or np.nan for x in st])
        # lapse rate: stations sit low; correct by hex elevation vs a 50 m station baseline
        temp = temp - 0.0065 * np.maximum(emean - 50, 0)
        world["temp"] = q(np.where(land, temp, np.nan), 1)
        world["precip"] = q(np.where(land, prec, np.nan), 0)
        world["climate_note"] = f"기상청 종관기상관측 {len(st)}개 지점의 2016~2025 평균을 칸으로 보간(가까운 6곳 거리가중)하고, 기온은 고도 100m당 0.65℃를 뺐다. 일부 관측소 좌표는 근사값이다."
    # ---- 행정동 detail ("우리 동네"): which dong each hex mostly belongs to, and a table of all dongs ---------------
    hex_dong = np.full(n, -1)
    area_share = np.array(ov["frac"]) * np.array([d["area_km2"] for d in dongs])[od]  # km² of the dong inside the hex
    order = np.argsort(area_share)
    hex_dong[oh[order]] = od[order]  # the largest overlap is written last
    hex_dong[~land] = -1
    world["dong"] = hex_dong.tolist()
    dong_rows = []
    for k, d in enumerate(dongs):
        ah = age[k]
        tot_ = ah.sum()
        row = {"code": d["code"], "name": d["name"].split()[-1], "city": d["city"], "pop": round(d["pop"]), "area_km2": d["area_km2"]}
        if tot_ > 0:
            row["median_age"] = round(float(median_from_bins(ah[None])[0]), 1)
            row["old_share"] = round(float(ah[13:].sum() / tot_), 3)
            row["extinction_risk"] = round(float(women[k] / ah[13:].sum()), 2) if ah[13:].sum() else None
        if sj_f.exists():
            v = sj["dongs"].get(d["code"])
            if v:
                row["jobs"] = round(v.get("emp") or 0)
                top = max(GROUPS[:5], key=lambda gname: v.get(gname) or 0)
                row["top_group"] = top if (v.get(top) or 0) > 0 else None
        dong_rows.append(row)
    (OUT / "dongs.json").write_text(json.dumps(dong_rows, ensure_ascii=False, separators=(",", ":")))

    # sparse: per-cell arrays hold land cells only (world["cells"] gives their grid index); coast is a list of indices
    li = np.where(land)[0]
    for k2, v in list(world.items()):
        if isinstance(v, list) and len(v) == n:
            world[k2] = [v[i] for i in li]
    world["yields"] = {k2: [v[i] for i in li] for k2, v in world["yields"].items()}
    world["cells"] = li.tolist()
    world["coast"] = np.where((terrain == 1) & ~land)[0].tolist()
    world["version"] = 2
    (OUT / "world.json").write_text(json.dumps(world, separators=(",", ":")))

    # world3.json: the same world, quantised for transfer. Per-cell arrays are integers = round(value × scale[key]);
    # −1 marks "no value" in nullable arrays; `cells` is delta-coded (first index, then gaps).
    SCALE = {"median_age": 2, "old_share": 100, "young_share": 100, "extinction_risk": 50, "temp": 5, "precip": 0.1,
             "elev": 0.5, "elev_max": 0.5, "relief": 1}
    NULLABLE = {"median_age", "old_share", "young_share", "extinction_risk", "temp", "precip"}
    EXACT = {"dong", "owner", "province", "park", "terrain", "feature", "urban_class"}  # ids and classes: never rounded

    def quant(key, arr):
        sc = SCALE.get(key, 1)
        out_ = []
        for v in arr:
            if v is None:
                out_.append(-1)
            else:
                x = v * sc
                # counts and yields: keep 3 significant digits
                if key not in SCALE and key not in EXACT and abs(x) >= 1000:
                    mag = 10 ** (len(str(int(abs(x)))) - 3)
                    x = round(x / mag) * mag
                out_.append(int(round(x)))
        return out_
    w3 = {k2: v for k2, v in world.items() if not (isinstance(v, list) and len(v) == len(li)) and k2 not in ("yields", "cells")}
    w3["version"] = 3
    w3["scale"] = SCALE
    w3["nullable"] = sorted(NULLABLE)
    per_cell = [k2 for k2, v in world.items() if isinstance(v, list) and len(v) == len(li) and k2 != "cells"]
    for k2 in per_cell:
        w3[k2] = quant(k2, world[k2])
    w3["yields"] = {k2: quant("y." + k2, v) for k2, v in world["yields"].items()}
    w3["cells_delta"] = [int(li[0])] + np.diff(li).astype(int).tolist()
    (OUT / "world3.json").write_text(json.dumps(w3, separators=(",", ":")))

    # Staged loading: binary tile arrays, one file per key, so the first screen needs only the core bundle
    # (grid + terrain + borders, ~tens of KB) and each lens fetches just the arrays it shows.
    #   tiles/manifest.json  {cols, rows, n, hex_km2, R, core: {file, parts:[{key,dtype,length}]}, arrays:{key:{file,dtype,scale,nullable}}}
    #   little-endian typed arrays; values are the quantised integers of world3 (value × scale; −1 = no value)
    TILES = OUT / "tiles"
    TILES.mkdir(exist_ok=True)

    def typed(arr):
        a_ = np.asarray(arr, dtype=np.int64)
        lo, hi = int(a_.min()), int(a_.max())
        for dt in ("int8", "int16", "int32"):
            info = np.iinfo(dt)
            if lo >= info.min and hi <= info.max:
                return a_.astype("<" + {"int8": "i1", "int16": "i2", "int32": "i4"}[dt]), dt
        raise ValueError("value out of int32 range")
    CORE = ["terrain", "feature", "owner", "province", "urban_class"]  # elev (terrain shading) follows as its own array
    parts, blob = [], b""
    cd = np.asarray(w3["cells_delta"], dtype=np.int64)
    core_arrays = [("cells_delta", cd)] + [(k2, w3[k2]) for k2 in CORE] + [("coast", np.diff(np.asarray(world["coast"]), prepend=0))]
    for k2, arr in core_arrays:
        ta, dt = typed(arr)
        pad = (-len(blob)) % ta.dtype.itemsize  # keep each part aligned for typed-array views
        blob += b"\0" * pad
        parts.append({"key": k2, "dtype": dt, "offset": len(blob), "length": int(ta.size),
                      **({"encoding": "delta"} if k2 in ("cells_delta", "coast") else {})})
        blob += ta.tobytes()
    (TILES / "core.bin").write_bytes(blob)
    arrays = {}
    for k2 in per_cell:
        if k2 in CORE:
            continue
        ta, dt = typed(w3[k2])
        (TILES / f"{k2}.bin").write_bytes(ta.tobytes())
        arrays[k2] = {"file": f"{k2}.bin", "dtype": dt, "scale": SCALE.get(k2, 1), "nullable": k2 in NULLABLE}
    for k2, v in w3["yields"].items():
        ta, dt = typed(v)
        (TILES / f"y_{k2}.bin").write_bytes(ta.tobytes())
        arrays["yields." + k2] = {"file": f"y_{k2}.bin", "dtype": dt, "scale": 1, "nullable": False}
    manifest = {"version": 1, "cols": cols, "rows": rows, "n": int(len(li)), "R": g["R"], "hex_km2": round(hex_km2, 3),
                "terrains": TERRAINS, "features": FEATURES, "climate_note": world.get("climate_note"),
                "core": {"file": "core.bin", "parts": parts}, "arrays": arrays}
    (TILES / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")))
    # the cities needed to lay out banners before the full table arrives
    core_keys = ("id", "name", "short", "metro", "province", "centre", "population", "area_km2", "density")
    (OUT / "cities_core.json").write_text(json.dumps([{k2: c.get(k2) for k2 in core_keys} for c in out_cities], ensure_ascii=False, separators=(",", ":")))
    (OUT / "cities.json").write_text(json.dumps(out_cities, ensure_ascii=False, separators=(",", ":")))
    (OUT / "provinces.json").write_text(json.dumps(provinces, ensure_ascii=False, separators=(",", ":")))
    def wmean(key, wkey):
        vals = [(c[key], c.get(wkey) or 0) for c in out_cities if c.get(key) is not None]
        w = sum(x[1] for x in vals)
        return round(sum(v * x for v, x in vals) / w, 4) if w else None
    old_tot = sum(c["old_share"] * c["population"] for c in out_cities)
    nat_agg = {k2: wmean(k2, WEIGHT.get(k2, "population")) for k2 in num_keys if k2 not in ADDITIVE}
    nat_agg.update({
        "density": round(nat["population"] / sum(c["area_km2"] for c in out_cities), 1),
        "grdp_per_capita_manwon": round(nat["gold"] * 1e4 / nat["population"]),
        "extinction_risk": round(sum((c["extinction_risk"] or 0) * c["old_share"] * c["population"] for c in out_cities) / old_tot, 3),
        "pop_change_10y": round(nat["population"] / sum(c["population"] / (1 + c["pop_change_10y"]) for c in out_cities if c.get("pop_change_10y") is not None) - 1, 4),
        "tfr": round(sum(c["births"] for c in out_cities if c.get("tfr")) / sum(c["births"] / c["tfr"] for c in out_cities if c.get("tfr")), 3) if any(c.get("tfr") for c in out_cities) else None,
    })
    nat_agg["pir_years"] = round(nat_agg["apt_price_per_m2_manwon"] * 84 / nat_agg["wage_avg_manwon"], 1) if nat_agg.get("apt_price_per_m2_manwon") and nat_agg.get("wage_avg_manwon") else None
    # tiles per city are derivable from world.owner; the app does that, so don't ship them twice
    for c in out_cities:
        c.pop("cells", None)
    (OUT / "cities.json").write_text(json.dumps(out_cities, ensure_ascii=False, separators=(",", ":")))
    nation = {"name": "대한민국", "agg": nat_agg, **{k2: round(v) for k2, v in nat.items()},
              "median_age": round(float(median_from_bins(city_age.sum(0)[None])[0]), 1),
              "vintage": {"grdp": grdp_year, "growth": f"{first_year}-{grdp_year}", "population": g["pop_month"], "jobs": jobs_year, "farmland": farm_year, "boundaries": "2026-10-01"}}
    # reference period of every city field shown in the panel (for "기준 연도" labels)
    pm_label = f"{g['pop_month'][:4]}.{g['pop_month'][4:]}"
    vintages = {"population": pm_label, "density": pm_label, "median_age": pm_label, "old_share": pm_label, "young_share": pm_label,
                "extinction_risk": pm_label, "age_hist": pm_label, "pop_change_10y": f"{then_m[:4]}→{pm[:4]}",
                "jobs": jobs_year, "jobs_total": jobs_year, "yields.production": jobs_year, "yields.science": jobs_year, "yields.culture": jobs_year,
                "yields.gold": grdp_year, "grdp_eok": grdp_year, "grdp_per_capita_manwon": grdp_year, "growth": f"~{grdp_year}",
                "yields.food": farm_year, "farmland_ha": farm_year, "mfg": mfg_year, "title": mfg_year,
                "workers_here": sgis_year, "wage_avg_manwon": "2023", "apt_price_per_m2_manwon": "2026.07~09", "degree_share": "2025",
                "land_forest": "2025", "land_farm": "2025", "land_urban": "2025", "disaster_damage_eokwon": "2020~2024",
                "tfr": "2025", "births": "2025", "vacant_share": "2025", "single_hh_share": "2025", "elderly_alone_share": "2025",
                "foreign_share": "2024", "doctors_per_1000": "2026.2Q", "youth_net_migration_rate": "2025", "employment_rate": "2026 상반기",
                "pir_years": "집값 2026 ÷ 급여 2023", "heritage": "2026", "power": "OSM 2026", "universities": "OSM 2026", "faith": "OSM 2026"}
    cat_f = OUT / "lens_catalog.json"
    # lens entries from the metric scripts (extra3.py: 재정자립도, 전월세 …) join sgis_themes.py's catalog
    extra_cat = [e for f_ in sorted((ROOT / "build").glob("extra*_catalog.json")) for e in json.loads(f_.read_text())]
    if extra_cat:
        base_cat = json.loads(cat_f.read_text()) if cat_f.exists() else []
        keys_ = {e["key"] for e in extra_cat}
        cat_f.write_text(json.dumps([e for e in base_cat if e["key"] not in keys_] + extra_cat, ensure_ascii=False, indent=1))
    if cat_f.exists():
        import re as _re
        for e in json.loads(cat_f.read_text()):
            m_ = _re.search(r"(19|20)\d{2}", e.get("note", ""))
            if m_:
                vintages.setdefault(e["key"], m_.group(0))
    (OUT / "vintages.json").write_text(json.dumps(vintages, ensure_ascii=False))
    (OUT / "nation.json").write_text(json.dumps(nation, ensure_ascii=False))
    sources = [
        {"id": "admdong", "name": "행정동 경계 (ver20261001)", "org": "vuski/admdongkor (행정안전부 행정동 기준)", "url": "https://github.com/vuski/admdongkor", "used_for": "도시·도 경계, 칸 소유"},
        {"id": "pop", "name": "행정구역(읍면동)별/5세별 주민등록인구", "org": "행정안전부 · KOSIS DT_1B04005N", "vintage": g["pop_month"], "used_for": "인구, 연령 주제"},
        {"id": "jobs", "name": "시군구별 산업대분류별 종사자 수", "org": "통계청 기업생멸행정통계 · KOSIS DT_6BD1135", "vintage": jobs_year, "used_for": "생산·과학·문화 산출, 시민의 일"},
        {"id": "grdp", "name": "GRDP(시/군/구)", "org": "통계청 · KOSIS DT_1C65_03E", "vintage": grdp_year, "used_for": "금 산출(당해년가격), 실질 성장률(2020년 기준년가격)"},
        {"id": "farm", "name": "시군별 논밭별 경지면적", "org": "통계청 농업면적조사 · KOSIS DT_1EB002", "vintage": farm_year, "used_for": "식량 산출"},
        {"id": "dem", "name": "Terrarium 고도 타일 (SRTM 기반)", "org": "AWS Open Data / Mapzen", "url": "https://registry.opendata.aws/terrain-tiles/", "used_for": "지형(평원·구릉·산)"},
    ]
    for f_, key_ in ((gp_f, "source"), (sj_f, "source")):
        if f_.exists():
            src_ = json.loads(f_.read_text()).get(key_)
            if src_:
                sources.append(src_)
    sur_f = OUT / "surround.json"
    if sur_f.exists():
        sources.append(json.loads(sur_f.read_text())["source"])
    sources += extra_sources + ecos_sources + [
        {"id": "mfg", "name": "광업·제조업조사 시도(시군구)/산업중분류별 주요지표(10인 이상)", "org": "통계청 · KOSIS DT_1FS1101", "vintage": mfg_year, "used_for": "도시 칭호(자동차 도시 등)"},
        {"id": "trend", "name": "행정구역(시군구)별 주민등록인구", "org": "행정안전부 · KOSIS DT_1B040A3", "vintage": f"{then_m}→{pm}", "used_for": "10년 인구 증감"},
        {"id": "heritage", "name": "국가지정 국가유산 목록(국보·보물·사적·명승·천연기념물·국가민속문화유산)", "org": "국가유산청 공개 API", "url": "https://www.khs.go.kr/", "used_for": "세계유산 위치, 유산 주제, 국가유산 그림(국가유산청 분류). 좌표가 없는 유산은 주소를 OpenStreetMap Nominatim으로 찾아 대략 놓음"},
        {"id": "unesco", "name": "한국의 유네스코 세계유산 17건", "org": "UNESCO 세계유산 목록", "url": "https://whc.unesco.org/en/statesparties/kr", "used_for": "세계유산"},
        {"id": "lucide", "name": "Lucide 아이콘", "org": "Lucide Contributors (ISC)", "url": "https://lucide.dev", "used_for": "산출·패널 아이콘"},
        {"id": "osm", "name": "하천, 국립공원, 대학, 발전소(100MW 이상·원전), 공항, 항만, KTX역, 종교시설", "org": "OpenStreetMap 기여자 (ODbL) · Overpass API", "url": "https://www.openstreetmap.org/copyright", "used_for": "하천·공원·시설 아이콘, 신앙 주제"},
    ]
    # files made by their own scripts (landmarks.py, bathymetry.py, marine_parks.py, sea_routes.py, busan.py, neighbors.py, dmz.py), each with its source line
    for nm in ("landmarks", "bathymetry", "marine_parks", "sea_routes", "busan", "neighbors", "dmz"):
        f = OUT / f"{nm}.json"
        if f.exists():
            doc = json.loads(f.read_text())
            src = doc["source"]
            sources += src if isinstance(src, list) else [src]
            if doc.get("local_source"):  # landmarks.json: 지역 명소 (local_attractions.json) has its own line
                sources.append(doc["local_source"])
    (OUT / "sources.json").write_text(json.dumps(sources, ensure_ascii=False))
    print(f"cities {len(out_cities)}, nation pop {nat['population']:,.0f}, jobs {nat['jobs']:,.0f}, farmland {nat['farmland_ha']:,.0f} ha")
    tc = np.bincount(terrain[land], minlength=6)
    print("land terrain counts", dict(zip(TERRAINS, tc.tolist())), "forest", int((feature == 1).sum()))
    for f in OUT.glob("*.json"):
        print(f.name, f.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
