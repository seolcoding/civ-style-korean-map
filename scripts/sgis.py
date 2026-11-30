"""SGIS OpenAPI helper (통계지리정보서비스). Credentials come from .env (SGIS_CONSUMER_KEY / SGIS_CONSUMER_SECRET) or the
environment; they are never written to cache files or printed."""
import hashlib, json, os, pathlib, time
import requests

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = ROOT / "raw" / "sgis"
CACHE.mkdir(parents=True, exist_ok=True)
BASE = "https://sgisapi.kostat.go.kr/OpenAPI3"
_token = {"v": None, "t": 0}


def _env():
    f = ROOT / ".env"
    if f.exists():
        for line in f.read_text().splitlines():
            if "=" in line and not line.startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip())
    return os.environ["SGIS_CONSUMER_KEY"], os.environ["SGIS_CONSUMER_SECRET"]


def token():
    if _token["v"] and time.time() - _token["t"] < 3000:
        return _token["v"]
    k, s = _env()
    r = requests.get(f"{BASE}/auth/authentication.json", params={"consumer_key": k, "consumer_secret": s}, timeout=60).json()
    if r.get("errCd") != 0:
        raise RuntimeError(f"SGIS auth failed: errCd={r.get('errCd')} {r.get('errMsg')}")
    _token.update(v=r["result"]["accessToken"], t=time.time())
    return _token["v"]


def get(path, **params):
    """GET {BASE}/{path}.json with caching keyed on path+params (token excluded)."""
    key = hashlib.md5(json.dumps([path, params], sort_keys=True).encode()).hexdigest()[:14]
    cf = CACHE / f"{path.replace('/', '_')}_{key}.json"
    if cf.exists():
        return json.loads(cf.read_text())
    for attempt in range(3):
        r = requests.get(f"{BASE}/{path}.json", params={**params, "accessToken": token()}, timeout=120).json()
        if r.get("errCd") == -401:  # token expired
            _token["v"] = None
            continue
        break
    if r.get("errCd") not in (0, -100):  # -100 = no data
        raise RuntimeError(f"SGIS {path}: errCd={r.get('errCd')} {r.get('errMsg')}")
    cf.write_text(json.dumps(r, ensure_ascii=False))
    return r


if __name__ == "__main__":
    token()
    print("auth ok")
    r = get("stats/population", year="2023", adm_cd="11", low_search="1")
    print(r.get("errMsg"), len(r.get("result", [])), {k: v for k, v in (r.get("result") or [{}])[0].items()})
