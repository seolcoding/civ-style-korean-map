"""Fetch 국가지정 국가유산 (국가유산청 open API, no key) with coordinates and official 분류 → raw/heritage/<kind>.json.

Two calls per site: the list (SearchKindOpenapiList: 종목, name, 좌표) and the detail (SearchKindOpenapiDt), which adds
the official four-level 분류 (gcodeName > bcodeName > mcodeName > scodeName, e.g. 유적건조물 > 종교신앙 > 불교 > 탑),
the era (ccceName) and the address (ccbaLcad). scripts/layers.py turns the 분류 into each site's map pictogram
(web/js/heritagetypes.js) and scripts/heritage_geocode.py places sites listed without coordinates from the address.

www.khs.go.kr refuses connections from outside Korea (TLS reset), so run this from a Korean network. Where that is not
possible, run the same two calls from a browser on a Korean network and import its export:
    python scripts/heritage.py --import khs_heritage.json      # {"cols": [...], "rows": [[...], ...]}
"""
import json, pathlib, sys, xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
import requests

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "raw" / "heritage"
OUT.mkdir(parents=True, exist_ok=True)
KINDS = {"11": "국보", "12": "보물", "13": "사적", "15": "명승", "16": "천연기념물", "17": "국가민속문화유산"}
LIST = "https://www.khs.go.kr/cha/SearchKindOpenapiList.do"
DETAIL = "https://www.khs.go.kr/cha/SearchKindOpenapiDt.do"
DETAIL_FIELDS = ["gcodeName", "bcodeName", "mcodeName", "scodeName", "ccceName", "ccbaLcad"]
# the browser export's short column names → the API's own
EXPORT_COLS = {"kdcd": "ccbaKdcd", "asno": "ccbaAsno", "ctcd": "ccbaCtcd", "cncl": "ccbaCncl", "name": "ccbaMnm1",
               "ctcdNm": "ccbaCtcdNm", "sgg": "ccsiName", "lon": "longitude", "lat": "latitude", "gcode": "gcodeName",
               "bcode": "bcodeName", "mcode": "mcodeName", "scode": "scodeName", "era": "ccceName", "addr": "ccbaLcad"}


def _items(xml):
    root = ET.fromstring(xml)
    return root, [{c.tag: (c.text or "").strip() for c in it} for it in root.findall("item")]


def detail(x):
    r = requests.get(DETAIL, params={k: x[k] for k in ("ccbaKdcd", "ccbaAsno", "ccbaCtcd")}, timeout=60)
    _, got = _items(r.content)
    return {k: got[0].get(k, "") for k in DETAIL_FIELDS} if got else {}


def fetch(kind):
    f = OUT / f"{kind}.json"
    if f.exists():
        return json.loads(f.read_text())
    items, page = [], 1
    while True:
        r = requests.get(LIST, params={"ccbaKdcd": kind, "pageUnit": 500, "pageIndex": page}, timeout=120)
        root, got = _items(r.content)
        items += got
        total = int(root.findtext("totalCnt") or 0)
        if not got or len(items) >= total:
            break
        page += 1
    live = [x for x in items if x.get("ccbaCncl") == "N"]
    with ThreadPoolExecutor(8) as ex:
        for x, d in zip(live, ex.map(detail, live)):
            x.update(d)
    f.write_text(json.dumps(items, ensure_ascii=False))
    return items


def import_export(path):
    d = json.loads(pathlib.Path(path).read_text())
    by_kind = {}
    for row in d["rows"]:
        x = {EXPORT_COLS[c]: v for c, v in zip(d["cols"], row)}
        by_kind.setdefault(x["ccbaKdcd"], []).append(x)
    for k, items in by_kind.items():
        (OUT / f"{k}.json").write_text(json.dumps(items, ensure_ascii=False))
        print("imported", k, KINDS.get(k), len(items))


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--import":
        import_export(sys.argv[2])
        sys.exit()
    for k, nm in KINDS.items():
        it = fetch(k)
        live = [x for x in it if x.get("ccbaCncl") == "N"]
        geo = [x for x in live if x.get("latitude") not in ("", "0")]
        print(k, nm, len(it), "live", len(live), "with coords", len(geo))
