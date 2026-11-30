import os, sys, requests
r = requests.get("https://kosis.kr/openapi/statisticsSearch.do", params=dict(method="getList", apiKey=os.environ["KOSIS_API_KEY"], searchNm=sys.argv[1], format="json", jsonVD="Y", resultCount=int(sys.argv[2]) if len(sys.argv)>2 else 15), timeout=60)
for x in r.json():
    print(x.get("ORG_ID"), x.get("TBL_ID"), x.get("TBL_NM"), x.get("STRT_PRD_DE"), x.get("END_PRD_DE"))
