"""Browser bundles (collect.js → kk_media_*.json) → photos, facts and checks as tables, plus resized WebP files.

  uv run --with duckdb python scripts/media/ingest.py raw/media/bundles/*.json

Writes
  web/media/p/<id>.webp     one file per kept photo (long side ≤ 480 px, already resized in the browser)
  data/media/places.csv     one row per target: ids, where it was matched, how the name was verified, primary photo
  data/media/photos.csv     every kept photo with source, licence, author, caption and the original's URL
  data/media/facts.csv      field / value / source_url / licence rows (국가유산청, TourAPI, 위키백과)
  data/media/checks.csv     municipal-page checks: is the name really on the 시군구 page it was taken from
  data/media/*.parquet      the same four tables for DuckDB (when the duckdb module is available)

Bundles merge in the order given; a later bundle adds to, never removes, what an earlier one found.
"""
from __future__ import annotations

import base64
import csv
import hashlib
import io
import json
import math
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "data" / "media"
IMG = ROOT / "web" / "media" / "p"
OK_LICENSE = ("KOGL-1", "KOGL-0", "CC0", "Public domain", "PD", "CC BY", "CC BY-SA", "Attribution", "FAL", "GFDL", "KOGL Type 1")
PRIORITY = {"heritage": ("khs", "tour", "commons"), "landmark": ("tour", "khs", "commons"), "local": ("tour", "khs", "commons")}


MAX_SIDE, QUALITY = 360, 60  # the map shows photos in a ~300 px panel; keeps web/media small for Pages


def shrink(data):
    from PIL import Image
    im = Image.open(io.BytesIO(data))
    im.thumbnail((MAX_SIDE, MAX_SIDE))
    out = io.BytesIO()
    im.save(out, "WEBP", quality=QUALITY, method=6)
    return out.getvalue() if out.tell() < len(data) else data


def Image_size(data):
    from PIL import Image
    return Image.open(io.BytesIO(data)).size


def km(a, b):
    return math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 111 * math.cos(math.radians(a[0])))


def merge(paths):
    res = {}
    for p in paths:
        d = json.loads(pathlib.Path(p).read_text())
        for r in d["rows"]:
            o = res.setdefault(r["pid"], {"pid": r["pid"], "photos": {}, "facts": {}, "checks": {}, "meta": {}})
            for ph in r.get("photos", []):
                o["photos"].setdefault(ph["source"], ph)
            for f in r.get("facts", []):
                o["facts"][(f["source"], f["field"])] = f
            for c in r.get("checks", []):
                o["checks"][(c["source"], c["url"])] = c
            for k in ("tour", "khs_name", "khs_nuri", "khs_images", "commons_license"):
                if r.get(k) is not None: o["meta"][k] = r[k]
    return res


