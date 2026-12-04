"""Korean landmarks drawn as Civ-style sprites: Han River and sea bridges, towers, hanok villages and 고택, 서원·향교
and schools, company headquarters, industrial complexes, and each city's signature product.

  uv run python scripts/landmarks.py          # writes web/data/landmarks.json
  uv run python scripts/landmarks.py --check  # also compares every point with Korean Wikipedia's coordinate (network)

The list is curated by hand (LANDMARKS below). Each point is a lat/lon placed to within a few hundred metres (a hex is
1 km across); bridges carry both ends so the map can draw the deck along its real line. `wiki` names the Korean
Wikipedia article each entry is checked against with --check. The hex grid's origin is read back from
web/data/transport.json (stations carry both lon/lat and grid x/y), so this script needs no build/ directory.
"""
from __future__ import annotations

import argparse
import datetime
import json
import math
import pathlib
import sys

import numpy as np
from pyproj import Transformer

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bridge_geom  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
WEB = ROOT / "web" / "data"
SQ3 = math.sqrt(3)

# category → Korean label shown in the tooltip and legend
CATS = {
    "bridge": "다리", "tower": "타워·마천루", "palace": "궁궐·기념물", "hanok": "고택·한옥마을", "school": "서원·학교",
    "company": "기업 사옥", "industry": "산업단지", "specialty": "도시 특산",
    "heritage": "사찰·성곽·유적", "nature": "산·물·숲", "street": "거리·시장", "attraction": "전시·체험·전망",
    "gateway": "항만·공항·관문",
}

# Places each 시군구 features on its own tourism pages, collected into scripts/local_attractions.json (one entry per
# place, with the page it came from in `src`). `kind` picks the sprite and the category; these show from a closer zoom
# (tier 3) than the hand-curated list above.
LOCAL = ROOT / "scripts" / "local_attractions.json"
KINDS = {
    "temple": ("heritage", "temple"), "fortress": ("heritage", "fortress"), "heritage": ("heritage", "pagoda"), "hanok": ("hanok", "village"),
    "mountain": ("nature", "mountain"), "valley": ("nature", "valley"), "falls": ("nature", "falls"), "beach": ("nature", "beach"),
    "island": ("nature", "island"), "lake": ("nature", "lake"), "wetland": ("nature", "wetland"), "cave": ("nature", "cave"), "park": ("nature", "park"),
    "street": ("street", "street"), "market": ("street", "market"),
    "museum": ("attraction", "museum"), "themepark": ("attraction", "themepark"), "lookout": ("attraction", "lookout"),
    "skybridge": ("attraction", "skybridge"), "lighthouse": ("attraction", "lighthouse"),
}

# (name, category, sprite, lat, lon, blurb, extra)
# extra: {"end": (lat, lon)} for bridges (from → end), {"tier": 1} for the few shown from far out, {"wiki": title} when
# the Korean Wikipedia article is not simply `name`, {"wonder": name} for a part of a UNESCO wonder already on the map,
# {"city": "서울 중구"} where the point sits on a border hex that the grid gives to the neighbouring city.
L = []
def add(name, cat, sprite, lat, lon, blurb, **extra):
    L.append(dict(name=name, cat=cat, sprite=sprite, lat=lat, lon=lon, blurb=blurb, **extra))


