"""Origin-destination flows between cities → web/data/flows.json.

- 통근·통학 (2025 인구총조사, KOSIS DT_1PA2521): who commutes from which 시군구 to which.
- 인구이동 (주민등록 전입신고, KOSIS DT_1B26003_A02): who moved from where to where in the latest year.
- 청년(20~34세) 순이동 (KOSIS DT_1B26002 if available): Civ "loyalty" pressure.
Rows come in 통계청/행안부 codes of their own vintage; each code is mapped to today's city with resolve.py.
"""
import json, os, pathlib, sys
import requests

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import kosis  # noqa: E402
from resolve import Resolver  # noqa: E402


def meta(tbl, obj):
    cf = ROOT / "raw" / "kosis" / f"meta_{tbl}.json"
    if not cf.exists():
        r = requests.get("https://kosis.kr/openapi/statisticsData.do", params=dict(
            method="getMeta", type="ITM", apiKey=os.environ["KOSIS_API_KEY"], orgId="101", tblId=tbl, format="json", jsonVD="Y"), timeout=60)
        cf.write_text(r.text)
    return [x for x in json.loads(cf.read_text()) if x.get("OBJ_ID") == obj]


def code_to_city(R, items):
    """items: meta rows of one dimension in table order → {code: city_id} for 시군구-level codes."""
    rows = [{"C1": x["ITM_ID"], "C1_NM": x["ITM_NM"], "DT": "0"} for x in items]
    out = {}
    for k, r in enumerate(rows):
        if len(r["C1"]) < 5:
            continue
        probe = [dict(x, DT="1" if j == k else "0") for j, x in enumerate(rows)]
        hit = {cid: v for cid, v in R.resolve(probe).items() if v > 1e-6}
        if hit and abs(sum(hit.values()) - 1) < 1e-6 and len(hit) <= 3:  # one city, or an old 구 split by weights
            out[r["C1"]] = hit
    return out


def od(tbl, R, obj1, extra, item):
    items = meta(tbl, obj1)
    c2c = code_to_city(R, items)
    codes = [c for c in c2c]
    mat = {}
    period = None
    for k in range(0, len(codes), 30):
        rows = kosis.get("101", tbl, objL1="+".join(codes[k:k + 30]), objL2="ALL", itmId=item, **extra)
        for r in rows:
            os_, ds_ = c2c.get(r["C1"]), c2c.get(r["C2"])
            if not os_ or not ds_ or len(r["C2"]) < 5:
                continue
            try:
                v = float(r["DT"])
            except ValueError:
                continue
            period = r["PRD_DE"]
            for o, wo in os_.items():
                for d, wd in ds_.items():
                    mat[(o, d)] = mat.get((o, d), 0) + v * wo * wd
    return mat, period, len(c2c), len(items)


# freight yards whose KOSIS name differs from OSM, or that OSM lacks (then: the city they serve)
FREIGHT_ALIAS = {"북철송": "부산신항", "남철송": "부산신항", "울산신": "울산신항", "대전조": "대전조차장", "제천조": "제천조차장",
                 "부산항": "부산진", "신광양": "광양", "여수차": "여수엑스포", "엑스포": "여수엑스포", "광주송": "광주송정"}
FREIGHT_CITY = {"금가": "충주시", "동량": "충주시", "신녕": "영천시", "영일만": "포항시", "낙동강": "밀양시", "덕산": "제천시"}


