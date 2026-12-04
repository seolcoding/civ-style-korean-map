# 실사진·근거 데이터 파이프라인 (scripts/media/)

지도 위 장소(랜드마크, 지역 명소, 국가지정 유산)마다 **실제 사진**과 **출처가 붙은 사실**을 모으는 파이프라인입니다. 모든 사진과 사실에는 출처 주소, 라이선스, 가져온 시각이 함께 붙습니다.

## 단계

| 단계 | 어디서 | 하는 일 | 결과 |
| --- | --- | --- | --- |
| `targets.py` | 어디서나 | 랜드마크(`scripts/landmarks.py`), PR 33 지역 명소(`scripts/local_attractions.json`), 국가유산청 목록(`raw/media/khs_list.json`)을 한 표로. 같은 이름의 국가유산이 3 km 안에 있으면 그 관리번호를 붙임 | `scripts/media/targets.json` (커밋함) |
| `wikidata.py` | 어디서나 | 위키데이터 SPARQL로 한국 안의 항목(좌표 + 공용 사진 또는 위키백과 문서) 2만여 개를 받아 이름·거리로 대조 | `targets.json` 의 `wd` |
| `collect.js` | **한국 IP의 Chrome** | 국가유산청 오픈API(설명·지정정보·사진), 위키미디어 공용(사진·작성자·라이선스), 한국어 위키백과(첫 문단), TourAPI(키가 있을 때). 사진은 탭 안에서 WebP 480px로 줄임 | `kk_media_<단계>_*.json` 묶음 |
| `check_pages.py` | **한국 IP** (맥 터미널) | 지역 명소마다 출처로 적힌 시군구 누리집 페이지를 열어 이름이 실제로 나오는지 확인, 앞뒤 구절을 근거로 남김 | `kk_media_pages_*.json` 묶음 |
| `ingest.py` | 어디서나 | 묶음들을 합쳐 사진 파일과 표 네 개를 씀 | `web/media/p/*.webp`, `data/media/*.csv`, `*.parquet` |

## 왜 브라우저(또는 한국 IP)인가

- `khs.go.kr`, `data.go.kr`, 시군구 누리집(`*.go.kr`)은 해외 IP를 TLS 단계에서 끊습니다. 클라우드에서는 User-Agent를 바꿔도 안 됩니다.
- Wikimedia API와 `upload.wikimedia.org`는 공용 클라우드 IP에 429를 줍니다. `query.wikidata.org`는 됩니다.
- 그래서 수집은 한국에 있는 Chrome 탭에서 각 사이트와 같은 출처로 공식 API를 부르는 방식으로 합니다. 스크래핑이 아니라 공개 API 호출입니다.

## 라이선스 원칙

| 출처 | 쓰는 것 | 라이선스 |
| --- | --- | --- |
| 국가유산청 국가유산검색 오픈API | 설명(content), 종목, 지정일, 소재지, 시대, 분류, 사진 | 사진은 `imageNuri` 가 **A(공공누리 제1유형)** 또는 **E(제0유형)** 인 것만. B·C·D(2~4유형)는 쓰지 않음. 코드 뜻은 국가유산청 오픈API 활용정보(pbinfo3_0202) 기준: A 제1유형, B 제2유형, C 제3유형, D 제4유형, E 제0유형, F AI 학습 허용 |
| 위키미디어 공용 | 사진, 작성자, 라이선스 | CC0, 퍼블릭 도메인, CC BY, CC BY-SA 등 자유 라이선스만. 작성자와 라이선스를 함께 표시해야 함 |
| 한국어 위키백과 | 첫 문단 3문장, 좌표 | CC BY-SA 4.0. 사실 확인의 보조 근거로만 |
| 한국관광공사 TourAPI | 개요, 주소, 대표사진 | 사진은 `cpyrhtDivCd=Type1`(공공누리 제1유형)만 |
| 시군구 누리집 | 이름이 페이지에 있는지 여부와 짧은 구절 | 근거 확인용. 본문을 옮겨 오지 않음 |

## 출력 표 (DuckDB에서 바로 읽기)