# ---- 다리 (sprite = structure type) ----
add("반포대교", "bridge", "girder", 37.5196, 126.9958, "2층 다리. 달빛무지개분수가 난간에서 한강으로 쏟아진다.", end=(37.5096, 126.9945), tier=1, accent="fountain")
add("한강철교", "bridge", "truss", 37.5208, 126.9555, "1900년 놓인 한강 첫 다리. 경인선 기차가 지난다.", end=(37.5140, 126.9522))
add("한강대교", "bridge", "arch", 37.5243, 126.9630, "노들섬을 딛고 건너는 아치 다리. 1917년 인도교가 시작.", end=(37.5114, 126.9556))
add("동작대교", "bridge", "arch", 37.5155, 126.9795, "지하철 4호선과 차도가 나란히 건너는 아치교.", end=(37.5025, 126.9800))
add("마포대교", "bridge", "girder", 37.5440, 126.9450, "마포와 여의도를 잇는다.", end=(37.5320, 126.9360))
add("성산대교", "bridge", "arch", 37.5574, 126.8957, "반달 모양 아치가 줄지어 선 다리.", end=(37.5430, 126.8880))
add("성수대교", "bridge", "truss", 37.5427, 127.0370, "게르버 트러스교. 1994년 붕괴 뒤 다시 놓였다.", end=(37.5310, 127.0330))
add("올림픽대교", "bridge", "cable", 37.5395, 127.0905, "88올림픽 성화를 본뜬 주탑 4개의 사장교.", end=(37.5285, 127.0950), tier=1)
add("광안대교", "bridge", "suspension", 35.1406, 129.1100, "부산 광안리 앞바다를 가로지르는 2층 현수교. 밤 조명이 이름났다.", end=(35.1600, 129.1350), tier=1)
add("부산항대교", "bridge", "cable", 35.0920, 129.0610, "영도와 남구를 잇는 북항의 사장교.", end=(35.1000, 129.0800))
add("거가대교", "bridge", "cable", 35.0350, 128.8100, "부산 가덕도와 거제를 잇는 사장교와 침매터널.", end=(34.9950, 128.7300))
add("인천대교", "bridge", "cable", 37.4580, 126.5800, "영종도와 송도를 잇는 21 km 바다 다리.", end=(37.3940, 126.6370), tier=1)
add("영종대교", "bridge", "suspension", 37.5310, 126.5940, "인천공항 가는 길의 자정식 현수교.", end=(37.5520, 126.6170))
add("서해대교", "bridge", "cable", 36.9590, 126.8590, "평택과 당진 사이 아산만을 건너는 사장교.", end=(36.9140, 126.8170), tier=1)
add("이순신대교", "bridge", "suspension", 34.9020, 127.7000, "여수와 광양을 잇는 현수교. 주경간 1,545 m.", end=(34.9240, 127.7190), tier=1)
add("남해대교", "bridge", "suspension", 34.9400, 127.8700, "1973년 놓인 한국 첫 현수교.", end=(34.9480, 127.8780))
add("진도대교", "bridge", "cable", 34.5690, 126.3050, "명량해전의 울돌목 위 쌍둥이 사장교.", end=(34.5750, 126.3110))
add("울산대교", "bridge", "suspension", 35.5040, 129.3800, "울산항 위의 단경간 현수교.", end=(35.5160, 129.3900))
add("마창대교", "bridge", "cable", 35.1620, 128.5800, "마산만 입구의 사장교.", end=(35.1780, 128.5800))
add("천사대교", "bridge", "suspension", 34.8320, 126.2300, "신안 압해도와 암태도를 잇는 사장·현수교. 섬 1004개의 이름.", end=(34.8300, 126.2800))

# ---- 타워·마천루 ----
add("N서울타워", "tower", "needle", 37.5512, 126.9882, "남산 꼭대기의 전파탑. 서울 어디서나 보인다.", tier=1)
add("롯데월드타워", "tower", "spire", 37.5126, 127.1026, "555 m, 한국에서 가장 높은 건물.", tier=1)
add("63스퀘어", "tower", "goldtower", 37.5198, 126.9402, "여의도의 금빛 유리 빌딩. 1985년 아시아에서 가장 높았다.", wiki="63빌딩")
add("부산타워", "tower", "needle", 35.1013, 129.0324, "용두산공원의 탑. 이순신 장군 동상과 함께.")
add("해운대 엘시티", "tower", "spire", 35.1610, 129.1680, "해운대 해변의 초고층 3동.", wiki="엘시티")
add("83타워", "tower", "needle", 35.8533, 128.5667, "대구 두류공원의 전망탑.", wiki="83타워")
add("한빛탑", "tower", "expo", 36.3765, 127.3871, "1993 대전 엑스포의 상징탑.")

# ---- 궁궐·기념물 ----
add("경복궁", "palace", "palace", 37.5796, 126.9770, "조선의 법궁. 광화문과 근정전.", tier=1)
add("덕수궁", "palace", "palace", 37.5658, 126.9751, "대한제국의 황궁. 석조전이 함께 선다.")
add("동대문디자인플라자", "palace", "ddp", 37.5665, 127.0092, "자하 하디드가 설계한 곡면 건물.")
add("독립기념관", "palace", "monument", 36.7835, 127.2235, "천안의 겨레의 탑.")
add("국립아시아문화전당", "palace", "ddp", 35.1468, 126.9200, "옛 전남도청 자리의 지하 문화전당.")
add("인천 차이나타운", "palace", "paifang", 37.4757, 126.6180, "1883년 개항 뒤 생긴 화교 마을. 짜장면의 고향.", wiki="인천 차이나타운")