def write_csv(name, rows, cols):
    with open(OUT / f"{name}.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        for r in rows: w.writerow(r)


LIC = {"KOGL-1": "공공누리 제1유형", "KOGL-0": "공공누리 제0유형", "KOGL Type 1": "공공누리 제1유형"}
DESC_ORDER = ("khs", "tour", "kowiki")
# names the site never prints (tests/specs/e2e/surround.spec.js); a description that uses one in another sense, like
# 울주 목도's old name 죽도(竹島), loses the hanja in brackets, and anything else that still matches is left out
BANNED = re.compile(r"일본해|Sea of Japan|Japan Sea|다케시마|竹島|Takeshima|Liancourt|리앙쿠르", re.I)


def clean_web(t):
    t = re.sub(r"\([^)]*?(?:竹島)[^)]*?\)", "", t or "")
    return "" if BANNED.search(t) else t


def write_web(places, photos, facts):
    """web/data/media.json for the map (web/js/media.js): per place its primary photo with credit, a short description
    with its source, and a few dated facts. Landmarks and attractions are keyed by name (as in landmarks.json), 국가유산
    by "h:" + name (as in layers.json sites)."""
    ph = {p["pid"]: p for p in photos if p["primary"]}
    fx = {}
    for f in facts: fx.setdefault(f["pid"], []).append(f)
    out = {}
    for pl in places:
        m, p, fs = {}, ph.get(pl["pid"]), fx.get(pl["pid"], [])
        if p:
            lic = LIC.get(p["license"], p["license"])
            who = p["author"] if p["author"] and p["author"] != p["source_name"] else ""
            m["p"] = p["path"]; m["w"] = p["w"]; m["h"] = p["h"]
            m["c"] = clean_web(" · ".join(x for x in (who, lic, p["source_name"]) if x)) or f"{lic} · {p['source_name']}"
            m["u"] = p["page_url"]
        for src in DESC_ORDER:
            d = next((f for f in fs if f["source"] == src and f["field"] == "설명"), None)
            if d:
                t = clean_web(d["value"].strip())
                if not t: continue
                cut = t[:150]
                if len(t) > 150: cut = cut[: max(cut.rfind(". "), cut.rfind("다."), 90) + 1].rstrip() + " …"
                m["d"] = cut; m["ds"] = d["source_name"].replace(" 국가유산검색 오픈API", "").replace(" TourAPI", ""); m["du"] = d["source_url"]
                m["dl"] = LIC.get(d["license"], d["license"])
                if m["du"] == m.get("u"): del m["du"]  # same page as the photo's
                break
        keep = [("지정일", "지정"), ("시대", "시대"), ("소재지", "소재지")]
        row = []
        for field, label in keep:
            f = next((f for f in fs if f["field"] == field and f["source"] in ("khs", "tour")), None)
            if f:
                v = f["value"]
                if field == "지정일" and re.fullmatch(r"\d{8}", v): v = f"{v[:4]}.{int(v[4:6])}.{int(v[6:])}."
                if clean_web(v): row.append([label, v[:60]])
        if row: m["f"] = row
        if not m: continue
        out[("h:" if pl["group"] == "heritage" else "") + pl["name"]] = m
    assert not BANNED.search(json.dumps(out, ensure_ascii=False)), "banned name in media.json"
    doc = {"note": "scripts/media/ingest.py — 장소 사진(작성자·라이선스)과 출처가 붙은 설명. data/media/*.parquet 의 요약", "items": out}
    (ROOT / "web" / "data" / "media.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")))
    print(f"web/data/media.json: {len(out)} places")


