"""Fetch 국가지정 국가유산 (국가유산청 open API, no key) with coordinates → raw/heritage/<kind>.json."""
import json, pathlib, xml.etree.ElementTree as ET
import requests

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "raw" / "heritage"
OUT.mkdir(parents=True, exist_ok=True)
KINDS = {"11": "국보", "12": "보물", "13": "사적", "15": "명승", "16": "천연기념물", "17": "국가민속문화유산"}
URL = "https://www.khs.go.kr/cha/SearchKindOpenapiList.do"


def fetch(kind):
    f = OUT / f"{kind}.json"
    if f.exists():
        return json.loads(f.read_text())
    items, page = [], 1
    while True:
        r = requests.get(URL, params={"ccbaKdcd": kind, "pageUnit": 500, "pageIndex": page}, timeout=120)
        root = ET.fromstring(r.content)
        got = root.findall("item")
        for it in got:
            d = {c.tag: (c.text or "").strip() for c in it}
            items.append(d)
        total = int(root.findtext("totalCnt") or 0)
        if not got or len(items) >= total:
            break
        page += 1
    f.write_text(json.dumps(items, ensure_ascii=False))
    return items


if __name__ == "__main__":
    for k, nm in KINDS.items():
        it = fetch(k)
        live = [x for x in it if x.get("ccbaCncl") == "N"]
        geo = [x for x in live if x.get("latitude") not in ("", "0")]
        print(k, nm, len(it), "live", len(live), "with coords", len(geo))