# ---- 고택·한옥마을 (village = 여러 채, house = 한 채) ----
add("북촌 한옥마을", "hanok", "village", 37.5826, 126.9850, "경복궁과 창덕궁 사이의 한옥 골목.", wiki="북촌 (서울)", tier=1)
add("남산골 한옥마을", "hanok", "village", 37.5593, 126.9946, "서울 곳곳의 한옥 다섯 채를 옮겨 놓은 마을.", wiki="남산골한옥마을")
add("은평 한옥마을", "hanok", "village", 37.6370, 126.9440, "북한산 아래 새로 지은 한옥 단지.")
add("전주 한옥마을", "hanok", "village", 35.8150, 127.1530, "한옥 700여 채가 모인 도심 마을. 경기전과 전동성당.", wiki="전주 한옥마을", tier=1)
add("경주 교촌마을", "hanok", "village", 35.8296, 129.2150, "신라 국학 터. 경주 최부자댁이 있다.", wiki="경주 교촌마을")
add("아산 외암마을", "hanok", "village", 36.7270, 127.0150, "돌담길이 이어진 반가와 초가 마을.", wiki="아산 외암마을")
add("낙안읍성", "hanok", "village", 34.9070, 127.3410, "성곽 안에 초가 마을이 그대로 사는 조선 읍성.", wiki="순천 낙안읍성")
add("영주 무섬마을", "hanok", "village", 36.7300, 128.6260, "내성천이 휘감아 도는 물돌이 마을. 외나무다리.", wiki="무섬마을")
add("고성 왕곡마을", "hanok", "village", 38.3360, 128.5110, "북방식 한옥이 남은 강원 동해안 마을.", wiki="고성 왕곡마을")
add("함양 개평마을", "hanok", "village", 35.5750, 127.7380, "일두 정여창 고택이 있는 선비 마을.", wiki="함양 개평마을")
add("성읍민속마을", "hanok", "village", 33.3880, 126.8000, "제주 정의현 읍성. 돌담과 초가.", wiki="제주 성읍마을")
add("강릉 선교장", "hanok", "house", 37.7860, 128.8840, "99칸 사대부 집. 활래정 연못.")
add("논산 명재고택", "hanok", "house", 36.2960, 127.1650, "윤증의 고택. 장독대가 이름났다.", wiki="논산 명재 고택")
add("예산 추사고택", "hanok", "house", 36.7259, 126.7955, "추사 김정희가 태어난 집.", wiki="예산 김정희 선생 고택")
add("구례 운조루", "hanok", "house", 35.2030, 127.4820, "'타인능해' 쌀뒤주로 이름난 고택.", wiki="구례 운조루 고택")
add("청송 송소고택", "hanok", "house", 36.4110, 129.0490, "청송 심부자의 99칸 집.")
add("안동 임청각", "hanok", "house", 36.5770, 128.7380, "석주 이상룡의 생가. 독립운동가 9명을 낳은 집.")
add("운현궁", "hanok", "house", 37.5748, 126.9866, "흥선대원군의 집. 고종이 자랐다.")

# ---- 서원·향교·학교 (seowon = 서원·향교·성균관, campus = 근대 학교, lab = 과학기술원) ----
add("성균관", "school", "seowon", 37.5855, 126.9945, "조선 최고 교육기관. 명륜당과 문묘.", tier=1)
add("도산서원", "school", "seowon", 36.7270, 128.8460, "퇴계 이황을 모신 서원. 천 원 지폐 뒷면.", wonder="한국의 서원")
add("병산서원", "school", "seowon", 36.5410, 128.5530, "만대루가 낙동강을 마주한 서원.", wonder="한국의 서원")
add("옥산서원", "school", "seowon", 36.0130, 129.1600, "회재 이언적을 모신 경주 서원.", wonder="한국의 서원")
add("도동서원", "school", "seowon", 35.7255, 128.4005, "한훤당 김굉필을 모신 낙동강가 서원.", wonder="한국의 서원", city="대구 달성군")
add("남계서원", "school", "seowon", 35.5790, 127.7550, "정여창을 모신 함양 서원.", wonder="한국의 서원")
add("필암서원", "school", "seowon", 35.2880, 126.7570, "하서 김인후를 모신 장성 서원.", wonder="한국의 서원")
add("무성서원", "school", "seowon", 35.6229, 126.9573, "최치원을 모신 정읍 서원. 의병의 근거지.", wonder="한국의 서원")
add("돈암서원", "school", "seowon", 36.2240, 127.2170, "사계 김장생을 모신 논산 서원.", wonder="한국의 서원")
add("나주향교", "school", "seowon", 35.0290, 126.7120, "규모가 큰 조선 향교. 대성전.")
add("배재학당", "school", "campus", 37.5662, 126.9735, "1885년 아펜젤러가 세운 근대 학교. 정동.", wiki="배재학당", city="서울 중구")
add("이화학당", "school", "campus", 37.5665, 126.9712, "1886년 스크랜턴이 세운 여학교의 시작.", wiki="이화학당", city="서울 중구")
add("KAIST", "school", "lab", 36.3720, 127.3620, "대덕연구단지의 과학기술원.", wiki="한국과학기술원")
add("POSTECH", "school", "lab", 36.0140, 129.3230, "포스코가 세운 연구 중심 대학.", wiki="포항공과대학교")
add("UNIST", "school", "lab", 35.5730, 129.1900, "울산의 과학기술원.", wiki="울산과학기술원")
add("GIST", "school", "lab", 35.2290, 126.8430, "광주의 과학기술원.", wiki="광주과학기술원")
add("DGIST", "school", "lab", 35.6950, 128.4590, "대구 테크노폴리스의 과학기술원.", wiki="대구경북과학기술원")