def main():
    bundles = sys.argv[1:] or sorted(str(p) for p in (ROOT / "raw" / "media" / "bundles").glob("*.json"))
    if not bundles: sys.exit("no bundles: pass kk_media_*.json files")
    OUT.mkdir(parents=True, exist_ok=True)
    IMG.mkdir(parents=True, exist_ok=True)
    targets = json.loads((ROOT / "scripts" / "media" / "targets.json").read_text())["rows"]
    res = merge(bundles)
    places, photos, facts, checks = [], [], [], []
    keep = set()
    for t in targets:
        r = res.get(t["pid"], {"photos": {}, "facts": {}, "checks": {}, "meta": {}})
        # photos
        prim = None
        for src in PRIORITY[t["group"]]:
            ph = r["photos"].get(src)
            if not ph or not ph.get("license", "").startswith(OK_LICENSE): continue
            pid_hash = hashlib.sha1(f"{t['pid']}|{src}".encode()).hexdigest()[:12]
            rel = f"media/p/{pid_hash}.webp"
            data = shrink(base64.b64decode(ph["webp"]))
            (ROOT / "web" / rel).write_bytes(data)
            keep.add(pid_hash)
            prim = prim or rel
            photos.append(dict(pid=t["pid"], path=rel, primary=rel == prim, source=src, source_name=ph["source_name"], license=ph["license"],
                               license_url=ph.get("license_url", ""), author=ph.get("author", ""), credit=ph.get("credit", ""),
                               caption=ph.get("caption", ""), file_url=ph["file_url"], page_url=ph["page_url"], w=Image_size(data)[0], h=Image_size(data)[1],
                               bytes=len(data), retrieved=ph["retrieved"]))
        for f in r["facts"].values():
            facts.append(dict(pid=t["pid"], **{k: f.get(k, "") for k in ("field", "value", "source", "source_name", "source_url", "license", "retrieved")}))
        for c in r["checks"].values():
            checks.append(dict(pid=t["pid"], source=c["source"], url=c["url"], found=c.get("found", False), snippet=c.get("snippet", ""),
                               error=c.get("error", "") or ("empty page" if c.get("empty") else ""), retrieved=c["retrieved"]))
        # how the place's existence and name are backed
        by = []
        if any(c.get("found") for c in r["checks"].values()): by.append("municipal")
        if r["meta"].get("tour"): by.append("tourapi")
        if t.get("khs") and r["meta"].get("khs_name"): by.append("khs")
        if t.get("wd"): by.append("wikidata")
        # the official coordinate, where one exists, against the one on the map
        off = None
        if t["group"] != "heritage":
            for f in r["facts"].values():
                if f["field"] == "좌표": off = tuple(map(float, f["value"].split(",")))
        dist = round(km((t["lat"], t["lon"]), off), 2) if off and t.get("lat") else ""
        places.append(dict(pid=t["pid"], group=t["group"], name=t["name"], city=t.get("city") or "", cat=t["cat"], lat=t.get("lat"), lon=t.get("lon"),
                           src=t.get("src", ""), verified_before=t.get("verified", ""), verified_by="+".join(by),
                           khs_key="-".join(t["khs"]) if t.get("khs") else "", wikidata=t.get("wd", {}).get("qid", ""),
                           kowiki=t.get("wd", {}).get("kowiki", ""), tour_contentid=(r["meta"].get("tour") or {}).get("contentid", ""),
                           wiki_coord_km=dist, photo=prim or "", photo_count=sum(1 for p in photos if p["pid"] == t["pid"])))
    for f in IMG.glob("*.webp"):  # photos no longer chosen
        if f.stem not in keep: f.unlink()
    pc = ["pid", "group", "name", "city", "cat", "lat", "lon", "src", "verified_before", "verified_by", "khs_key", "wikidata", "kowiki",
          "tour_contentid", "wiki_coord_km", "photo", "photo_count"]
    write_csv("places", places, pc)
    write_web(places, photos, facts)
    write_csv("photos", photos, list(photos[0]) if photos else ["pid"])
    write_csv("facts", facts, ["pid", "field", "value", "source", "source_name", "source_url", "license", "retrieved"])
    write_csv("checks", checks, ["pid", "source", "url", "found", "snippet", "error", "retrieved"])
    try:
        import duckdb
        for n in ("places", "photos", "facts", "checks"):
            duckdb.sql(f"COPY (SELECT * FROM read_csv_auto('{OUT / (n + '.csv')}', all_varchar=false)) TO '{OUT / (n + '.parquet')}' (FORMAT parquet)")
    except ImportError:
        print("duckdb not installed: CSV only (uv run --with duckdb …)")
    # summary
    g = {}
    for p in places:
        s = g.setdefault(p["group"], {"n": 0, "photo": 0, "backed": 0})
        s["n"] += 1; s["photo"] += bool(p["photo"]); s["backed"] += bool(p["verified_by"])
    mb = sum(p["bytes"] for p in photos) / 1e6
    print(f"places {len(places)}  photos {len(photos)} ({mb:.1f} MB)  facts {len(facts)}  checks {len(checks)}")
    for k, s in g.items(): print(f"  {k:9} {s['n']:5}  with photo {s['photo']:5}  backed by a source {s['backed']:5}")
    loc = [p for p in places if p["group"] == "local"]
    print("  local (PR 33):", {k: sum(1 for p in loc if k in p["verified_by"]) for k in ("municipal", "tourapi", "khs", "wikidata")},
          "none:", sum(1 for p in loc if not p["verified_by"]))


if __name__ == "__main__":
    main()
