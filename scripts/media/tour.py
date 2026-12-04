"""한국관광공사 TourAPI 4.0 (KorService2) → raw/media/bundles/kk_media_tour_<date>.json

  uv run python scripts/media/tour.py            # needs a Korean network (apis.data.go.kr drops overseas IPs)

Key: PUBLIC_DATA_API_KEY (the data.go.kr "Encoding" key) from the environment or the repo's .env. It is never written
to the output or printed. The key needs 활용신청 for "한국관광공사_국문 관광정보 서비스_GW" (data.go.kr error 30 otherwise).

For every landmark and 시군구 attraction in scripts/media/targets.json: searchKeyword2 by name → nearest hit within 3 km
→ detailCommon2 (overview, homepage) and detailImage2 (photos). Only photos marked cpyrhtDivCd=Type1 (공공누리 제1유형)
are kept, resized to WebP here. Output has the same shape as collect.js bundles, so ingest.py reads it.
"""
from __future__ import annotations

import base64
import concurrent.futures as cf
import datetime
import io
import json
import math
import os
import pathlib
import re
import sys
import time

import requests
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "raw" / "media" / "bundles"
BASE = "https://apis.data.go.kr/B551011/KorService2"
now = lambda: datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
KEY = None


def key():
    k = os.environ.get("PUBLIC_DATA_API_KEY")
    env = ROOT / ".env"
    if not k and env.exists():
        for line in env.read_text().splitlines():
            if line.startswith("PUBLIC_DATA_API_KEY="):
                k = line.split("=", 1)[1].strip().strip('"')
    if not k: sys.exit("PUBLIC_DATA_API_KEY is not set (environment or .env)")
    return k


def call(op, **p):
    q = "&".join(f"{a}={requests.utils.quote(str(b))}" for a, b in p.items())
    url = f"{BASE}/{op}?serviceKey={KEY}&MobileOS=ETC&MobileApp=civmap&_type=json&{q}"  # the key is URL-encoded already
    for attempt in range(3):
        try:
            r = requests.get(url, timeout=30)
        except Exception as e:  # noqa: BLE001
            if attempt == 2: raise RuntimeError(f"{op}: {type(e).__name__}") from None
            time.sleep(2); continue
        if r.text.lstrip().startswith("<"):
            code = re.findall(r"<returnReasonCode>(\d+)<", r.text) or re.findall(r"<resultCode>(\d+)<", r.text)
            raise RuntimeError(f"{op}: data.go.kr error {code[0] if code else r.status_code}")
        try:
            j = r.json()
        except ValueError:
            raise RuntimeError(f"{op}: HTTP {r.status_code}, not JSON") from None
        if "response" not in j:  # gateway errors come back as JSON too: {"resultCode": "30", ...} or a header block
            code = j.get("resultCode") or j.get("returnReasonCode") or re.findall(r'"(?:resultCode|returnReasonCode)"\s*:\s*"?(\d+)', r.text)[:1] or r.status_code
            raise RuntimeError(f"{op}: data.go.kr error {code[0] if isinstance(code, list) else code}")
        body = j["response"]["body"]
        items = body.get("items") or {}
        v = items.get("item", []) if isinstance(items, dict) else []
        return v if isinstance(v, list) else [v]


def km(a, b):
    return math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 111 * math.cos(math.radians(a[0])))


def webp(url):
    r = requests.get(url.replace("http://", "https://"), timeout=30)
    r.raise_for_status()
    im = Image.open(io.BytesIO(r.content)).convert("RGB")
    sw, sh = im.size
    im.thumbnail((480, 480))
    b = io.BytesIO()
    im.save(b, "WEBP", quality=70)
    return {"webp": base64.b64encode(b.getvalue()).decode(), "w": im.size[0], "h": im.size[1], "src_w": sw, "src_h": sh}


def clean(s):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", s or "")).strip()


def one(t):
    r = {"pid": t["pid"], "photos": [], "facts": [], "checks": []}
    town = re.sub(r"(특별자치)?[시군구]$", "", (t.get("city") or "").split()[-1]) if t.get("city") else ""
    word = t["name"][len(town) + 1:] if town and t["name"].startswith(town + " ") else t["name"]
    hits = [h for h in call("searchKeyword2", numOfRows=20, pageNo=1, arrange="A", keyword=word) if h.get("mapy")]
    hits = sorted(((km((t["lat"], t["lon"]), (float(h["mapy"]), float(h["mapx"]))), h) for h in hits), key=lambda x: x[0])
    if not hits or hits[0][0] > 3: return r
    d, h = hits[0]
    r["tour"] = {"contentid": h["contentid"], "title": h["title"], "km": round(d, 2)}
    page = f"https://korean.visitkorea.or.kr/detail/ms_detail.do?cotid={h['contentid']}"
    src = dict(source="tour", source_name="한국관광공사 TourAPI", source_url=page, license="KOGL-1", retrieved=now())
    c = (call("detailCommon2", contentId=h["contentid"]) or [{}])[0]
    home = re.findall(r'href="([^"]+)"', c.get("homepage") or "")
    for field, v in (("설명", c.get("overview")), ("소재지", " ".join(x for x in (h.get("addr1"), h.get("addr2")) if x)),
                     ("누리집", home[0] if home else "")):
        if v: r["facts"].append({"field": field, "value": clean(v)[:1500], **src})
    r["facts"].append({"field": "좌표", "value": f"{h['mapy']},{h['mapx']}", **src})
    imgs = call("detailImage2", contentId=h["contentid"], imageYN="Y", numOfRows=10, pageNo=1)
    cands = [{"originimgurl": h.get("firstimage"), "cpyrhtDivCd": h.get("cpyrhtDivCd"), "imgname": h["title"]}] + imgs
    for p in cands:
        if p.get("originimgurl") and re.search(r"Type1", p.get("cpyrhtDivCd") or "", re.I):
            try:
                r["photos"].append({"source": "tour", "source_name": "한국관광공사", "file_url": p["originimgurl"], "page_url": page,
                                    "caption": p.get("imgname") or h["title"], "license": "KOGL-1", "author": "한국관광공사",
                                    "retrieved": now(), **webp(p["originimgurl"])})
                break
            except Exception:  # noqa: BLE001
                continue
    return r


def main():
    global KEY
    KEY = key()
    OUT.mkdir(parents=True, exist_ok=True)
    targets = [t for t in json.loads((ROOT / "scripts" / "media" / "targets.json").read_text())["rows"]
               if t["group"] in ("landmark", "local") and t.get("lat")]
    one(targets[0])  # fails fast on a key / 활용신청 problem
    rows, errs = [], []
    with cf.ThreadPoolExecutor(4) as ex:
        futs = {ex.submit(one, t): t for t in targets}
        for f in cf.as_completed(futs):
            try:
                rows.append(f.result())
            except Exception as e:  # noqa: BLE001
                errs.append([futs[f]["pid"], str(e)[:120]])
    f = OUT / f"kk_media_tour_{datetime.date.today():%Y%m%d}.json"
    f.write_text(json.dumps({"stage": "tour", "saved": now(), "rows": rows, "log": errs}, ensure_ascii=False))
    print(f"{f}: {len(rows)} places, matched {sum('tour' in r for r in rows)}, "
          f"with photo {sum(bool(r['photos']) for r in rows)}, errors {len(errs)}")


if __name__ == "__main__":
    main()