# ---- 기업 사옥 (color = brand-ish accent for the glass) ----
add("삼성 서초사옥", "company", "hq", 37.4965, 127.0275, "강남역 앞 삼성 계열사 3동.", wiki="삼성타운", color="#1f4fa8")
add("삼성디지털시티", "company", "hq", 37.2580, 127.0530, "수원의 삼성전자 본사.", color="#1f4fa8")
add("LG트윈타워", "company", "twin", 37.5280, 126.9330, "여의도의 LG 쌍둥이 빌딩.", wiki="LG 트윈타워", color="#a50034")
add("현대자동차 양재사옥", "company", "twin", 37.4630, 127.0430, "현대차·기아 본사 쌍둥이 빌딩.", wiki="현대자동차그룹 사옥", color="#0b2d5e")
add("포스코센터", "company", "hq", 37.5060, 127.0560, "테헤란로의 포스코 본사.", color="#0a5aa5")
add("아모레퍼시픽 사옥", "company", "cube", 37.5290, 126.9680, "데이비드 치퍼필드가 설계한 용산의 달항아리 빌딩.", wiki="아모레퍼시픽 신본사", color="#e8e2d4")
add("네이버 1784", "company", "cube", 37.3590, 127.1050, "로봇이 다니는 판교 제2사옥.", wiki="네이버", color="#03c75a")
add("카카오 판교아지트", "company", "cube", 37.3950, 127.1110, "카카오 본사.", wiki="카카오 (기업)", color="#fee500")
add("SK서린빌딩", "company", "hq", 37.5700, 126.9810, "청계천가의 SK 본사.", wiki="SK서린빌딩", color="#ea002c")

# ---- 산업단지·대표 공장 (sprite = what is made) ----
add("포항제철소", "industry", "steel", 36.0080, 129.3920, "포스코의 첫 일관제철소(1973).", tier=1)
add("광양제철소", "industry", "steel", 34.9150, 127.7350, "바다를 메워 지은 세계 최대급 제철소.", tier=1)
add("현대제철 당진제철소", "industry", "steel", 36.9900, 126.6930, "고로 3기의 당진 제철소.", wiki="현대제철")
add("HD현대중공업 울산조선소", "industry", "ship", 35.5070, 129.4250, "세계에서 가장 큰 조선소. 골리앗 크레인.", wiki="HD현대중공업", tier=1)
add("한화오션 옥포조선소", "industry", "ship", 34.8920, 128.6900, "거제 옥포만의 조선소.", wiki="한화오션")
add("삼성중공업 거제조선소", "industry", "ship", 34.8900, 128.6200, "거제 고현만의 조선소.", wiki="삼성중공업")
add("현대자동차 울산공장", "industry", "auto", 35.5320, 129.3740, "한 곳에서 가장 많은 차를 만드는 공장.", wiki="현대자동차 울산공장", tier=1)
add("울산석유화학단지", "industry", "petro", 35.4900, 129.3500, "SK에너지 정유공장과 석유화학 공장들.", wiki="울산미포국가산업단지")
add("여수국가산업단지", "industry", "petro", 34.8500, 127.6900, "한국 최대 석유화학 단지.", tier=1)
add("대산석유화학단지", "industry", "petro", 37.0030, 126.3600, "서산 대산읍의 석유화학 단지.", wiki="대산석유화학단지")
add("삼성전자 평택캠퍼스", "industry", "chip", 37.0210, 127.0490, "세계 최대 반도체 생산 라인.", wiki="삼성전자 평택캠퍼스", tier=1)
add("SK하이닉스 이천캠퍼스", "industry", "chip", 37.2560, 127.4930, "D램과 HBM을 만드는 SK하이닉스 본사.", wiki="SK하이닉스")
add("삼성전자 기흥·화성캠퍼스", "industry", "chip", 37.2190, 127.0730, "한국 반도체의 출발지.", wiki="삼성전자 기흥캠퍼스")
add("구미국가산업단지", "industry", "electronics", 36.1000, 128.3800, "한국 전자산업의 1번지.")
add("창원국가산업단지", "industry", "gear", 35.2150, 128.6600, "기계·방산·원전 설비의 단지.")
add("반월·시화국가산업단지", "industry", "factory", 37.3200, 126.7600, "중소 제조업체가 모인 수도권 최대 산단.", wiki="반월국가산업단지")
add("오송생명과학단지", "industry", "bio", 36.6240, 127.3280, "식약처와 바이오 기업이 모인 단지.", wiki="오송생명과학단지")
add("송도 바이오클러스터", "industry", "bio", 37.3880, 126.6380, "삼성바이오로직스·셀트리온의 바이오 공장.", wiki="삼성바이오로직스")

