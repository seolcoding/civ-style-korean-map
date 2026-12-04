"""Is each 시군구 attraction really on the official page it was taken from? → raw/media/bundles/kk_media_pages_<date>.json

  uv run python scripts/media/check_pages.py            # needs a Korean network: go.kr sites drop overseas IPs

For every target with a `src` (scripts/local_attractions.json, PR 33) fetch that page once, strip the markup and look
for the place's name (also without the town prefix: "영주 부석사" → "부석사"). A hit keeps a short snippet around the
name as evidence. The output is a bundle in the same shape collect.js writes, so ingest.py reads both.
"""
from __future__ import annotations

import concurrent.futures as cf
import datetime
import html
import json
import pathlib
import re
import time
from urllib.parse import urlparse

import requests

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "raw" / "media" / "bundles"
UA = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36",
      "Accept-Language": "ko-KR,ko;q=0.9"}
now = lambda: datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
key = lambda s: re.sub(r"\(.*?\)|[\s·\-]", "", s or "")


def text_of(url):
    r = requests.get(url, headers=UA, timeout=25, allow_redirects=True)
    raw = r.content
    enc = r.encoding if "charset" in r.headers.get("content-type", "").lower() else None
    m = re.search(rb"<meta[^>]+charset=[\"']?([\w-]+)", raw[:4000], re.I)
    enc = enc or (m.group(1).decode() if m else None) or r.apparent_encoding or "utf-8"
    h = raw.decode(enc, errors="replace")
    h = re.sub(r"(?is)<script.*?</script>|<style.*?</style>", " ", h)
    t = html.unescape(re.sub(r"<[^>]+>", " ", h))
    return r.status_code, r.url, re.sub(r"\s+", " ", t)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    targets = [t for t in json.loads((ROOT / "scripts" / "media" / "targets.json").read_text())["rows"] if t.get("src")]
    urls = sorted({t["src"] for t in targets})
    pages = {}

    def get(u):
        time.sleep(0.3)
        try:
            return u, text_of(u)
        except Exception as e:  # noqa: BLE001
            return u, (0, u, "ERR " + str(e)[:150])

    # one request at a time per site, several sites in parallel
    by_host = {}
    for u in urls: by_host.setdefault(urlparse(u).netloc, []).append(u)
    with cf.ThreadPoolExecutor(8) as ex:
        for res in ex.map(lambda us: [get(u) for u in us], by_host.values()):
            for u, v in res: pages[u] = v
    rows = []
    for t in targets:
        st, final, text = pages[t["src"]]
        err = text if text.startswith("ERR ") else ("" if st == 200 else f"HTTP {st}")
        body = "" if err else text
        town = re.sub(r"(특별자치)?[시군구]$", "", (t.get("city") or "").split()[-1])
        nm = key(t["name"]); alt = nm[len(town):] if town and nm.startswith(town) else nm
        flat = key(body)
        hit = bool(body) and (nm in flat or (len(alt) >= 3 and alt in flat))
        snip = ""
        if hit:
            for n in (t["name"], t["name"].replace(" ", ""), t["name"][len(town):].strip() if t["name"].startswith(town) else t["name"]):
                i = body.find(n)
                if i >= 0: snip = body[max(0, i - 30): i + 90].strip(); break
        rows.append({"pid": t["pid"], "photos": [], "facts": [], "checks": [{"source": "municipal", "url": t["src"], "final_url": final,
                     "found": hit, "snippet": snip, "error": err, "empty": not body and not err, "retrieved": now()}]})
    f = OUT / f"kk_media_pages_{datetime.date.today():%Y%m%d}.json"
    f.write_text(json.dumps({"stage": "pages", "saved": now(), "rows": rows}, ensure_ascii=False))
    n_ok = sum(r["checks"][0]["found"] for r in rows)
    n_err = sum(bool(r["checks"][0]["error"]) for r in rows)
    print(f"{f}: {len(rows)} places, name found on page {n_ok}, page error {n_err}, {len(urls)} pages")


if __name__ == "__main__":
    main()