```sql
SELECT p.name, p.verified_by, ph.path, ph.license, ph.author
FROM 'data/media/places.parquet' p LEFT JOIN 'data/media/photos.parquet' ph ON ph.pid = p.pid AND ph."primary";
```

- `places`: 장소마다 한 줄. `verified_by` 는 이름을 뒷받침한 출처들(`municipal`, `tourapi`, `khs`, `wikidata`)을 `+` 로 이은 것. 비어 있으면 아직 어디서도 확인되지 않은 장소입니다.
- `photos`: 사진마다 한 줄. `primary` 는 대표 사진(유산은 국가유산청 → TourAPI → 공용, 그 밖은 TourAPI → 국가유산청 → 공용 순).
- `facts`: 필드·값·출처 주소·라이선스.
- `checks`: 시군구 페이지 확인 결과.

## 다시 돌리기

```bash
uv run python scripts/media/targets.py --khs raw/media/khs_list.json
uv run python scripts/media/wikidata.py
# 한국 IP의 Chrome에서 collect.js 머리말대로 KK.khs(), KK.commons(), (키가 있으면) KK.tour() → 묶음 내려받기
# 한국 IP의 터미널에서
uv run python scripts/media/check_pages.py
# 묶음을 raw/media/bundles/ 에 두고
uv run --with duckdb python scripts/media/ingest.py
```

## 2026-12-04 첫 수집 결과

| 묶음 | 장소 | 사진 | 근거로 확인된 장소 |
| --- | --- | --- | --- |
| 랜드마크 | 116 | 58 | 67 |
| PR 33 지역 명소 | 583 | 197 | 455 |
| 국가지정 유산 | 1,741 | 1,424 | 1,741 |

- 사진 2,227장(WebP, 긴 변 360px, 30MB): 국가유산청 공공누리 제1유형 1,449장, 위키미디어 공용 778장(CC BY-SA 433, KOGL 제1유형 199, 퍼블릭 도메인 61, CC BY 55, CC0 29 …).
- 출처가 붙은 사실 16,292건.
- **PR 33 명소 재검증**: 583곳 중 366곳은 출처로 적힌 시군구 페이지에 이름이 실제로 있음(이 가운데 171곳은 PR 33에서 `verified=false` 였던 곳). 국가유산청·위키데이터까지 합치면 455곳이 근거 있음. **128곳은 아직 어디서도 확인되지 않음**: 출처 페이지가 404·500이거나 열리지 않음(93곳), 또는 페이지에 이름이 없음. PR 33에서 `verified=true` 였지만 페이지에서 이름을 못 찾은 곳도 26곳. 목록은
  `SELECT * FROM 'data/media/places.parquet' WHERE "group"='local' AND coalesce(verified_by,'')=''`.
- **TourAPI 추가(같은 날, `tour.py`)**: 랜드마크·지역 명소 699곳 중 400곳을 관광공사 항목과 3 km 안에서 대조, 268곳에서 공공누리 제1유형 사진을 받음. 합친 뒤 사진 2,495장(33.6MB), 사실 17,485건. 지역 명소 583곳 중 506곳이 근거 있음(관광공사 359곳), **어디서도 확인되지 않은 곳은 128 → 77곳**. 랜드마크는 사진 61곳, 근거 73곳.

## 화면

`scripts/media/ingest.py` 가 `web/data/media.json`(장소마다 대표 사진, 작성자·라이선스, 공식 설명과 출처, 지정일·시대·소재지)을 함께 씁니다. `web/js/media.js` 가 처음 쓸 때 한 번 받아,
- 명소 툴팁(`landmarks.js`)과 국가유산 툴팁(`logos.js`)에 사진·설명·출처를,
- 도시 패널의 "명소" 카드에 사진과, 사진·설명 출처 링크를 붙입니다.

TourAPI(`scripts/media/tour.py`, 한국 IP 터미널에서 `PUBLIC_DATA_API_KEY` 로)는 랜드마크·지역 명소의 관광공사 개요·대표사진(공공누리 제1유형)을 더합니다.