# ---- 도시 특산·정체성 ----
add("보성 녹차밭", "specialty", "tea", 34.7130, 127.0860, "산비탈을 감싸는 차밭. 대한다원.", wiki="대한다원")
add("이천 도자기", "specialty", "pottery", 37.2870, 127.4400, "사기막골 도예촌과 도자기 축제.", wiki="이천도자기축제")
add("안동 하회탈", "specialty", "mask", 36.5650, 128.7250, "국보 하회탈과 국제탈춤페스티벌.", wiki="하회탈")
add("제주 돌하르방", "specialty", "harubang", 33.5130, 126.5230, "현무암으로 깎은 제주의 수호 석상.", wiki="돌하르방")
add("영덕 대게", "specialty", "crab", 36.3590, 129.3880, "강구항의 대게 거리.", wiki="영덕대게")
add("금산 인삼", "specialty", "ginseng", 36.1080, 127.4880, "한국 인삼 유통의 중심지.", wiki="금산인삼")
add("횡성 한우", "specialty", "cattle", 37.4910, 127.9850, "강원 고원의 한우.", wiki="횡성한우")
add("담양 죽녹원", "specialty", "bamboo", 35.3270, 126.9860, "대숲 산책길. 대나무의 고장.")
add("순창 고추장", "specialty", "jar", 35.3780, 127.1310, "장독대가 늘어선 고추장 마을.", wiki="순창고추장")
add("강릉 커피거리", "specialty", "coffee", 37.7720, 128.9470, "안목해변의 카페 거리.", wiki="안목해변")
add("통영 항구", "specialty", "boat", 34.8440, 128.4240, "강구안의 어선과 중앙시장. 동양의 나폴리.", wiki="통영시")
add("김제 지평선", "specialty", "rice", 35.7930, 126.8540, "벽골제와 호남평야의 논. 지평선이 보이는 곳.", wiki="벽골제")
add("청양 고추", "specialty", "pepper", 36.4590, 126.8020, "매운 고추의 대명사.", wiki="청양고추")
add("의성 마늘", "specialty", "garlic", 36.3530, 128.6970, "한지형 마늘의 산지.", wiki="의성마늘")
add("상주 곶감", "specialty", "persimmon", 36.4110, 128.1590, "곶감 생산 전국 1위.", wiki="상주곶감")
add("제주 감귤", "specialty", "tangerine", 33.2530, 126.5600, "서귀포의 감귤 과수원.", wiki="감귤")
add("자갈치시장", "specialty", "fish", 35.0965, 129.0305, "부산 남포동의 수산시장. 오이소 보이소 사이소.", tier=1)
add("완도 전복", "specialty", "abalone", 34.3110, 126.7550, "전국 전복의 대부분이 나는 바다.", wiki="완도군")

# ---- 오래된 등대 (첫 불을 켠 해: 국가기록원 '기록으로 만나는 대한민국 > 등대', 정책브리핑 2008-01-07 '등대' 기사) ----
add("목포구 등대", "attraction", "lighthouse", 34.7393, 126.3207, "1908년 1월 첫 점등. 목포로 드나드는 뱃길의 길잡이.", wiki="목포구 등대")
add("가거도 등대", "attraction", "lighthouse", 34.0823, 125.1316, "1907년 첫 점등. 우리 바다 서남쪽 끝 섬의 등대.", wiki="가거도 등대")
add("어청도 등대", "attraction", "lighthouse", 36.1234, 125.9726, "1912년 3월 첫 점등. 군산 앞바다 먼 섬의 하얀 등탑.", wiki="어청도 등대")

