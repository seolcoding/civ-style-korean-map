# 칸칸대한민국 — 공공데이터로 만든 문명 스타일 대한민국 지도

인구, 일자리, 집값, 출산율, 통근 흐름까지. 통계청·SGIS·한국은행 등 공개 데이터를 **1km 육각 칸 4만 개**에 담아, 전략 게임 지도처럼 둘러보는 대한민국 지도입니다.

**▶ 바로 써 보기: https://kankan.seolcoding.com**  ·  [English](README.en.md)  ·  테스트 버전(dev 브랜치): https://dev-kankan-korea.seolcoding.workers.dev

![사용법 데모](docs/media/demo.gif)

> 고화질 영상: [docs/media/demo.mp4](docs/media/demo.mp4)

Andrej Karpathy 의 [usaciv](https://karpathy.ai/usaciv/) (미국 공공데이터로 만든 문명 스타일 지도)에서 영감을 받아, 한국 공공데이터로 처음부터 다시 만들었습니다.

## 간단 사용법

| 하고 싶은 것 | 방법 |
| --- | --- |
| 지도 움직이기 | 마우스 휠·핀치로 확대, 끌어서 이동. 오른쪽 아래 미니맵을 누르면 그 자리로 |
| 우리 동네 찾기 | 위쪽 검색창에 "강남구", "ㅁㅇ"(초성)처럼 입력 → Enter. 도시 패널에 인구·산출·전국 순위가 나옵니다 |
| 다른 지표 보기 | 왼쪽 **렌즈** 목록에서 인구밀도, 집값, 출산율, 소멸위험, 통근 흐름 등 선택. 범례에 색이 뜻하는 구간과 상·하위 5곳이 나옵니다 |
| 비교 단위 바꾸기 | 범례의 "비교 단위"에서 자동 / 시도 / 시군구 |
| 시간 여행 | 시간 렌즈를 고르면 위에 연도 슬라이더가 나옵니다. ▶ 로 재생, "변화"를 켜면 첫 해 대비 증감 |
| 추천 장면 | 위쪽 **장면** 메뉴: 서울 아파트값, 강남 통근권, 시도 출산율, 반도체 도시 등 |
| 공유 | 🔗 링크 복사, X에 올리기, 카드 이미지(9:16 스토리, 4:5 피드) 저장. 받은 사람은 같은 화면을 봅니다 |
| 더 보기 | 조언자(지역별 해설), 도시 일람(230개 시군구를 표와 산점도로) |
| 틀어 두기 | 위쪽 **틀어 두기** → 드라이브(전국을 천천히 돌며 비춤) 또는 이야기(장면을 자막과 함께 차례로). 링크로 바로: [`?play=drive`](https://kankan.seolcoding.com/?play=drive), [`?play=story`](https://kankan.seolcoding.com/?play=story) |
| 실사 3D | 해운대구 패널의 **실사 3D**: 브이월드 3D 건물로 해운대·마린시티를 돌려 봅니다 (브이월드가 한국 접속만 받아 해외에서는 건물이 뜨지 않습니다) |
| 지도 도우미 | 위쪽 **도우미**: 지금 보는 지도를 바탕으로 학년 눈높이에 맞춰 AI(xAI Grok)가 답합니다 |

| 도시 뷰 (디오라마) | 세계유산 3D | 해양수도 부산 |
| --- | --- | --- |
| ![도시 뷰](docs/media/cityview.png) | ![세계유산 3D](docs/media/wonder3d.png) | ![부산](docs/media/busan.png) |

| 도시 패널 | 시간 여행 |
| --- | --- |
| ![도시 패널](docs/media/city-panel.png) | ![시간 여행](docs/media/timeline.png) |

## 앞으로

- **대한민국 공공데이터를 눈으로 보는 플랫폼.** 국가데이터처 직원들에게 공개했고, 함께 공공데이터를 시각적으로 보여 주는 플랫폼으로 키워 갈 계획입니다.
- **실시간 데이터, Grok과 함께.** 지금은 공공 API에서 받아 손으로 다시 만듭니다. 다음은 데이터를 계속 수집하고 갱신하는 파이프라인이며, 수집·검증·요약을 Grok과 함께 만듭니다.
- **Grok으로 운영.** 지도 도우미는 이미 Grok API로 답합니다. 다음은 도우미가 지도를 직접 움직이는 것(장소로 이동, 주제 바꾸기)입니다.
- **교육 서비스.** 학년별 지도와 답변은 이미 교육과정 성취기준에 맞춰져 있고, 수업에서 바로 쓸 수 있는 서비스로 다듬습니다.

## 데이터 → 게임 개념

| 게임 | 데이터 |
| --- | --- |
| 나라 / 도 | 대한민국 / 16개 시도 (전남광주통합특별시 포함) |
| 도시 | 기초자치단체 230곳 (시·군·자치구). 일반구는 시의 구역 |
| 지형 | 고도 평균·기복 → 초원·평원·구릉·산, 인구밀도 → 시가지 |
| 식량 | 경지면적 |
| 생산 | 광업·제조·에너지·건설 종사자 |
| 금 | 지역내총생산(GRDP) |
| 과학 | 정보통신·전문과학·교육 종사자 |
| 문화 | 예술·여가·숙박음식 종사자 |
| 시민 | 주민등록인구, 연령 구성 |
| 교역로 | 통근, 인구 이동, 철도 화물, SRT 여객 |
| 불가사의 | 유네스코 세계유산, 국가지정 국가유산 |

## 구조

```
web/        정적 웹앱 (빌드 없음). index.html, js/(Canvas 2D 모듈), css/, data/(가공된 데이터), assets/logos/
  c/, s/, og/  시군구·장면별 공유 페이지와 미리보기 카드 (tools/build_share.mjs 가 만듦)
scripts/    데이터 파이프라인 (Python). 공공 API → web/data/*.json
tools/      공유 페이지·카드 생성 (Node)
tests/      Playwright 테스트 (데이터 정합, 렌즈, 모바일, 공유, 성능)
docs/       공유 링크 구조(SHARE.md), 데모 영상
```

서버에서 계산하는 것은 없습니다. 미리 계산한 정적 파일을 브라우저가 단계별로 받아 그립니다(첫 화면 약 1초, 조작 가능까지 약 3초).

## 로컬에서 실행

```bash
git clone https://github.com/seolcoding/civ-style-korean-map.git
cd civ-style-korean-map/web
python3 -m http.server 8765
# http://localhost:8765
```

키도 빌드도 필요 없습니다.

## 테스트

```bash
cd tests
npm ci
npx playwright install chromium
npx playwright test            # web/ 를 포트 8799 로 띄워서 약 250개 테스트
CIV_URL=https://kankan.seolcoding.com npx playwright test   # 배포된 사이트 점검
```

출시 기준은 [tests/RELEASE.md](tests/RELEASE.md) 에 있습니다.

## 데이터 다시 만들기

저장소에는 가공된 결과(`web/data/`)만 들어 있고, 원자료(`raw/`)와 중간 산출물(`build/`)은 들어 있지 않습니다. 직접 다시 만들려면 API 키가 필요합니다. 키마다 용도와 발급 방법은 [.env.example](.env.example) 에 자세히 적혀 있습니다.

```bash
cp .env.example .env      # 키 채우기
set -a; source .env; set +a
uv sync
uv run python scripts/grid.py         # 행정동 경계 + 인구 → 헥스 격자
uv run python scripts/dem.py          # 고도 타일 샘플링
uv run python scripts/gridpop.py      # SGIS 1km 격자 인구·종사자
uv run python scripts/sgis_jobs.py    # SGIS 일터 종사자
uv run python scripts/extra.py        # 급여·학력·지목·재난·실거래가·기후
uv run python scripts/extra2.py       # 출산율·빈집·1인가구·외국인·의사·고용률
uv run python scripts/sgis_themes.py  # SGIS 생활 지표 + lens_catalog.json
uv run python scripts/ecos_regions.py # 한국은행 ECOS 시도 금고
uv run python scripts/build.py        # 결합 → web/data/*.json
uv run python scripts/timeline.py     # 연도별 시계열
uv run python scripts/transport.py    # 철도 역 승하차, SRT
uv run python scripts/flows.py        # 통근·인구이동·화물 흐름
node tools/build_share.mjs            # 공유 페이지·카드 (tests 의 Playwright 사용)
```

## 브랜치와 배포

- `main` → Cloudflare Workers 프로덕션 (https://kankan.seolcoding.com, 같은 사이트가 https://kankan-korea.seolcoding.workers.dev 로도 열립니다). 보호 브랜치라 PR 로만 바뀝니다.
- `dev` → Cloudflare Workers 프리뷰 (https://dev-kankan-korea.seolcoding.workers.dev). 작업과 PR 은 여기로.
- GitHub Actions(`.github/workflows/ci.yml`)가 PR·push 마다 gitleaks 시크릿 스캔, 정적 검사, Playwright 테스트를 돌리고, 통과하면 push 된 브랜치를 배포합니다.

## 만든 사람과 문의

- **만든 사람**: 설코딩 ([@seolcoding](https://github.com/seolcoding)) — 기획, 데이터 가공, 개발
  - 설동헌. 부산의 AI 엔지니어이자 기업·공공 AI 강사 ([seolcoding.com](https://seolcoding.com)). 부산교통공사에서 10년 일하며 생성형 AI 직원 교육 챗봇(행정안전부장관상)과 공공데이터 탐색 시스템(부산광역시장상)을 만들었고, 2025년 12월부터 삼성전자 등 기업 19곳과 공공기관에서 AI Agent·RAG·MCP 강의 748시간을 했습니다. KOSIS MCP(국가통계포털 통계표 25만여 개 자연어 조회), DeepNews(뉴스 1억여 건 검색 MCP 서버)를 만들었습니다.
- **문의 · 제휴 · 강연 · 데이터 활용**: [문의 이슈 열기](https://github.com/seolcoding/civ-style-korean-map/issues/new?template=inquiry.md) 또는 이메일 ssalssi1@gmail.com
- **데이터 오류 · 로고 삭제 요청**: 지도 오른쪽 아래 **정보 · 문의** → "오류 신고". 보던 화면의 주소·렌즈·값이 채워진 이슈가 열립니다.

연락 창구는 `web/site.json` 의 `credits`, `contact_url`, `contact_email`, `report_url` 에서 한 번에 바꿉니다. `contact_email` 이 있으면 정보 창에 이메일 문의 버튼이 함께 나옵니다. 새 이슈는 `.github/workflows/triage.yml` 이 종류별 라벨을 붙이고 접수 댓글을 남깁니다.

## 기여

이슈와 PR 환영합니다. [CONTRIBUTING.md](CONTRIBUTING.md) 를 봐 주세요. 데이터 오류 제보는 이슈의 "데이터 오류" 양식으로 받습니다.

## 라이선스와 출처

- **코드**: [MIT](LICENSE). 소스 코드(web/js, web/css, web/index.html, scripts, tools, tests 등)에만 적용되고, `web/data` 의 데이터와 `web/assets/logos` 의 로고는 제외입니다.
- **데이터**: 통계청 KOSIS·SGIS, 행정안전부, 공공데이터포털, 한국은행 ECOS, 기상청, 국가유산청 등 공공데이터(공공누리 제1유형, 출처 표시)와 © OpenStreetMap 기여자(ODbL). 자세한 내용은 [DATA_LICENSE.md](DATA_LICENSE.md).
- **로고**: 지자체·대학·기업·기관 로고는 각 권리자의 저작물·상표이며 **MIT 에 포함되지 않습니다**. 식별 목적으로만 표시하며, 삭제 요청은 이슈로 받습니다.
- **영감**: [usaciv](https://karpathy.ai/usaciv/) by Andrej Karpathy

이 지도는 공개 통계를 가공한 참고 자료이며 공식 통계가 아닙니다. Firaxis Games, 2K, Sid Meier's Civilization 시리즈와 관련이 없습니다.
