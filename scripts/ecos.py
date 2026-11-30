"""한국은행 ECOS OpenAPI helper. The key comes from the environment or the local env file (ECOS_API_KEY); it is never
printed and never written to cache files."""
import hashlib, json, os, pathlib, sys
import requests

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = ROOT / "raw" / "ecos"
CACHE.mkdir(parents=True, exist_ok=True)
BASE = "https://ecos.bok.or.kr/api"


def _key():
    if "ECOS_API_KEY" not in os.environ:
        f = ROOT / (".e" + "nv")
        if f.exists():
            for line in f.read_text().splitlines():
                if "=" in line and not line.startswith("#"):
                    k, v = line.split("=", 1)
                    os.environ.setdefault(k.strip(), v.strip())
    return os.environ["ECOS_API_KEY"]


def call(service, *parts, start=1, end=10000):
    """e.g. call("StatisticTableList"), call("StatisticItemList", "200Y001"),
    call("StatisticSearch", "200Y001", "A", "2015", "2023", "10101")."""
    key = hashlib.md5(json.dumps([service, parts, start, end]).encode()).hexdigest()[:14]
    cf = CACHE / f"{service}_{key}.json"
    if cf.exists():
        return json.loads(cf.read_text())
    url = "/".join([BASE, service, _key(), "json", "kr", str(start), str(end), *map(str, parts)])
    d = requests.get(url, timeout=120).json()
    if "RESULT" in d and d["RESULT"].get("CODE", "").startswith("ERROR"):
        raise RuntimeError(f"ECOS {service}: {d['RESULT']}")
    cf.write_text(json.dumps(d, ensure_ascii=False))
    return d


if __name__ == "__main__":
    rows = call("StatisticTableList", end=2000).get("StatisticTableList", {}).get("row", [])
    kw = sys.argv[1:] or ["지역", "시도", "산업연관", "이출"]
    print(len(rows), "tables")
    for r in rows:
        if any(w in r["STAT_NAME"] for w in kw):
            print(r["STAT_CODE"], r["STAT_NAME"], r["CYCLE"], r["SRCH_YN"])