def freight(adm):
    import re
    import layers
    g = json.loads((ROOT / "build" / "grid.json").read_text())
    G = layers.Grid(g)
    city_ids = g["city_ids"]
    centre = {c["name"]: c for c in adm["cities"]}
    cf = ROOT / "raw" / "kosis" / "meta_DT_357001_LE003.json"
    par = {x["ITM_ID"]: x["ITM_NM"] for x in json.loads(cf.read_text()) if x.get("OBJ_ID") == "A" and len(x["ITM_ID"]) == 3}
    rows = kosis.get("357", "DT_357001_LE003", itmId="T001")
    year = rows[0]["PRD_DE"]
    pts = {}
    for f in ("stations", "freight_stations"):
        p = ROOT / "raw" / "osm" / f"{f}.json"
        if p.exists():
            for e in json.loads(p.read_text())["elements"]:
                lon = e.get("lon") or e.get("center", {}).get("lon")
                lat = e.get("lat") or e.get("center", {}).get("lat")
                nm = re.sub(r"(역|신호장)$", "", e["tags"].get("name", ""))
                if lon and 33 < lat < 38.7 and nm not in pts:
                    pts[nm] = (lon, lat)
    lon_c, lat_c = g["lon"], g["lat"]

    def locate(nm):
        nm2 = FREIGHT_ALIAS.get(nm, nm)
        if nm2 in pts:
            return pts[nm2]
        if nm in FREIGHT_CITY and FREIGHT_CITY[nm] in centre:
            c = centre[FREIGHT_CITY[nm]]["centre"]
            return lon_c[c], lat_c[c]
        return None
    pairs, cargo = {}, {}
    for r in rows:
        if len(r["C1"]) != 6:
            continue
        m = re.match(r"(.+)\((.+)\)$", r["C1_NM"])
        if not m:
            continue
        o, d, kind, v = par[r["C1"][:3]], m.group(1), m.group(2), float(r["DT"] or 0)
        pairs[(o, d)] = pairs.get((o, d), 0) + v
        cargo.setdefault((o, d), {})[kind] = cargo.setdefault((o, d), {}).get(kind, 0) + v
    flows, missing, city_t = [], set(), {}
    for (o, d), v in sorted(pairs.items(), key=lambda kv: -kv[1]):
        a, b = locate(o), locate(d)
        if not a or not b:
            missing |= {x for x, y in ((o, a), (d, b)) if not y}
            continue
        ca, cb = (G.snap([a[0]], [a[1]], rings=2)[0], G.snap([b[0]], [b[1]], rings=2)[0])
        cia = city_ids[G.owner[ca]] if ca >= 0 else None
        cib = city_ids[G.owner[cb]] if cb >= 0 else None
        main = max(cargo[(o, d)], key=cargo[(o, d)].get)
        wa, wb = G.world([a[0], b[0]], [a[1], b[1]])
        flows.append({"from": o, "to": d, "a": [round(float(wa[0]), 2), round(float(wb[0]), 2)], "b": [round(float(wa[1]), 2), round(float(wb[1]), 2)],
                      "from_city": cia, "to_city": cib, "tons": round(v), "cargo": main,
                      "mix": {k: round(x) for k, x in sorted(cargo[(o, d)].items(), key=lambda kv: -kv[1])}})
        for cid, key in ((cia, "out"), (cib, "in")):
            if cid:
                city_t.setdefault(cid, {"in": 0, "out": 0})[key] += round(v)
    print(f"freight {year}: {len(flows)} flows, {sum(f['tons'] for f in flows):,} t placed of {sum(pairs.values()):,.0f} t; missing {sorted(missing)}")
    return {"year": year, "flows": flows, "city": city_t, "unplaced": sorted(missing)}