# ---- 부산: 해양수도·관문도시 (facts and their sources: scripts/busan.py → busan.json) ----
add("부산항 신항", "gateway", "port", 35.0780, 128.8350, "2006년 문을 연 컨테이너 항만. 부산항 물동량의 대부분을 받는다.", tier=1, city="부산 강서구")
add("북항 신선대·감만부두", "gateway", "port", 35.1080, 129.0870, "북항의 컨테이너 부두. 오륙도를 지나 배가 드나든다.", city="부산 남구", wiki="신선대부두")
add("북항 재개발·국제여객터미널", "gateway", "ferry", 35.1160, 129.0480, "옛 부두를 공원과 업무지구로 바꾸는 중. 일본행 여객선이 뜬다.", city="부산 동구", wiki="부산항국제여객터미널")
add("김해국제공항", "gateway", "airport", 35.1795, 128.9382, "부산의 하늘 관문. 2025년 국제선 여객이 처음 1,000만 명을 넘었다.", tier=1)
add("가덕도신공항 (건설 중)", "gateway", "airport", 35.0120, 128.8260, "가덕도 남쪽에 짓는 신공항. 2035년 하반기 개항이 목표다.", accent="build", city="부산 강서구", wiki="가덕도신공항")
add("부산역", "gateway", "station", 35.1152, 129.0422, "경부선과 경부고속철도의 종점. 1905년 초량역으로 문을 열었다.", city="부산 동구")
add("해양수산부", "gateway", "ministry", 35.1280, 129.0480, "2025년 12월 부산 동구 청사에서 개청한 바다 정책의 본부.", city="부산 동구")
add("영화의전당", "attraction", "cinema", 35.1712, 129.1272, "부산국제영화제가 열리는 곳. 거대한 지붕 아래 레드카펫이 깔린다.")
add("HJ중공업 영도조선소", "industry", "ship", 35.0920, 129.0395, "1937년 세운 조선중공업이 뿌리. 우리 조선업이 여기서 시작됐다.", city="부산 영도구", wiki="HJ중공업")
add("부산공동어시장", "specialty", "fish", 35.0870, 129.0230, "우리 바다 고등어가 가장 많이 위판되는 산지 시장.", city="부산 서구")
add("동삼혁신지구 해양클러스터", "school", "lab", 35.0765, 129.0835, "한국해양과학기술원·한국해양수산개발원 등 해양 기관이 모인 곳.", city="부산 영도구", wiki="한국해양과학기술원")

SOURCE = {
    "id": "landmarks", "name": "한국 랜드마크·고택·서원·기업 사옥·산업단지·특산 목록 (수기 큐레이션)",
    "org": "칸칸대한민국 수기 큐레이션 · 좌표 대조: scripts/landmarks.py --check (한국어 위키백과)",
    "url": "https://ko.wikipedia.org/", "used_for": "랜드마크 그림",
}


LOCAL_SOURCE = {
    "id": "local_attractions", "name": "시군구 공식 누리집의 관광명소 (지자체가 소개하는 명소·거리·시장)",
    "org": "각 시·군·구청 문화관광 누리집 · 장소마다 출처 주소를 함께 둔다 (scripts/local_attractions.json)",
    "url": "https://www.korea.kr/", "used_for": "지역 명소 그림",
}


def same_place(a, b, city):
    """two names for one place: they share a two-syllable word once the town's own name is set aside
    (영주 부석사 / 부석사, 순창 고추장 / 순창전통고추장민속마을, but not 롯데월드타워 / 석촌호수)"""
    town = city.split()[-1].rstrip("시군구")
    strip = lambda s: s.replace(" ", "").replace(town, "")
    a, b = strip(a), strip(b)
    return any(a[i:i + 2] in b and a[i:i + 2] not in GENERIC for i in range(len(a) - 1))


# words too common to tie two names together
GENERIC = {"시장", "공원", "마을", "거리", "인천", "부산", "대구", "서울", "광주", "대전", "울산", "송도", "해수", "호수", "산성", "타워", "센터", "국립", "문화", "한국"}


