"""교과서 데이터 커넥터: 교육과정 성취기준 + 학년별 지도 연결표 → web/data/curriculum.json

학년 모드(web/js/grade.js)가 읽는 파일을 만든다. 교과서 본문·그림은 발행사(검정)나 교육부(국정)의 저작물이라 쓰지
않는다. 대신 누구나 쓸 수 있는 교육과정 고시(저작권법 제7조 제2호)의 성취기준을 기준으로 삼고, 각 성취기준을 이
지도의 주제(렌즈)와 잇는 표(scripts/curriculum/map_links.json)는 직접 만든다.

성취기준을 어디서 가져오는지는 '소스'로 나눠 두었다. 지금은 고시 원문에서 옮긴 로컬 파일(goshi) 하나다. 나중에
기관이 성취기준 API를 내놓거나(공공데이터포털·KERIS 등, 2026-12 현재 없음) 다른 개정판을 쓰게 되면 소스를 하나 더
붙이면 된다. 소스는 {코드: {band, subject, area, text}} 를 돌려주기만 하면 된다.

    uv run python scripts/curriculum.py           # 만들기 (검사 실패 시 종료 코드 1)
    uv run python scripts/curriculum.py --check   # 파일을 쓰지 않고 검사만
"""
import json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
HERE = ROOT / "scripts" / "curriculum"
OUT = ROOT / "web" / "data" / "curriculum.json"
CODE = re.compile(r"^\[(2(슬|바|즐)|4사|6사|9사\(지리\)|10통사[12]-|12한탐|12여지)\d{2}-\d{2}\]$")
# 초등은 학년, 중학교(m)·고등학교(h)는 학년을 나누지 않고 하나로 묶는다
BANDS = {"1": "1-2", "2": "1-2", "3": "3-4", "4": "3-4", "5": "5-6", "6": "5-6", "m": "중", "h": "고"}
FLOWS = {"commute", "migration", "freight", "rail", "bus"}


def source_goshi():
    """고시 원문(별책)에서 옮긴 성취기준. 문장은 원문 그대로 둔다."""
    d = json.loads((HERE / "standards_2022.json").read_text(encoding="utf-8"))
    return d["source"], d["standards"]


SOURCES = {"goshi": source_goshi}


def known_lenses():
    """web/js/lenses.js 와 lens_catalog.json, timeline 에서 렌즈 id 를 모은다 (연결표의 오타를 잡으려는 것)."""
    js = (ROOT / "web" / "js" / "lenses.js").read_text(encoding="utf-8")
    ids = set(re.findall(r'\{ id: "([a-z_0-9]+)"', js))
    ids |= set(re.findall(r'(?:cityLens|autoLens)\("([a-z_0-9]+)"', js))
    for lst in re.findall(r"\.\.\.\[([^\]]+)\]\.map\(yl\)", js):  # the five yields (식량, 생산, 금, 과학, 문화)
        ids |= set(re.findall(r'"([a-z_]+)"', lst))
    for e in json.loads((ROOT / "web" / "data" / "lens_catalog.json").read_text(encoding="utf-8")):
        ids.add("x_" + e["key"])
    return ids


def build(source="goshi"):
    meta, std = SOURCES[source]()
    links = json.loads((HERE / "map_links.json").read_text(encoding="utf-8"))
    lenses, errs, used = known_lenses(), [], set()
    for code, s in std.items():
        if not CODE.match(code):
            errs.append(f"성취기준 코드 형식: {code}")
        if not s.get("text"):
            errs.append(f"성취기준 문장이 비었다: {code}")
    grades = {}
    for g, G in links["grades"].items():
        units = []
        for u in G["units"]:
            for c in u["standards"]:
                if c not in std:
                    errs.append(f"{g}학년 {u['id']}: 없는 성취기준 {c}")
                elif std[c]["band"] != BANDS[g]:
                    errs.append(f"{g}학년 {u['id']}: {c} 는 {std[c]['band']}학년군 기준이다")
                used.add(c)
            for lid in u["lenses"]:
                ok = lid[5:] in FLOWS if lid.startswith("flow:") else lid in lenses
                if not ok:
                    errs.append(f"{g}학년 {u['id']}: 모르는 렌즈 {lid}")
            if not u.get("summary") or not u.get("title"):
                errs.append(f"{g}학년 {u['id']}: 제목·설명이 비었다")
            unit = {k: u[k] for k in ("id", "title", "summary", "standards", "lenses", "ask") if k in u}
            if g in ("m", "h"):  # 중·고는 단원마다 과목이 달라서(통합사회, 한국지리 탐구 …) 성취기준의 과목을 붙인다
                unit["subject"] = " · ".join(dict.fromkeys(std[c]["subject"] for c in u["standards"] if c in std))
            units.append(unit)
        grades[g] = {"subject": G["subject"], "units": units}
    out = {
        "source": {"name": meta["name"], "law": meta["law"], "applies": meta["applies"], "checked": meta["checked"],
                   "mapping": "단원 이름·설명·질문과 주제 연결은 칸칸대한민국이 새로 쓴 것이다. 교과서 본문을 옮기지 않았다."},
        "note": links["note"],
        "standards": {c: {k: s[k] for k in ("band", "subject", "area", "text")} for c, s in sorted(std.items()) if c in used},
        "grades": grades,
    }
    return out, errs


def main():
    out, errs = build()
    for e in errs:
        print("오류:", e, file=sys.stderr)
    if errs:
        sys.exit(1)
    n = sum(len(g["units"]) for g in out["grades"].values())
    if "--check" in sys.argv:
        print(f"ok: {len(out['grades'])}개 학년, 단원 {n}개, 성취기준 {len(out['standards'])}개")
        return
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"→ {OUT.relative_to(ROOT)}: {len(out['grades'])}개 학년, 단원 {n}개, 성취기준 {len(out['standards'])}개")


if __name__ == "__main__":
    main()