def main():
    adm = json.loads((ROOT / "build" / "admin.json").read_text())
    R = Resolver(adm["cities"])
    pop = {c["id"]: c["population"] for c in adm["cities"]}
    out = {"sources": []}

    # ---- commuting ----
    mat, yr, mapped, n = od("DT_1PA2521", R, "A", dict(prdSe="F"), "ALL")
    print(f"commute {yr}: {mapped}/{n} codes mapped, {len(mat)} pairs")
    inflow, outflow, stay = {}, {}, {}
    for (o, d), v in mat.items():
        if o == d:
            stay[o] = stay.get(o, 0) + v
        else:
            outflow[o] = outflow.get(o, 0) + v
            inflow[d] = inflow.get(d, 0) + v
    flows = sorted(((o, d, v) for (o, d), v in mat.items() if o != d), key=lambda x: -x[2])
    out["commute"] = {"year": yr, "flows": [[o, d, round(v)] for o, d, v in flows if v >= 300],
                      "city": {c: {"in": round(inflow.get(c, 0)), "out": round(outflow.get(c, 0)), "stay": round(stay.get(c, 0)),
                                   # 주간인구 지수: residents + commuters in − commuters out, per 100 residents
                                   "day_index": round(100 * (pop[c] + inflow.get(c, 0) - outflow.get(c, 0)) / pop[c], 1)}
                               for c in pop}}
    out["sources"].append({"id": "commute", "name": "통근·통학지별 통근·통학 인구(12세 이상)-시군구", "org": "통계청 인구총조사 · KOSIS DT_1PA2521",
                           "vintage": yr, "used_for": "통근 교역로, 주간인구 지수"})

    # ---- migration ----
    sex = [x for x in meta("DT_1B26003_A02", "SBB")]
    total_sex = sex[0]["ITM_ID"] if sex else "0"
    mat, yr, mapped, n = od("DT_1B26003_A02", R, "B", dict(prdSe="Y", objL3=total_sex), "T70")
    print(f"migration {yr}: {mapped}/{n} codes mapped, {len(mat)} pairs")
    mi, mo = {}, {}
    for (o, d), v in mat.items():
        if o != d:
            mo[o] = mo.get(o, 0) + v
            mi[d] = mi.get(d, 0) + v
    flows = sorted(((o, d, v) for (o, d), v in mat.items() if o != d), key=lambda x: -x[2])
    out["migration"] = {"year": yr, "flows": [[o, d, round(v)] for o, d, v in flows if v >= 300],
                        "city": {c: {"in": round(mi.get(c, 0)), "out": round(mo.get(c, 0)),
                                     "net_rate": round((mi.get(c, 0) - mo.get(c, 0)) / pop[c] * 1000, 2)} for c in pop}}
    out["sources"].append({"id": "migration", "name": "전출지/전입지(시군구)별 이동자수", "org": "통계청 국내인구이동통계 · KOSIS DT_1B26003_A02",
                           "vintage": yr, "used_for": "인구이동 흐름, 순이동률"})

    # ---- rail freight (산업 교역로) ----
    out["freight"] = freight(adm)
    out["sources"].append({"id": "freight", "name": "기종점별 화물 수송실적(철도)", "org": "한국철도공사 · KOSIS DT_357001_LE003",
                           "vintage": out["freight"]["year"], "used_for": "철도 화물 교역로(컨테이너·시멘트·철강·석탄 등)"})

    # ---- passenger rail (scripts/transport.py → build/transport.json): add map coordinates ----
    tp = ROOT / "build" / "transport.json"
    if tp.exists():
        import layers
        G = layers.Grid(json.loads((ROOT / "build" / "grid.json").read_text()))
        T = json.loads(tp.read_text())
        def w(lon, lat):
            x, y = G.world([lon], [lat])
            return round(float(x[0]), 2), round(float(y[0]), 2)
        for st in T["stations"]:
            st["x"], st["y"] = w(st["lon"], st["lat"])
        for f in T["flows"]:
            f["x1"], f["y1"] = w(f["lon1"], f["lat1"])
            f["x2"], f["y2"] = w(f["lon2"], f["lat2"])
        (ROOT / "web" / "data" / "transport.json").write_text(json.dumps(T, ensure_ascii=False, separators=(",", ":")))
        out["sources"] += T.get("sources", [])
        print("transport:", len(T["stations"]), "stations,", len(T["flows"]), "flows; keys", list(T["flows"][0].keys()), T.get("notes"))

    (ROOT / "web" / "data" / "flows.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    names = {c["id"]: c["name"] for c in adm["cities"]}
    for key in ("commute", "migration"):
        print(key, "top:", [(names[o], names[d], v) for o, d, v in out[key]["flows"][:8]], "n", len(out[key]["flows"]))
    dc = out["commute"]["city"]
    print("day index top:", sorted(((v["day_index"], names[c]) for c, v in dc.items()), reverse=True)[:6])
    print("day index low:", sorted(((v["day_index"], names[c]) for c, v in dc.items()))[:6])


if __name__ == "__main__":
    main()