def load_local(G, taken, curated=()):
    """scripts/local_attractions.json → entries like L's. A point must fall in (or within 2 km of) the 시군구 it was
    listed under, so a mistyped coordinate is dropped rather than drawn in the wrong town."""
    if not LOCAL.exists(): return []
    by_name = {c: i for i, c in enumerate(G.city_ids)}
    out, seen, dropped = [], set(taken), []
    for it in json.loads(LOCAL.read_text())["items"]:
        x, y = G.world(it["lon"], it["lat"])
        # two 고성군 (강원·경남): a name shared by several cities means the one the point is in
        ids = [c for c, n in G.city_names if n == it["city"]]
        cid = next((c for c in ids if G.near_city(x, y, by_name[c], 2.0)), ids[0] if ids else None)
        if cid is None or it["kind"] not in KINDS or it["name"] in seen:
            dropped.append((it["city"], it["name"], "city/kind/duplicate")); continue
        near = next((c["name"] for c in curated if math.hypot(c["lat"] - it["lat"], (c["lon"] - it["lon"]) * 0.82) * 111 < 0.6
                     and same_place(c["name"], it["name"], it["city"])), None)
        if near:  # the same place under another name (부석사 next to 영주 부석사 …), or one already drawn on that spot
            dropped.append((it["city"], it["name"], f"next to {near}")); continue
        if not G.near_city(x, y, by_name[cid], 2.0):
            dropped.append((it["city"], it["name"], f"outside ({it['lat']}, {it['lon']})")); continue
        seen.add(it["name"])
        cat, sprite = KINDS[it["kind"]]
        out.append(dict(name=it["name"], cat=cat, sprite=sprite, lat=it["lat"], lon=it["lon"], blurb=it["blurb"], tier=3, city_id=cid, src=it["source_url"]))
    for d in dropped: print("  local dropped:", *d)
    print(f"local attractions: {len(out)} kept, {len(dropped)} dropped")
    return out


class Grid:
    """The site's hex grid, with its origin recovered from the stations in transport.json."""

    def __init__(self):
        W = json.loads((WEB / "world.json").read_text())
        self.R, self.cols, self.rows = W["R"], W["cols"], W["rows"]
        self.tf = Transformer.from_crs(4326, 5179, always_xy=True)
        st = json.loads((WEB / "transport.json").read_text())["stations"]
        X, Y = self.tf.transform([s["lon"] for s in st], [s["lat"] for s in st])
        self.minx = float(np.median(np.array(X) - np.array([s["x"] for s in st]) * self.R))
        self.maxy = float(np.median(np.array(Y) + np.array([s["y"] for s in st]) * self.R))
        land = W["cells"]
        self.owner = np.full(self.cols * self.rows, -1)
        self.owner[land] = W["owner"]
        cities = json.loads((WEB / "cities.json").read_text())
        self.city_ids = sorted(c["id"] for c in cities)
        self.city_by_name = {c["name"]: c["id"] for c in cities}
        self.city_names = [(c["id"], c["name"]) for c in cities]

    def world(self, lon, lat):
        X, Y = self.tf.transform(lon, lat)
        return (X - self.minx) / self.R, (self.maxy - Y) / self.R

    def hex_at(self, x, y):
        q, r = (SQ3 / 3) * x - y / 3, (2 / 3) * y
        rx, rz, ry = round(q), round(r), round(-q - r)
        dx, dz, dy = abs(rx - q), abs(rz - r), abs(ry + q + r)
        if dx > dy and dx > dz: rx = -ry - rz
        elif dz > dy: rz = -rx - ry
        row, col = rz, rx + (rz - (rz & 1)) // 2
        return row * self.cols + col if 0 <= row < self.rows and 0 <= col < self.cols else -1

    def near_city(self, x, y, owner, km):
        """is any hex of city index `owner` within `km` of world point (x, y)?"""
        r0, reach = int(y / 1.5), int(km / 1.5) + 2
        for row in range(max(0, r0 - reach), min(self.rows, r0 + reach + 1)):
            for col in range(max(0, int(x / SQ3) - reach - 1), min(self.cols, int(x / SQ3) + reach + 2)):
                i = row * self.cols + col
                if self.owner[i] != owner: continue
                cx = SQ3 * (col + 0.5 * (row & 1))
                if (cx - x) ** 2 + (1.5 * row - y) ** 2 <= (km * 1000 / self.R) ** 2: return True
        return False

    def nearest_land(self, x, y, reach=4):
        """the land hex nearest to (x, y): bridges and harbours stand on water, but belong to a city."""
        best, bd = -1, 1e9
        r0 = int(y / 1.5)
        for row in range(max(0, r0 - reach), min(self.rows, r0 + reach + 1)):
            for col in range(self.cols):
                cx = SQ3 * (col + 0.5 * (row & 1))
                if abs(cx - x) > reach * 2: continue
                i = row * self.cols + col
                if self.owner[i] < 0: continue
                d = (cx - x) ** 2 + (1.5 * row - y) ** 2
                if d < bd: best, bd = i, d
        return best


