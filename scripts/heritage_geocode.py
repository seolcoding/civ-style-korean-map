"""Place 국가유산 that 국가유산청 lists without coordinates (latitude 0 or empty) from their official address.

국가유산청 gives an address (ccbaLcad) for almost every site even where it has no point. This looks each one up in
OpenStreetMap Nominatim (1 request a second, cached): first the site itself by name inside its 시군구, then the 읍면동·리
of its address. Results go to scripts/heritage_geocode.json, which scripts/layers.py reads; every entry says how it was
found (osm_name: the site's own OSM feature; village: the 리 or 동 it lies in, within a few km; area: only its
읍·면, so up to ten km off).

Skipped: species listed nationwide (전국일원), addresses that name only a 시군구, and fossils kept at the
천연기념물센터 in Daejeon, whose address is not where they were found.

usage: python scripts/heritage_geocode.py            # uses raw/heritage/*.json from scripts/heritage.py
"""
import json, pathlib, re, time, urllib.error, urllib.parse, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / "raw" / "heritage"
OUT = ROOT / "scripts" / "heritage_geocode.json"
KINDS = {"13": "사적", "15": "명승", "16": "천연기념물", "11": "국보"}
UA = "civ-style-korean-map heritage geocoder (https://github.com/seolcoding/civ-style-korean-map)"
SIDO = {"서울": "서울특별시", "부산": "부산광역시", "대구": "대구광역시", "인천": "인천광역시", "광주": "광주광역시", "대전": "대전광역시",
        "울산": "울산광역시", "세종": "세종특별자치시", "경기": "경기도", "강원": "강원", "충북": "충청북도", "충남": "충청남도",
        "전북": "전북", "전남": "전라남도", "경북": "경상북도", "경남": "경상남도", "제주": "제주특별자치도"}


_seen = {}


def nominatim(q):
    if q in _seen:
        return _seen[q]
    _seen[q] = _nominatim(q)
    return _seen[q]


def _nominatim(q):
    url = "https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode(
        {"q": q, "format": "json", "limit": 5, "countrycodes": "kr", "accept-language": "ko"})
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    for wait in (30, 60, 120, 240, 0):
        time.sleep(1.5)
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError:  # rate limited: back off
            if not wait:
                raise
            time.sleep(wait)


def admin_parts(addr):
    """시군구 and the 읍면동·리 words of an address ('강원 영월군 영월읍 정양리 산1-1번지 외' → ('영월군', ['영월읍', '정양리']))"""
    a = re.sub(r"\(.*?\)", " ", addr)
    words = a.split()
    sgg, rest = None, []
    for w in words:
        if sgg is None and re.fullmatch(r"[가-힣]+(시|군|구)", w) and not re.search(r"(특별|광역|자치)시$", w):
            sgg = w
            continue
        if sgg and re.fullmatch(r"[가-힣0-9]+(읍|면|동|리|가)", w):
            rest.append(w)
        elif sgg and rest:
            break
    # 'OO시 OO구' — keep the 구 as part of the area
    m = re.search(r"([가-힣]+시)\s+([가-힣]+구)\b", a)
    if m and sgg == m.group(1):
        sgg = m.group(2)
        rest = [r for r in rest if r != m.group(2)]
    return sgg, rest


def bare_name(name):
    n = re.sub(r"\(.*?\)", "", name)
    n = re.sub(r"^제\d로 직봉 - ", "", n)
    n = re.sub(r"^[가-힣]{2}\s(?=\S)", "", n)  # leading place word
    n = re.sub(r"\s*일원$", "", n)
    return n.strip()


def locate(rec):
    addr = rec.get("ccbaLcad", "")
    if not addr or "전국" in addr or "일원" == addr.strip() or "천연기념물센터" in addr:
        return None
    sgg, rest = admin_parts(addr)
    if not sgg:
        return None
    paren = re.findall(r"\(([^)]*)\)", addr)
    bare = bare_name(rec["ccbaMnm1"])
    names = [bare, re.sub(r"\s*유적$", "", bare)]
    first = bare.split()[0] if bare.split() else ""
    if first != bare and re.search(r"(산|봉|성|사|섬|도)$", first):  # '석성산 봉수 유적' → the peak it stands on
        names.append(first)
    for p in paren:  # '(진부면, 상원사)' — a temple or museum named in the address
        names += [w.strip() for w in p.split(",")[1:] if w.strip()]
    names += re.findall(r"[가-힣]+(?:박물관|전시관|기념관)", re.sub(r"\(.*?\)", " ", addr))
    for nm in dict.fromkeys(names):
        if len(nm) < 2:
            continue
        for hit in nominatim(f"{nm} {sgg}"):
            if sgg in hit.get("display_name", "") and hit.get("class") not in ("highway", "boundary"):
                return {"lat": round(float(hit["lat"]), 5), "lon": round(float(hit["lon"]), 5), "how": "osm_name", "q": f"{nm} {sgg}"}
    if not rest:
        return None
    for k in range(len(rest), 0, -1):
        q = f"{sgg} {' '.join(rest[:k])}"
        for hit in nominatim(q):
            if sgg in hit.get("display_name", ""):
                how = "village" if re.search(r"(동|리|가)$", rest[k - 1]) else "area"
                return {"lat": round(float(hit["lat"]), 5), "lon": round(float(hit["lon"]), 5), "how": how, "q": q}
    return None


def main():
    cache = json.loads(OUT.read_text())["items"] if OUT.exists() else {}
    for k, kind in KINDS.items():
        for rec in json.loads((RAW / f"{k}.json").read_text()):
            if rec.get("ccbaCncl") != "N":
                continue
            try:
                ok = 33 < float(rec["latitude"]) < 39
            except (KeyError, ValueError):
                ok = False
            key = f"{k}-{rec['ccbaAsno']}-{rec['ccbaCtcd']}"
            if ok or key in cache:
                continue
            got = locate(rec)
            cache[key] = {"name": rec["ccbaMnm1"], "kind": kind, "addr": rec.get("ccbaLcad", ""), **(got or {"how": None})}
            print(kind, rec["ccbaMnm1"], "→", got and got["how"], got and got["q"])
            OUT.write_text(json.dumps({"note": __doc__.strip().splitlines()[0], "items": cache}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
