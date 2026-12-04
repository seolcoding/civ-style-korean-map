"""Wikidata candidates for every target: Korean items with a coordinate and a Commons image or a Korean Wikipedia
article, matched to targets by name and distance → raw/media/wd_match.json (gitignored cache).

  uv run python scripts/media/wikidata.py

query.wikidata.org answers from the cloud (unlike the Commons API, which rate-limits shared cloud IPs), so this stage
runs anywhere. The Commons file's licence and author are read later in the browser (collect.js) and checked again there.
"""
from __future__ import annotations

import json
import math
import pathlib
import re
import time

import requests

ROOT = pathlib.Path(__file__).resolve().parents[2]
RAW = ROOT / "raw" / "media"
RAW.mkdir(parents=True, exist_ok=True)
UA = {"User-Agent": "civmap-data-pipeline/0.1 (open-data research)", "Accept": "application/sparql-results+json"}
Q = """SELECT ?i ?l ?c ?img ?art ?khs WHERE {
  ?i wdt:P17 wd:Q884; wdt:P625 ?c; rdfs:label ?l. FILTER(LANG(?l)="ko")
  OPTIONAL { ?i wdt:P18 ?img }
  OPTIONAL { ?art schema:about ?i; schema:isPartOf <https://ko.wikipedia.org/> }
  FILTER(BOUND(?img) || BOUND(?art))
}"""


def fetch():
    f = RAW / "wikidata.json"
    if f.exists():
        return json.loads(f.read_text())
    for attempt in range(4):
        r = requests.get("https://query.wikidata.org/sparql", params={"query": Q}, headers=UA, timeout=300)
        if r.ok: break
        time.sleep(20 * (attempt + 1))
    r.raise_for_status()
    out = {}
    for b in r.json()["results"]["bindings"]:
        qid = b["i"]["value"].rsplit("/", 1)[1]
        m = re.match(r"Point\(([-\d.]+) ([-\d.]+)\)", b["c"]["value"])
        if not m: continue
        o = out.setdefault(qid, {"qid": qid, "label": b["l"]["value"], "lon": float(m[1]), "lat": float(m[2])})
        if "img" in b: o.setdefault("img", requests.utils.unquote(b["img"]["value"].rsplit("/", 1)[1]))
        if "art" in b: o["kowiki"] = requests.utils.unquote(b["art"]["value"].rsplit("/", 1)[1])
    items = list(out.values())
    f.write_text(json.dumps(items, ensure_ascii=False))
    return items


def norm(s):
    s = re.sub(r"\(.*?\)|[\s·\-]", "", s or "")
    return s


def km(a, b):
    return math.hypot((a["lat"] - b["lat"]) * 111, (a["lon"] - b["lon"]) * 111 * math.cos(math.radians(a["lat"])))


def match(targets, items):
    by = {}
    for it in items:
        for k in {norm(it["label"]), norm(it.get("kowiki", "").replace("_", " "))} - {""}:
            by.setdefault(k, []).append(it)
    res = {}
    for t in targets:
        keys = [norm(t.get("wiki") or ""), norm(t["name"])]
        town = (t.get("city") or "").split()[-1:] or [""]
        town = re.sub(r"(특별자치)?[시군구도]$", "", town[0])
        if town and t["name"].startswith(town):  # "서울 숭례문" → "숭례문", "영주 부석사" → "부석사"
            keys.append(norm(t["name"][len(town):]))
        keys.append(norm(t["name"].split(" ", 1)[-1]))
        best = None
        for k in dict.fromkeys(x for x in keys if len(x) >= 2):
            for it in by.get(k, []):
                d = km(t, it) if t.get("lat") else 0.0
                lim = 25 if t["group"] == "heritage" else 8  # heritage points are sometimes the managing office
                if d <= lim and (best is None or d < best[0]):
                    best = (d, it)
        if best:
            res[t["pid"]] = {**best[1], "km": round(best[0], 2)}
    return res


def main():
    items = fetch()
    targets = json.loads((ROOT / "scripts" / "media" / "targets.json").read_text())["rows"]
    res = match(targets, items)
    (RAW / "wd_match.json").write_text(json.dumps(res, ensure_ascii=False))
    # the browser collector reads the match from targets.json (GitHub raw), so write it back there
    tf = ROOT / "scripts" / "media" / "targets.json"
    doc = json.loads(tf.read_text())
    for t in doc["rows"]:
        m = res.get(t["pid"])
        t.pop("wd", None)
        if m: t["wd"] = {k: m[k] for k in ("qid", "label", "img", "kowiki", "km") if k in m}
    tf.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")))
    by = {}
    for t in targets:
        g = by.setdefault(t["group"], [0, 0, 0])
        g[0] += 1
        if t["pid"] in res:
            g[1] += 1; g[2] += "img" in res[t["pid"]]
    print(f"wikidata items {len(items)}; matched / with image:", {k: f"{v[1]}/{v[0]} img {v[2]}" for k, v in by.items()})


if __name__ == "__main__":
    main()
