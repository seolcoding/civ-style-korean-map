"""Collect logos for cities (시군구 CI/심벌, 광역시 포함), universities, listed companies and public institutions.

Sources, in order of preference:
  cities        kowiki infobox 휘장/로고/상징 → Commons "Emblem/Symbol/Logo/Seal of X.svg" guessed from
                the infobox flag name → Wikidata P154/P94/P158 → the municipal flag (시기/군기, P41)
  universities  Wikidata P154 (logo) → kowiki infobox 로고/상징/휘장 → P158 (seal) / P94
  institutions  same as universities; the list (상장 대기업 본사·사업장, 혁신도시 이전 공공기관 등) is the
                hand-curated scripts/institutions.json. Their map positions go to web/data/institutions.json.
  universities and institutions without a Commons logo fall back to the icon their official website
  (Wikidata P856) publishes (apple-touch-icon / icon link / favicon ≥ 32 px), marked source="website".

Only files hosted on Wikimedia Commons are used, so every logo carries a Commons description page,
licence and author, all written to web/data/logos.json. Files that exist only on ko.wikipedia
(non-free, fair use) are skipped on purpose.

Images are saved as PNG thumbnails (fit in --size px) under web/assets/logos/<kind>/<Q-id | city id | metro-…>.png.
Re-running is cheap: API answers are cached in raw/logos/ and existing PNGs are kept unless the
source file changed or --force is given.

  uv run python scripts/logos.py                       # everything
  uv run python scripts/logos.py --only institutions   # one kind
  uv run python scripts/logos.py --force --refresh     # re-download, ignore API cache
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import html
import json
import re
import time
from pathlib import Path

import requests
import urllib3
from io import BytesIO
from PIL import Image

urllib3.disable_warnings()

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
OUT_DIR = WEB / "assets" / "logos"
MANIFEST = WEB / "data" / "logos.json"
PLACES = WEB / "data" / "institutions.json"
CACHE = ROOT / "raw" / "logos"
UA = {"User-Agent": "korea-civ-logo-collector/0.1 (personal non-commercial map project)"}
KOWIKI = "https://ko.wikipedia.org/w/api.php"
WIKIDATA = "https://www.wikidata.org/w/api.php"
COMMONS = "https://commons.wikimedia.org/w/api.php"

# cities whose plain name is ambiguous or not the kowiki title
CITY_TITLES = {
    "41610": ["광주시 (경기도)"],
    "48820": ["고성군 (경상남도)"],
    "51820": ["고성군 (강원특별자치도)", "고성군 (강원도)"],
}
METRO_FULL = {"서울": "서울특별시", "부산": "부산광역시", "대구": "대구광역시", "인천": "인천광역시", "광주": "광주광역시",
              "대전": "대전광역시", "울산": "울산광역시"}
EMBLEM_FIELDS = ["휘장", "로고", "상징", "심벌", "심볼", "문장", "엠블럼", "상징물", "logo", "emblem", "seal"]
FLAG_FIELDS = ["시기", "군기", "구기", "도기", "기", "깃발", "flag"]
# university facility names that are departments or buildings, not institutions
UNIV_SKIP = re.compile(r"^(경영대학|대학본부|생명자원과학대학|국제대학|사회과학대학|미술대학교|대학원학생회관|의과대학|인문대학|소프트웨어중심대학|조계사|동산불교|서대문교회)")


# ---------------------------------------------------------------- http + cache
session = requests.Session()
session.headers.update(UA)
REFRESH = False


def api(url: str, params: dict) -> dict:
    params = {**params, "format": "json", "formatversion": 2}
    key = hashlib.sha1((url + json.dumps(params, sort_keys=True, ensure_ascii=False)).encode()).hexdigest()
    f = CACHE / "api" / f"{key}.json"
    if f.exists() and not REFRESH:
        return json.loads(f.read_text())
    for attempt in range(8):
        r = session.get(url, params=params, timeout=30)
        if r.status_code == 429 or r.status_code >= 500:
            wait = float(r.headers.get("Retry-After") or 0) or min(60, 2 ** attempt * 3)
            print(f"   {r.status_code} from {url.split('/')[2]}, waiting {wait:.0f}s")
            time.sleep(wait)
            continue
        r.raise_for_status()
        data = r.json()
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(json.dumps(data, ensure_ascii=False))
        time.sleep(1.0)
        return data
    raise RuntimeError(f"gave up on {url} after repeated 429/5xx")


def chunks(xs, n):
    for i in range(0, len(xs), n):
        yield xs[i:i + n]


# ---------------------------------------------------------------- kowiki + wikidata lookups
def kowiki_pages(titles: list[str]) -> dict[str, dict]:
    """title → {title, qid, wikitext} following redirects."""
    out = {}
    for batch in chunks(sorted(set(titles)), 20):
        d = api(KOWIKI, dict(action="query", titles="|".join(batch), redirects=1, prop="pageprops|revisions",
                             ppprop="wikibase_item", rvprop="content", rvslots="main"))
        q = d.get("query", {})
        alias = {}
        for m in q.get("normalized", []) + q.get("redirects", []):
            alias[m["from"]] = m["to"]
        pages = {p["title"]: p for p in q.get("pages", []) if not p.get("missing")}
        for t in batch:
            tt = t
            for _ in range(3):
                tt = alias.get(tt, tt)
            p = pages.get(tt)
            if not p:
                continue
            text = (p.get("revisions") or [{}])[0].get("slots", {}).get("main", {}).get("content", "")
            if re.match(r"(?i)#(redirect|넘겨주기)", text) or re.search(r"\{\{\s*(동음이의|[Dd]isambig)", text[:3000]):
                continue
            out[t] = {"title": p["title"], "qid": p.get("pageprops", {}).get("wikibase_item"), "wikitext": text}
    return out


def infobox_files(wikitext: str, fields: list[str]) -> list[str]:
    head = wikitext[:6000]
    files = []
    for f in fields:
        for m in re.finditer(rf"^\s*\|\s*{re.escape(f)}\s*=\s*(.+)$", head, re.M | re.I):
            v = m.group(1).strip()
            v = re.sub(r"^\[\[(?:파일|File|그림|Image):", "", v, flags=re.I).split("|")[0].split("]]")[0].strip()
            if re.search(r"\.(svg|png|jpe?g|gif)$", v, re.I):
                files.append(v)
    return files


def wikidata_claims(qids: list[str]) -> dict[str, dict]:
    """qid → {P154: [...], ..., P856: [url], coord: (lat, lon) | None}"""
    out = {}
    for batch in chunks(sorted({q for q in qids if q}), 25):
        d = api(WIKIDATA, dict(action="wbgetentities", ids="|".join(batch), props="claims"))
        for qid, e in d.get("entities", {}).items():
            claims = e.get("claims", {})

            def vals(p):
                return [c["mainsnak"]["datavalue"]["value"] for c in claims.get(p, [])
                        if c.get("mainsnak", {}).get("datavalue") and c.get("rank") != "deprecated"]
            r = {p: vals(p) for p in ("P154", "P158", "P94", "P41", "P856")}
            coord = None
            for c in claims.get("P159", []):  # headquarters location → coordinate qualifier
                q = (c.get("qualifiers") or {}).get("P625")
                if q and q[0].get("datavalue"):
                    v = q[0]["datavalue"]["value"]
                    coord = (v["latitude"], v["longitude"])
                    break
            if not coord and vals("P625"):
                v = vals("P625")[0]
                coord = (v["latitude"], v["longitude"])
            r["coord"] = coord
            out[qid] = r
    return out


def infobox_urls(wikitext: str) -> list[str]:
    head = wikitext[:6000]
    out = []
    for m in re.finditer(r"^\s*\|\s*(?:웹사이트|홈페이지|누리집|website|url)\s*=\s*(.+)$", head, re.M | re.I):
        u = re.search(r"https?://[^\s|\]}]+", m.group(1))
        if u:
            out.append(u.group(0))
        else:
            d = re.search(r"\{\{\s*(?:URL|url)\s*\|\s*([^|}]+)", m.group(1))
            if d:
                out.append(("" if d.group(1).startswith("http") else "https://") + d.group(1).strip())
    return out


def commons_info(files: list[str], size: int) -> dict[str, dict]:
    """File name → imageinfo for files that exist on Commons (files local to ko.wikipedia are not found here)."""
    out = {}
    want = sorted({f.replace("_", " ") for f in files})
    for batch in chunks(want, 40):
        d = api(COMMONS, dict(action="query", titles="|".join("File:" + f for f in batch), redirects=1, prop="imageinfo",
                              iiprop="url|extmetadata|sha1|mime", iiurlwidth=size, iiurlheight=size,
                              iiextmetadatafilter="LicenseShortName|LicenseUrl|Artist|Credit|UsageTerms|AttributionRequired|Copyrighted"))
        q = d.get("query", {})
        alias = {}
        for m in q.get("normalized", []) + q.get("redirects", []):
            alias[m["from"]] = m["to"]
        pages = {p["title"]: p for p in q.get("pages", []) if not p.get("missing") and p.get("imageinfo")}
        for f in batch:
            t = "File:" + f
            for _ in range(3):
                t = alias.get(t, t)
            p = pages.get(t)
            if p:
                out[f] = {"title": p["title"], **p["imageinfo"][0]}
    return out


def strip_html(s: str) -> str:
    return html.unescape(re.sub(r"<[^>]+>", "", s or "")).strip()


# ---------------------------------------------------------------- targets
def norm_univ(name: str) -> str | None:
    n = re.sub(r"\(.*?\)", "", name).strip()
    n = n.replace("폴리택", "폴리텍").replace("캨퍼스", "캠퍼스").replace("방송통대학교", "방송통신대학교")
    n = re.sub(r"^C1\s+", "", n)
    if UNIV_SKIP.match(n):
        return None
    if n.startswith("방송통신대학교") or n.startswith("한국방송통신대학교"):
        return "한국방송통신대학교"
    if "폴리텍" in n:
        return "한국폴리텍대학"
    m = re.match(r"^(\S+?(?:대학원대학교|과학기술원|대학교|공업전문대학|대학))(?:\s|$|[A-Z0-9])", n.replace(" 대학교", "대학교") + " ")
    if not m or len(m.group(1)) <= 3:
        return None
    return m.group(1)


def load_targets(cities: list[dict]) -> dict[str, list[dict]]:
    tg: dict[str, list[dict]] = {"nation": [], "provinces": [], "cities": [], "universities": [], "institutions": []}
    # 대한민국: 정부 상징(태극), 없으면 국장
    tg["nation"].append({"key": "KR", "name": "대한민국", "titles": ["대한민국"], "stem": "korea",
                         "files": ["Emblem of the Government of the Republic of Korea.svg", "Emblem of South Korea.svg"]})
    for pv in json.loads((WEB / "data" / "provinces.json").read_text()):
        tg["provinces"].append({"key": pv["id"], "name": pv["name"], "titles": [pv["name"]], "stem": "prov-" + pv["id"]})
    metros = {}
    for c in cities:
        if c.get("metro"):
            full = METRO_FULL.get(c["metro"], c["metro"])
            short = c.get("short") or c["name"].split()[-1]
            titles = [f"{short} ({full})", short]
            metros.setdefault(c["metro"], full)
        else:
            titles = CITY_TITLES.get(c["id"], [c["name"]])
        tg["cities"].append({"key": c["id"], "name": c["name"], "titles": titles, "stem": c["id"]})
    for m, full in metros.items():
        tg["cities"].append({"key": "metro:" + m, "name": full, "titles": [full],
                             "stem": "metro-" + hashlib.sha1(m.encode()).hexdigest()[:8]})
    seen: dict[str, dict] = {}
    for c in cities:
        for u in c.get("universities", []):
            base = norm_univ(u["name"])
            if not base:
                continue
            e = seen.setdefault(base, {"key": base, "name": base, "titles": [base], "cities": [], "campuses": []})
            if c["id"] not in e["cities"]:
                e["cities"].append(c["id"])
            if u["name"] not in e["campuses"]:
                e["campuses"].append(u["name"])
    tg["universities"] = list(seen.values())
    for it in json.loads((ROOT / "scripts" / "institutions.json").read_text())["items"]:
        tg["institutions"].append({"key": it["name"], "name": it["name"], "titles": [it["kowiki"]], "type": it["type"],
                                   "industry": it["industry"], "sites": it["sites"], "website": it.get("website")})
    return tg


# ---------------------------------------------------------------- candidate files
def candidates(kind: str, page: dict | None, wd: dict | None, fixed: list[str] | None = None) -> list[tuple[str, str]]:
    """Ordered (Commons file, method) candidates. `fixed` files (named in the target) come first."""
    c: list[tuple[str, str]] = [(f, "지정 파일") for f in (fixed or [])]
    wt = page["wikitext"] if page else ""
    wd = wd or {}
    if kind in ("cities", "provinces"):
        c += [(f, "kowiki infobox 휘장/로고") for f in infobox_files(wt, EMBLEM_FIELDS)]
        flags = infobox_files(wt, FLAG_FIELDS) + wd.get("P41", [])
        for fl in flags:
            m = re.match(r"(?i)Flag of (.+?)(\s*\(.*\))?\.(svg|png)$", fl)
            if m:
                for pre in ("Emblem of", "Symbol of", "Logo of", "Seal of", "Coat of arms of"):
                    c.append((f"{pre} {m.group(1)}.svg", f"Commons '{pre} …' (기 파일 이름에서 추정)"))
        c += [(f, "Wikidata P154 로고") for f in wd.get("P154", [])]
        c += [(f, "Wikidata P94 문장") for f in wd.get("P94", [])]
        c += [(f, "Wikidata P158 인장") for f in wd.get("P158", [])]
        c += [(f, "시군구 기(깃발)") for f in flags]
    else:
        c += [(f, "Wikidata P154 로고") for f in wd.get("P154", [])]
        c += [(f, "kowiki infobox 로고") for f in infobox_files(wt, ["로고", "상징", "휘장", "엠블럼", "logo", "image_logo", "심볼"])]
        c += [(f, "Wikidata P158 인장") for f in wd.get("P158", [])]
        c += [(f, "Wikidata P94 문장") for f in wd.get("P94", [])]
    seen, out = set(), []
    for f, m in c:
        f = f.replace("_", " ").strip()
        if f and f not in seen:
            seen.add(f)
            out.append((f, m))
    return out


# ---------------------------------------------------------------- download
def get(url: str, timeout: int = 30, **kw) -> requests.Response | None:
    for attempt in range(6):
        try:
            r = session.get(url, timeout=timeout, **kw)
        except requests.exceptions.SSLError:
            if kw.get("verify") is False:
                return None
            kw["verify"] = False
            continue
        except requests.RequestException:
            return None
        if r.status_code == 429 or r.status_code >= 500:
            time.sleep(float(r.headers.get("Retry-After") or 0) or min(60, 2 ** attempt * 3))
            continue
        return r
    return None


def save_png(data: bytes, dest: Path, size: int, min_px: int = 0) -> bool:
    """Normalise any raster (png/jpg/ico/gif/webp) to a PNG fitting size×size."""
    try:
        im = Image.open(BytesIO(data))
        if im.format == "ICO":
            im = max((im.ico.getimage(s) for s in im.ico.sizes()), key=lambda i: i.size[0])
        im = im.convert("RGBA")
    except Exception:
        return False
    if max(im.size) < min_px:
        return False
    if im.getchannel("A").getextrema()[1] < 16 or len(im.getcolors(1 << 16) or [0, 0]) < 2:
        return False  # fully transparent or a single flat colour: not a logo
    im.thumbnail((size, size), Image.LANCZOS)
    dest.parent.mkdir(parents=True, exist_ok=True)
    im.save(dest, "PNG", optimize=True)
    return True


def download_commons(url: str, dest: Path, size: int) -> bool:
    r = get(url, timeout=60)
    time.sleep(0.5)
    return bool(r is not None and r.status_code == 200 and r.content and save_png(r.content, dest, size))


ICON_RE = re.compile(r"<link\b[^>]*>", re.I)


def site_icon(site: str, dest: Path, size: int) -> dict | None:
    """Largest raster icon the official website advertises; anything under 32 px is rejected."""
    r = get(site, timeout=15, allow_redirects=True)
    if r is None or r.status_code >= 400:
        return None
    base = r.url
    page = r.text[:300000] if "html" in r.headers.get("content-type", "text/html") else ""
    cands = []
    for tag in ICON_RE.findall(page):
        rel = (re.search(r'rel\s*=\s*["\']([^"\']+)', tag, re.I) or [None, ""])[1].lower()
        href = (re.search(r'href\s*=\s*["\']([^"\']+)', tag, re.I) or [None, ""])[1]
        if not href or "icon" not in rel or "mask" in rel or href.lower().split("?")[0].endswith(".svg"):
            continue
        sz = re.search(r'sizes\s*=\s*["\'](\d+)x', tag, re.I)
        px = int(sz.group(1)) if sz else (180 if "apple" in rel else 32)
        cands.append((px, requests.compat.urljoin(base, html.unescape(href))))
    cands.sort(reverse=True)
    cands += [(180, requests.compat.urljoin(base, "/apple-touch-icon.png")), (32, requests.compat.urljoin(base, "/favicon.ico"))]
    tried = set()
    for _, u in cands:
        if u in tried:
            continue
        tried.add(u)
        rr = get(u, timeout=15)
        if rr is not None and rr.status_code == 200 and rr.content and save_png(rr.content, dest, size, min_px=32):
            return {"original_url": u, "site": base}
    return None


# ---------------------------------------------------------------- places
def place_institutions(items: list[dict], cities: list[dict], qid_of: dict, wd: dict, logos: dict) -> list[dict]:
    """Every site of every institution on a hex cell; HQ uses the Wikidata coordinate when it falls in the listed city."""
    by_name = {c["name"]: c for c in cities}
    grid, ids = None, sorted(c["id"] for c in cities)
    gf = ROOT / "build" / "grid.json"
    if gf.exists():
        import layers  # scripts/layers.py
        grid = layers.Grid(json.loads(gf.read_text()))
    out = []
    for t in items:
        qid = qid_of.get(t["key"])
        coord = (wd.get(qid) or {}).get("coord") if qid else None
        for k, (cname, role) in enumerate(t["sites"]):
            c = by_name.get(cname)
            if not c:
                print("   ! unknown city", cname, "for", t["name"])
                continue
            cell, how = c["centre"], "도시 중심"
            if k == 0 and coord and grid is not None:
                h = grid.snap(coord[1], coord[0])[0]
                if h >= 0 and grid.owner[h] >= 0 and ids[grid.owner[h]] == c["id"]:
                    cell, how = h, "위키데이터 본사 좌표"
            out.append({"name": t["name"], "type": t["type"], "industry": t["industry"], "role": role, "hq": k == 0,
                        "city": c["id"], "cell": int(cell), "placed": how, "logo": t["key"] in logos})
    return out


def run(kinds: list[str], size: int, force: bool) -> None:
    cities = json.loads((WEB / "data" / "cities.json").read_text())
    targets = load_targets(cities)
    old = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}
    man = {
        "generated": dt.date.today().isoformat(),
        "note": ("source=commons 로고는 위키미디어 공용 파일(라이선스는 항목별). source=website 는 기관 공식 누리집이 게시한 아이콘으로 "
                 "저작권·상표권이 해당 기관에 있다. 지자체 상징과 기업 로고는 상표·상징 사용 규정이 따로 있을 수 있으니 상업적 이용 전에 확인한다."),
        "size": size,
        "fallback": {"nation": "헥스 문장", "provinces": "이름 텍스트", "cities": "이름 텍스트만 (자치구는 광역시 로고)",
                     "universities": "지도: 학사모 아이콘, 패널: 학사모", "institutions": "지도: 이름 텍스트, 패널: 공장/관청 아이콘"},
        **{k: old.get(k, {}) for k in ("nation", "provinces", "cities", "universities", "institutions")},
        "missing": {k: v for k, v in old.get("missing", {}).items() if k in ("nation", "provinces", "cities", "universities", "institutions")},
    }
    qid_all: dict = {}
    wd_all: dict = {}
    for kind in kinds:
        items = targets[kind]
        pages = kowiki_pages([ti for t in items for ti in t["titles"]])
        page_of = {t["key"]: next((pages[ti] for ti in t["titles"] if ti in pages), None) for t in items}
        wd = wikidata_claims([p["qid"] for p in page_of.values() if p and p.get("qid")])
        wd_all.update(wd)
        cand = {}
        for t in items:
            p = page_of[t["key"]]
            cand[t["key"]] = candidates(kind, p, wd.get(p["qid"]) if p and p.get("qid") else None, t.get("files"))
        info = commons_info([f for cs in cand.values() for f, _ in cs], size)
        entries, missing = {}, []
        for t in items:
            p = page_of[t["key"]]
            qid = p.get("qid") if p else None
            qid_all[t["key"]] = qid
            stem = t.get("stem") or qid or hashlib.sha1(t["key"].encode()).hexdigest()[:10]
            rel = f"assets/logos/{kind}/{stem}.png"
            dest = WEB / rel
            prev = man[kind].get(t["key"], {})
            e = {"name": t["name"], "file": rel, "kowiki": p["title"] if p else None, "wikidata": qid}
            ok = False
            pick = next(((f, m) for f, m in cand[t["key"]] if f in info), None)
            if pick:
                f, method = pick
                ii = info[f]
                em = ii.get("extmetadata", {})
                ok = True
                if force or not dest.exists() or prev.get("sha1") != ii.get("sha1"):
                    ok = download_commons(ii.get("thumburl") or ii["url"], dest, size)
                if ok:
                    e.update({"source": "commons", "method": method, "commons_file": ii["title"], "source_url": ii["descriptionurl"],
                              "original_url": ii["url"], "sha1": ii.get("sha1"),
                              "license": strip_html(em.get("LicenseShortName", {}).get("value", "")) or None,
                              "license_url": em.get("LicenseUrl", {}).get("value"),
                              "author": strip_html(em.get("Artist", {}).get("value", ""))[:200] or None,
                              "is_flag": method == "시군구 기(깃발)"})
            if not ok and kind in ("universities", "institutions"):
                got = None
                if prev.get("source") == "website" and dest.exists() and not force:
                    got = {k: prev[k] for k in ("original_url", "site") if k in prev}
                sites = list(t.get("website") and [t["website"]] or [])
                sites += ((wd.get(qid) or {}).get("P856", []) if qid else [])[:2]
                sites += infobox_urls(p["wikitext"]) if p else []
                for site in ([] if got else list(dict.fromkeys(sites))[:3]):
                    got = site_icon(site, dest, size)
                    if got:
                        break
                if got:
                    ok = True
                    e.update({"source": "website", "method": "공식 누리집 아이콘", "source_url": got.get("site"), **got,
                              "license": "기관 저작물·상표 (공식 누리집)", "license_url": None, "author": t["name"]})
            if not ok:
                missing.append({"key": t["key"], "name": t["name"], "kowiki": p["title"] if p else None,
                                "reason": "kowiki 문서 없음" if not p else "로고 파일 없음 (Commons·공식 누리집)"})
                continue
            for k in ("cities", "campuses", "type", "industry"):
                if k in t:
                    e[k] = t[k]
            entries[t["key"]] = e
        man[kind] = entries
        man["missing"][kind] = missing
        print(f"{kind}: {len(entries)}/{len(items)} logos "
              f"({sum(e.get('source') == 'website' for e in entries.values())} from websites), {len(missing)} missing")
        for m in missing[:15]:
            print("   -", m["name"], "·", m["reason"])
    MANIFEST.write_text(json.dumps(man, ensure_ascii=False, indent=1))
    print("wrote", MANIFEST.relative_to(ROOT))
    if "institutions" in kinds:
        places = place_institutions(targets["institutions"], cities, qid_all, wd_all, man["institutions"])
        PLACES.write_text(json.dumps({"generated": man["generated"],
                                      "source": "scripts/institutions.json (수기 목록) + 위키데이터 본사 좌표",
                                      "items": places}, ensure_ascii=False, indent=1))
        print(f"wrote {PLACES.relative_to(ROOT)}: {len(places)} sites")
    used = {e["file"] for k in ("nation", "provinces", "cities", "universities", "institutions") for e in man[k].values()}
    for f in OUT_DIR.rglob("*.png"):
        if str(f.relative_to(WEB)) not in used:
            f.unlink()


if __name__ == "__main__":
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="nation,provinces,cities,universities,institutions")
    ap.add_argument("--size", type=int, default=128)
    ap.add_argument("--force", action="store_true", help="re-download every PNG")
    ap.add_argument("--refresh", action="store_true", help="ignore the cached API answers")
    a = ap.parse_args()
    REFRESH = a.refresh
    run([k.strip() for k in a.only.split(",") if k.strip()], a.size, a.force)
