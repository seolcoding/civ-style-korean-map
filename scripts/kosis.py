"""KOSIS OpenAPI helper. Key comes from env KOSIS_API_KEY (never stored in repo)."""
import os, json, hashlib, pathlib, requests

CACHE = pathlib.Path(__file__).resolve().parent.parent / "raw" / "kosis"
CACHE.mkdir(parents=True, exist_ok=True)
URL = "https://kosis.kr/openapi/Param/statisticsParameterData.do"


def get(orgId, tblId, prdSe="Y", newEstPrdCnt=1, itmId="ALL", objL1="ALL", objL2="", objL3="", **extra):
    params = dict(method="getList", format="json", jsonVD="Y", orgId=orgId, tblId=tblId, prdSe=prdSe,
                  newEstPrdCnt=newEstPrdCnt, itmId=itmId, objL1=objL1, objL2=objL2, objL3=objL3, **extra)
    key = hashlib.md5(json.dumps(params, sort_keys=True).encode()).hexdigest()[:12]
    cf = CACHE / f"{tblId}_{key}.json"
    if cf.exists():
        return json.loads(cf.read_text())
    r = requests.get(URL, params={**params, "apiKey": os.environ["KOSIS_API_KEY"]}, timeout=120)
    r.raise_for_status()
    data = r.json()
    if isinstance(data, dict) and data.get("err"):
        raise RuntimeError(f"KOSIS {tblId}: {data}")
    cf.write_text(json.dumps(data, ensure_ascii=False))
    return data
