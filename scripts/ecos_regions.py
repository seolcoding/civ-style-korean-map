"""한국은행 ECOS 시도 지표 → build/ecos_province.json (province treasuries for the Civ map).

예금·대출·가계대출(예금은행 말잔), 주택 시가총액, 가구 자산·부채·소득(가계금융복지조사), 개인 신용카드 사용액.
ECOS regions are 시도; 광주 and 전남 are summed (or household-weighted) into 전남광주통합특별시.
"""
import json, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import ecos  # noqa: E402

REGION = {"서울": "11", "부산": "26", "대구": "27", "인천": "28", "광주": "12", "대전": "30", "울산": "31", "세종": "36", "경기": "41",
          "강원": "51", "충북": "43", "충남": "44", "전북": "52", "전남": "12", "전남광주": "12", "경북": "47", "경남": "48", "제주": "50"}


def rows(*a):
    return ecos.call("StatisticSearch", *a).get("StatisticSearch", {}).get("row", [])


def latest_year(code, *items, cycle="A"):
    for y in range(2026, 2018, -1):
        try:
            r = rows(code, cycle, str(y), str(y), *items)
        except RuntimeError:
            continue
        if r:
            return str(y), r
    return None, []


def by_region(rws, name_field):
    out = {}
    for r in rws:
        p = REGION.get((r.get(name_field) or "").strip())
        try:
            v = float(r["DATA_VALUE"])
        except (TypeError, ValueError):
            continue
        if p:
            out.setdefault(p, []).append(v)
    return out


def main():
    adm = json.loads((ROOT / "build" / "admin.json").read_text())
    out = {p: {} for p in adm["provinces"]}
    vint = {}

    def add(key, code, items, name_field, scale=1.0, agg=sum, cycle="A"):
        y, rws = latest_year(code, *items, cycle=cycle)
        vint[key] = y
        for p, vs in by_region(rws, name_field).items():
            if p in out:
                out[p][key] = round(agg(vs) * scale, 1)
        print(key, y, len(rws), "rows →", sum(1 for p in out if key in out[p]), "provinces")

    mean = lambda vs: sum(vs) / len(vs)  # noqa: E731  (광주·전남: simple mean of the two survey averages)
    add("deposits_jo", "141Y002", ["100000"], "ITEM_NAME2", scale=1 / 1000)       # 십억원 → 조원
    add("loans_jo", "141Y003", ["200000"], "ITEM_NAME2", scale=1 / 1000)
    add("household_loans_jo", "151Y003", ["1111000"], "ITEM_NAME2", scale=1 / 1000)
    add("housing_value_jo", "291Y524", [], "ITEM_NAME1", scale=1 / 1000)
    for key, c in (("hh_income_manwon", "C04"), ("hh_assets_manwon", "C05"), ("hh_debt_manwon", "C06"), ("hh_networth_manwon", "C08")):
        add(key, "903Y201", ["T01", "A0100", "?", c], "ITEM_NAME3", agg=mean)

    # card spending: last 12 published months, 총액 only
    last = None
    for ym in ("202612", "202512", "202412", "202312"):
        try:
            r = rows("601Y002", "M", f"{int(ym[:4]) - 2}01", ym, "?", "1000")
        except RuntimeError:
            continue
        r = [x for x in r if x.get("ITEM_NAME3") == "총액"]
        if r:
            months = sorted({x["TIME"] for x in r})[-12:]
            last = months[-1]
            tot = {}
            for x in r:
                p = REGION.get(x["ITEM_NAME1"])
                if p and x["TIME"] in months:
                    tot[p] = tot.get(p, 0) + float(x["DATA_VALUE"])
            for p, v in tot.items():
                if p in out:
                    out[p]["card_spend_jo"] = round(v / 1e6, 1)  # 백만원 → 조원
            vint["card_spend_jo"] = f"{months[0]}~{months[-1]}"
            break
    print("card", last, sum(1 for p in out if "card_spend_jo" in out[p]))

    src = [{"id": "ecos", "name": "예금은행 지역별 수신·대출금·가계대출, 시도별 주택 시가총액, 가계금융복지조사 시도별 자산·부채·소득, 지역별 개인 신용카드",
            "org": "한국은행 ECOS (141Y002, 141Y003, 151Y003, 291Y524, 903Y201, 601Y002)", "vintage": ", ".join(f"{k} {v}" for k, v in vint.items()),
            "url": "https://ecos.bok.or.kr", "used_for": "시도 금고(예금·대출·주택 시가총액·가구 자산)"}]
    (ROOT / "build" / "ecos_province.json").write_text(json.dumps({"provinces": out, "vintage": vint, "sources": src}, ensure_ascii=False))
    for p in ("11", "12", "36", "50"):
        print(adm["provinces"][p]["name"], out[p])


if __name__ == "__main__":
    main()