def point_at(path, d):
    """the point `d` km along a polyline"""
    for (ax, ay), (bx, by) in zip(path, path[1:]):
        L = math.hypot(bx - ax, by - ay)
        if d <= L: return ax + (bx - ax) * d / (L or 1), ay + (by - ay) * d / (L or 1)
        d -= L
    return tuple(path[-1])


def check_wiki(items):
    import requests
    bad = 0
    for it in items:
        title = it.get("wiki") or it["name"]
        try:
            r = requests.get("https://ko.wikipedia.org/w/api.php", params={"action": "query", "prop": "coordinates", "titles": title,
                             "redirects": 1, "format": "json"}, headers={"User-Agent": "kankan-build/1.0"}, timeout=20).json()
        except Exception as e:  # noqa: BLE001
            print("  ? network", title, e); continue
        pages = list(r.get("query", {}).get("pages", {}).values())
        co = pages and pages[0].get("coordinates")
        if not co: print(f"  - {title}: no coordinate on the article"); continue
        lat, lon = co[0]["lat"], co[0]["lon"]
        km = math.hypot((lat - it["lat"]) * 111, (lon - it["lon"]) * 111 * math.cos(math.radians(lat)))
        if km > 1.5:
            bad += 1
            print(f"  ! {it['name']}: {km:.1f} km off (wiki {lat:.4f}, {lon:.4f})")
    print(f"checked {len(items)}, {bad} more than 1.5 km off")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="compare with Korean Wikipedia coordinates")
    a = ap.parse_args()
    G = Grid()
    names = set()
    out = []
    local = load_local(G, {it["name"] for it in L}, L)
    for k, it in enumerate(L + local):
        assert it["cat"] in CATS, it
        assert it["name"] not in names, it["name"]
        names.add(it["name"])
        lat, lon = it["lat"], it["lon"]
        if "end" in it:  # a bridge stands at its midpoint
            lat, lon = (lat + it["end"][0]) / 2, (lon + it["end"][1]) / 2
        x, y = G.world(lon, lat)
        geo = bridge_geom.geometry(it, G) if "end" in it else None  # its real line from OpenStreetMap (bridge_geom.py)
        if geo:  # the middle of the real deck
            x, y = point_at(geo["path"], geo["length"] / 2)
        cell = G.hex_at(x, y)
        if cell < 0 or G.owner[cell] < 0: cell = G.nearest_land(x, y)
        if cell < 0:
            sys.exit(f"{it['name']}: no land within reach of {lat}, {lon}")
        o = {"id": f"lm{k:03d}", "name": it["name"], "cat": it["cat"], "sprite": it["sprite"], "x": round(x, 2), "y": round(y, 2),
             "cell": int(cell), "city": it.get("city_id") or (G.city_by_name[it["city"]] if "city" in it else G.city_ids[G.owner[cell]]), "tier": it.get("tier", 2), "blurb": it["blurb"]}
        if "end" in it:
            (x0, y0), (x1, y1) = G.world(it["lon"], it["lat"]), G.world(it["end"][1], it["end"][0])
            if geo: (x0, y0), (x1, y1) = geo["path"][0], geo["path"][-1]
            o["line"] = [round(x0, 2), round(y0, 2), round(x1, 2), round(y1, 2)]
        if geo: o.update(path=geo["path"], kinds=geo["kinds"], mains=geo["mains"])
        for key in ("accent", "color", "wonder", "wiki", "src"):
            if key in it: o[key] = it[key]
        out.append(o)
    doc = {"generated": datetime.date.today().isoformat(), "cats": CATS, "source": SOURCE, "local_source": LOCAL_SOURCE, "items": out}
    (WEB / "landmarks.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")))
    # its line in the sources list (build.py adds it again when it rewrites sources.json)
    sf = WEB / "sources.json"
    mine = {x["id"]: x for x in (SOURCE, LOCAL_SOURCE, bridge_geom.SOURCE)}  # replaced where they stand, else added
    srcs = [mine.pop(x["id"], x) for x in json.loads(sf.read_text())]
    srcs += list(mine.values())
    sf.write_text(json.dumps(srcs, ensure_ascii=False))
    by = {}
    for o in out: by[o["cat"]] = by.get(o["cat"], 0) + 1
    print(f"landmarks.json: {len(out)} items", by)
    if a.check: check_wiki(L)


if __name__ == "__main__":
    main()
