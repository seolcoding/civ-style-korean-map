"""DuckDB로 web/data 산출물을 점검하고 분석용 Parquet 으로 내보낸다.

사이트는 정적 파일만 읽으므로 DuckDB 는 빌드·점검 단계에서만 쓴다 (브라우저 번들에는 들어가지 않는다).
build.py 등이 만든 web/data 를 그대로 읽어서:

  1. 표로 올린다: cities, provinces, nation, cells(칸 4만 개: 지형·소속·인구·일자리 …)
  2. SQL 로 정합성을 점검한다 (아래 CHECKS). 하나라도 어긋나면 종료 코드 1.
  3. --export 를 주면 build/kankan.duckdb 와 build/parquet/*.parquet 를 쓴다 (분석·노트북용, 저장소에는 넣지 않는다).

    uv run --group check python scripts/datacheck.py            # 점검만
    uv run --group check python scripts/datacheck.py --export   # 점검 + 내보내기
    uv run --group check python scripts/datacheck.py --sql "select name, population from cities order by 2 desc limit 5"
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import duckdb
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "web" / "data"
OUT = ROOT / "build"

# build.py 의 순위 열 (값이 클수록 1위, 같은 값은 cities.json 순서대로)
RANK_KEYS = ["population", "density", "median_age", "jobs_total", "farmland_ha", "heritage_total", "power_mw", "grdp_per_capita_manwon",
             "growth", "pop_change_10y", "extinction_risk", "wage_avg_manwon", "apt_price_per_m2_manwon", "degree_share"]
YIELD_KEYS = ["food", "production", "gold", "science", "culture"]


def load_cells(m: dict) -> dict[str, np.ndarray]:
    """tiles/manifest.json 과 .bin 파일 → 육지 칸별 배열 (world.js 의 해석과 같다)."""
    tiles = DATA / "tiles"
    core = (tiles / m["core"]["file"]).read_bytes()
    out: dict[str, np.ndarray] = {}
    for p in m["core"]["parts"]:
        a = np.frombuffer(core, dtype=np.dtype(p["dtype"]), count=p["length"], offset=p["offset"]).astype(np.int64)
        if p.get("encoding") == "delta":
            a = np.cumsum(a)
        out[p["key"]] = a
    out["cell"] = out.pop("cells_delta")
    n = len(out["cell"])
    for key, a in m["arrays"].items():
        f = tiles / a["file"]
        if not f.exists():
            continue
        v = np.frombuffer(f.read_bytes(), dtype=np.dtype(a["dtype"]))
        if len(v) != n:
            continue  # 육지 칸 길이가 아닌 배열 (따로 해석하는 것)은 건너뛴다
        v = v.astype(np.float64)
        if a.get("nullable"):
            v = np.where(v < 0, np.nan, v)
        out[key.replace(".", "_")] = v / a.get("scale", 1)
    return {k: v for k, v in out.items() if k != "coast"}


def load(con: duckdb.DuckDBPyConnection) -> None:
    cities = json.loads((DATA / "cities.json").read_text(encoding="utf-8"))
    provinces = json.loads((DATA / "provinces.json").read_text(encoding="utf-8"))
    nation = json.loads((DATA / "nation.json").read_text(encoding="utf-8"))
    manifest = json.loads((DATA / "tiles" / "manifest.json").read_text(encoding="utf-8"))

    # 도시: 숫자·문자 열은 그대로, 순위와 산출(yields)은 펼친 열로, 나머지 목록·사전은 JSON 문자열로
    rows = []
    for k, c in enumerate(cities):
        r = {"ord": k}
        for key, v in c.items():
            if key == "ranks":
                r.update({f"rank_{rk}": rv for rk, rv in v.items()})
            elif key == "yields":
                r.update({f"yield_{yk}": yv for yk, yv in v.items()})
            elif isinstance(v, (list, dict)):
                r[key] = json.dumps(v, ensure_ascii=False)
            else:
                r[key] = v
        rows.append(r)
    cols = list(dict.fromkeys(k for r in rows for k in r))
    con.execute("create or replace table cities as select * from read_json_auto(?, format='array')", [_tmp_json(rows, cols, "cities")])

    prov = [{"id": p["id"], "name": p["name"], "short": p["short"], "population": p["population"], "area_km2": p["area_km2"],
             "n_cities": len(p["cities"]), **{f"yield_{k}": v for k, v in p["yields"].items()}} for p in provinces]
    con.execute("create or replace table provinces as select * from read_json_auto(?, format='array')", [_tmp_json(prov, None, "provinces")])
    con.execute("create or replace table nation as select * from read_json_auto(?, format='array')",
                [_tmp_json([{k: v for k, v in nation.items() if not isinstance(v, (list, dict))}], None, "nation")])

    cells = load_cells(manifest)
    # owner 는 정렬한 시군구 코드의 순번 (app.js 의 cityIds), province 는 정렬한 시도 코드의 순번
    city_ids = sorted(c["id"] for c in cities)
    prov_ids = sorted(p["id"] for p in provinces)
    con.register("cells_np", {k: v for k, v in cells.items()})
    con.execute("create or replace table cells as select * from cells_np")
    con.unregister("cells_np")
    con.execute("create or replace table city_index as select unnest(?) as city_id, generate_subscripts(?, 1) - 1 as owner", [city_ids, city_ids])
    con.execute("create or replace table prov_index as select unnest(?) as prov_id, generate_subscripts(?, 1) - 1 as province", [prov_ids, prov_ids])
    con.execute(f"create or replace table grid as select {manifest['cols']} as cols, {manifest['rows']} as rows, {manifest['n']} as n")


_TMP = OUT / ".datacheck"


def _tmp_json(rows, cols, name):
    _TMP.mkdir(parents=True, exist_ok=True)
    if cols:
        rows = [{c: r.get(c) for c in cols} for r in rows]
    p = _TMP / f"{name}.json"
    p.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    return str(p)


def rank_checks() -> list[tuple[str, str]]:
    out = []
    for k in RANK_KEYS:
        out.append((f"순위 {k}: 값이 큰 순서와 같다",
                    f"""select name, rank_{k}, rn from (select name, rank_{k}, row_number() over (order by coalesce({k}, 0) desc, ord) as rn from cities)
                        where rank_{k} is not null and rank_{k} <> rn"""))
    for k in YIELD_KEYS:
        out.append((f"순위 산출 {k}: 값이 큰 순서와 같다",
                    f"""select name, rank_{k}, rn from (select name, rank_{k}, row_number() over (order by yield_{k} desc, ord) as rn from cities)
                        where rank_{k} <> rn"""))
    return out


# (설명, 어긋난 행을 돌려주는 SQL) — 결과가 비어 있어야 통과
CHECKS: list[tuple[str, str]] = [
    ("시군구 코드가 겹치지 않는다", "select id, count(*) n from cities group by id having n > 1"),
    ("시군구는 있는 시도에 속한다", "select c.id, c.province from cities c anti join provinces p on c.province = p.id"),
    ("시군구 인구는 양수", "select id, name, population from cities where population is null or population <= 0"),
    ("비율 열은 0~1 사이", """select id, name from cities where old_share not between 0 and 1 or young_share not between 0 and 1
                              or coalesce(degree_share, 0) not between 0 and 1 or coalesce(apt_share, 0) not between 0 and 1"""),
    ("시도 인구 = 소속 시군구 인구의 합 (0.5% 안)",
     """select p.id, p.population, s.pop from provinces p join (select province, sum(population) pop from cities group by 1) s on s.province = p.id
        where abs(p.population - s.pop) > 0.005 * p.population"""),
    ("전국 인구 = 시도 인구의 합 (0.5% 안)",
     "select n.population, s.pop from nation n, (select sum(population) pop from provinces) s where abs(n.population - s.pop) > 0.005 * n.population"),
    ("시도의 시군구 수 = cities.json 의 시군구 수",
     "select p.id, p.n_cities, s.n from provinces p join (select province, count(*) n from cities group by 1) s on s.province = p.id where p.n_cities <> s.n"),
    ("칸 번호는 격자 안에서 겹치지 않고 커진다",
     "select count(*) bad from (select cell, lag(cell) over (order by rowid) prev from cells), grid where cell < 0 or cell >= cols * rows or cell <= prev having bad > 0"),
    ("모든 시군구가 칸을 하나 이상 가진다",
     "select i.city_id from city_index i anti join (select distinct owner from cells where owner >= 0) o on o.owner = i.owner"),
    ("시군구의 중심 칸은 그 시군구 안에 있다",
     """select c.id, c.name from cities c join city_index i on i.city_id = c.id
        left join cells x on x.cell = c.centre where x.owner is distinct from i.owner"""),
    ("칸 인구의 전국 합 = 전국 인구 (3% 안)",
     "select s.pop, n.population from nation n, (select sum(pop) pop from cells) s where abs(s.pop - n.population) > 0.03 * n.population"),
]

# 점검이 아니라 알려 주기만 하는 것 (실패로 세지 않는다)
REPORTS: list[tuple[str, str]] = [
    # 칸 인구는 1 km 격자 인구를 칸에 나눈 것이라, 칸이 경계에 걸친 작은 자치구에서는 행정 인구와 꽤 다를 수 있다
    ("칸 인구 합과 시군구 인구가 가장 많이 다른 곳",
     """select c.name, c.population, s.pop::bigint as cell_pop, round(100.0 * (s.pop - c.population) / c.population, 1) as diff_pct
        from cities c join city_index i on i.city_id = c.id
        join (select owner, sum(pop) pop from cells where owner >= 0 group by 1) s on s.owner = i.owner
        order by abs(s.pop - c.population) / c.population desc limit 5"""),
]


def run_checks(con: duckdb.DuckDBPyConnection) -> int:
    bad = 0
    for name, sql in CHECKS + rank_checks():
        try:
            rows = con.execute(sql).fetchall()
        except duckdb.Error as e:
            print(f"  [오류] {name}: {e}")
            bad += 1
            continue
        if rows:
            bad += 1
            print(f"  [실패] {name}: {len(rows)}건, 예: {rows[:3]}")
        else:
            print(f"  [통과] {name}")
    for name, sql in REPORTS:
        print(f"  [참고] {name}")
        for r in con.execute(sql).fetchall():
            print("         ", *r)
    return bad


def export(con: duckdb.DuckDBPyConnection) -> None:
    pq = OUT / "parquet"
    pq.mkdir(parents=True, exist_ok=True)
    for t in ["cities", "provinces", "nation", "cells", "city_index", "prov_index"]:
        con.execute(f"copy {t} to '{pq / (t + '.parquet')}' (format parquet, compression zstd)")
    db = OUT / "kankan.duckdb"
    db.unlink(missing_ok=True)
    con.execute(f"attach '{db}' as f")
    for t in ["cities", "provinces", "nation", "cells", "city_index", "prov_index", "grid"]:
        con.execute(f"create table f.{t} as select * from {t}")
    con.execute("detach f")
    print(f"내보냄: {db.relative_to(ROOT)}, {pq.relative_to(ROOT)}/*.parquet")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--export", action="store_true", help="build/kankan.duckdb 와 build/parquet/ 을 쓴다")
    ap.add_argument("--sql", help="표를 올린 뒤 이 SQL 을 실행해 보여 준다 (점검은 건너뜀)")
    a = ap.parse_args()
    con = duckdb.connect()
    load(con)
    if a.sql:
        print(con.sql(a.sql))
        return 0
    n = con.execute("select (select count(*) from cities), (select count(*) from provinces), (select count(*) from cells)").fetchone()
    print(f"web/data: 시군구 {n[0]}, 시도 {n[1]}, 육지 칸 {n[2]:,}")
    bad = run_checks(con)
    if a.export:
        export(con)
    print("모두 통과" if not bad else f"{bad}개 점검 실패")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
