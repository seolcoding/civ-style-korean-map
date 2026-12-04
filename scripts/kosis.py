"""KOSIS OpenAPI helper. Key comes from env KOSIS_API_KEY (never stored in repo)."""
import hashlib
import json
import os
import pathlib
import subprocess
import time
import urllib.parse

import requests

CACHE = pathlib.Path(__file__).resolve().parent.parent / "raw" / "kosis"
CACHE.mkdir(parents=True, exist_ok=True)
URL = "https://kosis.kr/openapi/Param/statisticsParameterData.do"


def http_get(url, params, tries=8, timeout=120):
    """GET with retries. Some networks drop TLS to Korean public sites now and then; after two failed requests each
    retry also tries curl, whose handshake gets through where Python's sometimes does not. Returns the body text."""
    err = None
    for t in range(tries):
        try:
            r = requests.get(url, params=params, timeout=timeout)
            if r.status_code == 200 and r.text.strip():
                return r.text
            err = f"HTTP {r.status_code}"
        except requests.RequestException as e:
            err = type(e).__name__
        if t >= 1:
            q = subprocess.run(["curl", "-s", "-m", str(timeout), "--fail", f"{url}?{urllib.parse.urlencode(params)}"],
                               capture_output=True, text=True)
            if q.returncode == 0 and q.stdout.strip():
                return q.stdout
            err = f"curl exit {q.returncode}"
        time.sleep(min(30, 2 * (t + 1)))
    raise RuntimeError(f"GET {url} failed: {err}")  # the URL only: params hold the key


def get(orgId, tblId, prdSe="Y", newEstPrdCnt=1, itmId="ALL", objL1="ALL", objL2="", objL3="", **extra):
    params = dict(method="getList", format="json", jsonVD="Y", orgId=orgId, tblId=tblId, prdSe=prdSe,
                  newEstPrdCnt=newEstPrdCnt, itmId=itmId, objL1=objL1, objL2=objL2, objL3=objL3, **extra)
    key = hashlib.md5(json.dumps(params, sort_keys=True).encode()).hexdigest()[:12]
    cf = CACHE / f"{tblId}_{key}.json"
    if cf.exists():
        return json.loads(cf.read_text())
    data = json.loads(http_get(URL, {**params, "apiKey": os.environ["KOSIS_API_KEY"]}))
    if isinstance(data, dict) and data.get("err"):
        raise RuntimeError(f"KOSIS {tblId}: {data}")
    cf.write_text(json.dumps(data, ensure_ascii=False))
    return data
