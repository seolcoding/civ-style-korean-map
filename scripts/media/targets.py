"""Places that should get a real photo and source-backed facts → scripts/media/targets.json.

  uv run python scripts/media/targets.py [--khs raw/media/khs_list.json]

Three groups, one row each with a stable `pid`:
  lm:<name>        hand-curated landmarks (scripts/landmarks.py, the list `L`)
  la:<city>/<name> 시군구 tourism-page attractions (scripts/local_attractions.json)
  khs:<kd>-<asno>-<ctcd>  국가지정 국가유산 (국가유산청 open API list; the KHS thread's khs_heritage_*.json)

The file is committed because the browser collector (collect.js) fetches it from GitHub raw.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
OUT = ROOT / "scripts" / "media" / "targets.json"
KD = {"11": "국보", "12": "보물", "13": "사적", "15": "명승", "16": "천연기념물", "17": "국가민속문화유산"}


def norm(s):
    return re.sub(r"\(.*?\)|[\s·\-]", "", s or "")


def link_heritage(rows):
    """A landmark or attraction that is itself a 국가지정 유산 (창덕궁, 부석사 무량수전 …) borrows the heritage row's KHS
    key, so the KHS stage fetches its official description and photo too. Same name once the town is set aside, < 3 km."""
    her = {}
    for r in rows:
        if r["group"] == "heritage" and r["lat"]:
            n = r["name"].split(" ", 1)
            her.setdefault(norm(n[-1]), []).append(r)
            her.setdefault(norm(r["name"]), []).append(r)
    for r in rows:
        if r["group"] == "heritage": continue
        for h in her.get(norm(r["name"]), []):
            if math.hypot(h["lat"] - r["lat"], (h["lon"] - r["lon"]) * 0.82) * 111 < 3:
                r["khs"] = h["khs"]; break


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--khs", default=str(ROOT / "raw" / "media" / "khs_list.json"))
    a = ap.parse_args()
    import landmarks  # noqa: E402  (module level builds the curated list L; main() is not run)

    rows = []
    for it in landmarks.L:
        lat, lon = it["lat"], it["lon"]
        if "end" in it:
            lat, lon = (lat + it["end"][0]) / 2, (lon + it["end"][1]) / 2
        rows.append(dict(pid=f"lm:{it['name']}", group="landmark", name=it["name"], wiki=it.get("wiki"), city=it.get("city"),
                         cat=it["cat"], lat=round(lat, 5), lon=round(lon, 5)))
    for it in json.loads(landmarks.LOCAL.read_text())["items"]:
        rows.append(dict(pid=f"la:{it['city']}/{it['name']}", group="local", name=it["name"], city=it["city"], cat=it["kind"],
                         lat=it["lat"], lon=it["lon"], src=it["source_url"], verified=it["verified"], coord_src=it["coord_src"]))
    kp = pathlib.Path(a.khs)
    if kp.exists():
        d = json.loads(kp.read_text())
        for r in d["rows"]:
            o = dict(zip(d["cols"], r))
            if o["cncl"] != "N":
                continue
            lat = float(o["lat"] or 0); lon = float(o["lon"] or 0)
            rows.append(dict(pid=f"khs:{o['kdcd']}-{o['asno']}-{o['ctcd']}", group="heritage", name=o["name"],
                             city=f"{o['ctcdNm']} {o['sgg']}".strip(), cat=KD.get(o["kdcd"], o["kdcd"]),
                             lat=round(lat, 5) if lat else None, lon=round(lon, 5) if lon else None,
                             khs=[o["kdcd"], o["asno"], o["ctcd"]]))
    else:
        print("no KHS list at", kp, "- heritage rows skipped")
    link_heritage(rows)
    seen, uniq = set(), []
    for r in rows:  # local_attractions.json lists a few places twice; keep the first
        if r["pid"] not in seen:
            seen.add(r["pid"]); uniq.append(r)
    rows = uniq
    OUT.write_text(json.dumps({"rows": rows}, ensure_ascii=False, separators=(",", ":")))
    by = {}
    for r in rows: by[r["group"]] = by.get(r["group"], 0) + 1
    print(f"{OUT.relative_to(ROOT)}: {len(rows)} targets", by)


if __name__ == "__main__":
    main()
