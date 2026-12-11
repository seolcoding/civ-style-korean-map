# 칸칸 대한민국 소개 자료 한 벌

공공·교육 게시판과 SNS 에 칸칸 대한민국(https://kankan.seolcoding.com)을 소개할 때 그대로 가져다 쓰는 자료입니다. 기능 5개의 스크린샷과 설명 문구, 유튜브 쇼츠용 세로 영상 하나가 들어 있습니다. **아직 어디에도 올리지 않았습니다.** 올리는 일은 사람이 직접 합니다.

- 게시 명의: 설코딩
- 스크린샷과 영상: 2026-12-11 운영 중인 https://kankan.seolcoding.com 화면을 그대로 찍었습니다. 문구의 숫자는 모두 이 화면에 보이는 값입니다. 자료가 갱신되면 숫자도 바뀌므로, 오래 지나 쓸 때는 [다시 만들기](#다시-만들기)로 새로 찍습니다.
- 출처 표기(공통): 통계청·SGIS·한국은행 등 공공데이터(공공누리 제1유형), © OpenStreetMap 기여자.
- 전략 게임 지도처럼 꾸몄지만 특정 게임이나 게임 회사와는 관계가 없습니다. 게임 이름을 상품명처럼 쓰지 않습니다(`docs/launch/README.md` 공통 원칙).

## 한 줄 소개

> 공공데이터를 1km 육각 칸 약 4만 개에 담은 대한민국 지도입니다. 동네 이름을 치면 인구·GRDP 전국 순위와 닮은 도시가 나오고, 출산율·아파트값·치킨집 같은 주제를 눌러 지도를 바꿔 볼 수 있습니다.

짧게 쓸 때: **우리 동네는 전국 몇 등일까? 공공데이터로 만든 칸칸 대한민국 지도에서 찾아보세요.**

## 기능 5개

소개 순서는 내 지역 찾기 → 주제 바꾸기 → 시간 변화 → 수업 활용 → 틀어 두기입니다. 이미지 경로는 이 파일 기준이고, 파일은 모두 [`docs/media/intro/`](../media/intro/)에 있습니다. 가로는 데스크톱 1600x900, 세로는 휴대폰 화면(폭 390, 2배 해상도 780x1688)입니다.

### 1. 우리 동네 찾기

- **제목**: 우리 동네는 전국 몇 위
- **한 문장**: 검색창에 "해운대구"처럼 동네 이름을 치면 인구·GRDP 전국 순위와 닮은 도시, 인구 피라미드가 한 화면에 나옵니다.
- **두세 문장**: 위쪽 검색창에 시·군·구나 동 이름을 치고 고르면 지도가 그곳으로 날아가고 오른쪽에 도시 패널이 열립니다. 예를 들어 부산 해운대구는 인구 368,965명으로 전국 230곳 가운데 51위, GRDP 65위로 나옵니다. "닮은 도시" 칸에서는 인구·나이·소득·집값·산업 등 17개 지표로 견준 비슷한 도시(해운대구는 대구 수성구)를, "연령" 칸에서는 인구 피라미드를 볼 수 있습니다.

| 가로 | 세로 |
| --- | --- |
| ![해운대구 도시 패널: 인구 전국 51위](../media/intro/01-search-city-desktop.png) | ![휴대폰: 해운대구 도시 패널](../media/intro/01-search-city-mobile.png) |
| ![닮은 도시: 대구 수성구 92](../media/intro/01-search-similar-desktop.png) | ![휴대폰: 검색창에 해운대구를 치는 중](../media/intro/01-search-typing-mobile.png) |
| ![연령 구성(인구 피라미드)](../media/intro/01-search-pyramid-desktop.png) | ![휴대폰: 연령 구성](../media/intro/01-search-pyramid-mobile.png) |

파일: `01-search-city-*`(순위), `01-search-similar-*`(닮은 도시), `01-search-pyramid-*`(인구 피라미드), `01-search-typing-mobile`(검색하는 장면)

### 2. 주제 90개 가까이

- **제목**: 주제를 누르면 지도가 바뀐다
- **한 문장**: 왼쪽 주제 목록에서 출산율, 아파트값, 1인가구, 치킨집, 응급실 거리 같은 주제를 누르면 같은 땅이 다른 색으로 칠해집니다.
- **두세 문장**: 주제는 지도·사람·산출·땅·생활·주택·시간 여행 등으로 묶여 있고 2026-12-11 기준 88개입니다. 주제를 고르면 아래 범례에 무엇을 어떻게 셌는지와 전국 값이 함께 나옵니다. 예를 들어 치킨집은 인구 1만 명당 치킨 전문점 수로, 전국 값은 7.8곳입니다.

| 가로 | 세로 |
| --- | --- |
| ![합계출산율 지도](../media/intro/02-topics-births-desktop.png) | ![휴대폰: 합계출산율](../media/intro/02-topics-births-mobile.png) |
| ![치킨집 지도](../media/intro/02-topics-chicken-desktop.png) | ![휴대폰: 주제 목록](../media/intro/02-topics-list-mobile.png) |

같은 묶음의 다른 컷: `02-topics-apartment-*`(아파트값), `02-topics-er-*`(응급실 거리), `02-topics-chicken-mobile`

### 3. 시간 여행

- **제목**: 2008년부터 지금까지
- **한 문장**: 주제 목록의 "시간 여행"에서 주제를 고르면 연도 슬라이더가 나와, 재생을 누르거나 끌어서 해마다 바뀐 지도를 봅니다.
- **두세 문장**: 시간 여행 주제는 인구밀도, 중위연령, 고령인구, 인구 재생산 지표, GRDP 등 10개입니다. 인구밀도는 2008년부터 2026년까지 볼 수 있고, "변화"를 켜면 2008년보다 늘어난 곳은 파랗게, 줄어든 곳은 붉게 칠해집니다.

| 가로 | 세로 |
| --- | --- |
| ![인구밀도 2008년](../media/intro/03-time-2008-desktop.png) | ![휴대폰: 2008년 대비 변화](../media/intro/03-time-change-mobile.png) |
| ![인구밀도 2026년, 2008년 대비 변화](../media/intro/03-time-change-desktop.png) | ![휴대폰: 인구밀도 2008년](../media/intro/03-time-2008-mobile.png) |

### 4. 학년 지도와 AI 도우미

- **제목**: 우리 반 학년에 맞춘 지도
- **한 문장**: 위쪽 "학년"에서 학년을 고르면 그 학년 교과서 단원에 나오는 주제만 남고, "도우미"가 그 학년 눈높이로 답합니다.
- **두세 문장**: 1~6학년과 중학교, 고등학교 가운데 고르면 주제 목록 맨 위에 교과서 단원이 생기고, 단원을 누르면 이어지는 지도와 물어볼 만한 질문이 나옵니다(2022 개정 교육과정 성취기준 바탕). 질문을 누르면 지도 도우미가 지금 보고 있는 지도를 바탕으로 답합니다. 답은 xAI Grok 이 만든 것이라 틀릴 수 있다는 안내가 함께 나옵니다. 학년 설정은 그 브라우저에만 저장되고 이름이나 학교 같은 개인정보는 묻지 않습니다.

| 가로 | 세로 |
| --- | --- |
| ![5학년 교과서 단원과 연평균 기온 지도](../media/intro/04-grade-unit-desktop.png) | ![휴대폰: 5학년 교과서 단원](../media/intro/04-grade-unit-mobile.png) |
| ![도우미가 5학년 눈높이로 답한 화면](../media/intro/04-grade-helper-desktop.png) | ![휴대폰: 도우미 답](../media/intro/04-grade-helper-mobile.png) |
| ![내 지도 설정에서 5학년 고르기](../media/intro/04-grade-pick-desktop.png) | ![휴대폰: 내 지도 설정](../media/intro/04-grade-pick-mobile.png) |

도우미 답은 찍을 때마다 조금씩 다릅니다. 여기 실은 두 장은 별표(`**`)가 보이지 않는 답입니다.

### 5. 장면과 틀어 두기

- **제목**: 틀어 두면 지도가 알아서
- **한 문장**: "장면"에서 한 번 눌러 보는 지도 13장을 고르고, "틀어 두기"를 켜면 지도가 자막과 함께 알아서 돌아다닙니다.
- **두세 문장**: 장면에는 시도별 1인당 GRDP, 시도별 합계출산율, 서울 25개 구 아파트값 같은 지도가 한 줄 설명과 함께 들어 있습니다. 틀어 두기의 "드라이브"는 세계유산·명소·눈에 띄는 동네를 차례로 들르고, "이야기"는 주제 하나를 1위부터 들려줍니다. 예를 들어 "치킨집이 많은 동네"는 인구 1만 명당 치킨집 17.3곳인 평창군에서 시작합니다. 교실 화면이나 전시 공간에 틀어 두기 좋습니다.

| 가로 | 세로 |
| --- | --- |
| ![장면 목록](../media/intro/05-scenes-list-desktop.png) | ![휴대폰: 장면 목록](../media/intro/05-scenes-list-mobile.png) |
| ![이야기: 치킨집이 많은 동네 1위 평창군](../media/intro/05-tour-story-desktop.png) | ![휴대폰: 드라이브](../media/intro/05-tour-drive-mobile.png) |

같은 묶음의 다른 컷: `05-tour-menu-*`(틀어 두기 메뉴), `05-tour-drive-desktop`, `05-tour-story-mobile`

## 쇼츠 영상

- 파일: [`docs/media/intro/kankan-intro-shorts.mp4`](../media/intro/kankan-intro-shorts.mp4)
- 1080x1920(9:16), 30 fps, 28.0초, H.264 + AAC 스테레오 48kHz. 자막은 화면에 구워 넣었고, 아래쪽 18%(쇼츠·릴스 버튼 자리)에는 자막을 두지 않았습니다.
- 그림: 운영 사이트를 휴대폰 화면(540x960, 2배)으로 띄워 놓고, 실제로 검색하고 누른 화면을 녹화했습니다. 일부 구간은 1.5~2.4배 빠르게 돌렸고, 도우미가 답을 만드는 15초 남짓은 잘라 냈습니다.
- 자막: 상자가 튀어나오고 낱말이 하나씩 올라오며, 핵심 낱말과 숫자는 노란 칩으로 튀어 들어옵니다. 마지막 장면까지 모든 장면에 자막이 있습니다.
- 소리
  - 배경음: Google Lyria 3 (`lyria-3-clip-preview`, Gemini API)로 2026-12-11에 만든 28.7초 곡입니다([`kankan-intro-music-lyria.mp3`](../media/intro/kankan-intro-music-lyria.mp3), 모델·날짜·프롬프트 기록은 [`kankan-intro-music-lyria.txt`](../media/intro/kankan-intro-music-lyria.txt)). 효과음이 날 때마다 배경음이 잠깐 줄어들고(사이드체인), 끝에서 1.6초 동안 페이드아웃합니다.
  - 프롬프트: "Instrumental only, no vocals. A bright, playful and bouncy 30-second background track for a vertical short video that shows a colourful hexagon map of Korea. Upbeat around 118 BPM, major key, marimba and pizzicato strings leading, light plucky synth, finger snaps and soft claps, a warm bass line. Curious and cheerful like a puzzle game, with small playful accents every few bars, building a little toward the end and finishing on a clear final hit at 30 seconds."
  - 효과음: `tools/intro/sfx.mjs` 가 사인파와 잡음으로 직접 합성했습니다(외부 음원 없음).
  - 음량: 두 번에 걸쳐 정규화해 통합 음량 -14 LUFS, 트루 피크 -1.5 dBTP 이하입니다(클리핑 없음).
- 자막 글꼴: Pretendard(SIL Open Font License 1.1), 사이트와 같은 글꼴입니다.

### 장면별 자막 대본

| 시간(초) | 화면 | 자막 | 효과음 |
| --- | --- | --- | --- |
| 0.0–2.7 | 전국 지도로 천천히 다가감 | 우리 동네, / 전국 **몇 등**일까? | 상승음, 팝 |
| 2.7–4.6 | 검색창에 "해운대구"를 침 | 이름만 치면 / **끝** | 장면 전환, 팝, 타자 소리, 누름 |
| 4.6–6.1 | 해운대구 도시 패널(#51 인구 /230) | 해운대구는 / 인구 전국 **51위** | 팝, 종소리 |
| 6.1–7.7 | 닮은 도시 칸(수성구 대구 92) | 해운대구랑 닮은 곳 / **대구 수성구** | 누름, 팝 |
| 7.7–12.3 | 출산율 → 아파트값 → 치킨집 → 응급실 거리 | 누르는 대로 지도가 바뀐다 / **출산율** → **아파트값** → **치킨집** → **응급실 거리** | 장면 전환, 주제마다 누름·팝 |
| 12.3–15.2 | 시간 여행 인구밀도, 2008년부터 해마다 | **2008** → **2026** / 18년이 몇 초 만에 | 장면 전환, 팝 |
| 15.2–16.3 | "변화" 켬 | 어디가 늘고 / 어디가 **줄었을까**? | 누름, 팝 |
| 16.3–18.8 | 5학년 교과서 단원, 연평균 기온, 질문 누름 | **5학년** 교과서 지도만 / 쏙 골라 줘요 | 장면 전환, 누름 |
| 18.8–21.0 | 지도 도우미의 답 | 궁금하면 물어봐요 / **AI 도우미** | 팝, 종소리 |
| 21.0–22.4 | 틀어 두기 → 이야기 "치킨집이 많은 동네" | 틀어만 두면 / 지도가 **알아서** | 장면 전환, 누름 |
| 22.4–25.0 | 평창군 도시 뷰(인구 1만 명당 치킨집 17.3곳) | 인구 대비 치킨집 1위? / **평창군** | 팝, 종소리 |
| 25.0–28.0 | 마지막 장면 | 우리 동네는 몇 등일까? / **칸칸 대한민국** / **kankan.seolcoding.com** / 지금 우리 동네를 검색해 보세요 · 공공데이터 지도 · 만든 곳 설코딩 | 장면 전환, 세 음 마무리 |

굵은 글씨는 노란 칩으로 강조한 부분, `/` 는 줄바꿈입니다. "18년"은 화면의 2008~2026 에서 센 햇수입니다.

### 올릴 때 제목·설명 예시

- 제목: 우리 동네는 전국 몇 등일까? 공공데이터 지도 칸칸 대한민국
- 설명:

```
동네 이름을 치면 인구·GRDP 전국 순위와 닮은 도시가 나옵니다.
출산율, 아파트값, 치킨집까지 주제 90개 가까이를 지도로 바꿔 보고, 2008년부터의 변화도 볼 수 있습니다.
https://kankan.seolcoding.com/?ref=shorts

출처: 통계청·SGIS·한국은행 등 공공데이터(공공누리 제1유형), © OpenStreetMap 기여자
만든 곳: 설코딩
```

## 쓰는 법

| 어디에 | 무엇을 | 비고 |
| --- | --- | --- |
| 공공기관·교육청 게시판, 보도자료 | 한 줄 소개 + 기능 1·2·3 의 가로 이미지(`01-search-city-desktop`, `02-topics-births-desktop`, `03-time-change-desktop`) | 본문 맨 위에 `01-search-city-desktop` 한 장이면 충분합니다. 출처 표기를 본문 끝에 붙입니다. |
| 교사 커뮤니티, 학교 안내문 | 기능 4·5 의 가로 이미지(`04-grade-unit-desktop`, `04-grade-helper-desktop`, `05-tour-story-desktop`) | "학년 고르기 → 단원 → 도우미에게 묻기" 순서로 붙이고, 도우미 답이 틀릴 수 있다는 안내를 함께 적습니다. |
| 인스타그램·스레드 캐러셀, 카카오톡 | 세로 이미지 5장(`01-search-city-mobile`, `02-topics-births-mobile`, `03-time-change-mobile`, `04-grade-unit-mobile`, `05-tour-drive-mobile`) | 기능 순서대로 넘기게 하고, 각 장 설명은 위의 "한 문장"을 씁니다. |
| X·페이스북·링크드인 한 장 | `01-search-city-desktop` 또는 `02-topics-chicken-desktop` | 짧은 소개 문장과 링크. |
| 유튜브 쇼츠, 인스타 릴스, 틱톡 | `kankan-intro-shorts.mp4` | 위의 제목·설명 예시를 쓰고, 링크의 `?ref=` 는 채널마다 바꿉니다(`shorts`, `reels` 등). |

- 링크에는 채널마다 `?ref=채널명` 을 붙입니다(예: `https://kankan.seolcoding.com/?ref=edu-board`).
- 이미지에는 브라우저 창이나 개인 정보가 찍혀 있지 않습니다. 잘라 쓸 때도 위쪽 바의 "칸칸대한민국" 이름이 보이게 두면 좋습니다.

## 다시 만들기

`tools/intro/` 의 스크립트가 운영 사이트를 읽기만 하며 다시 찍습니다(Playwright 는 `tests/` 의 것을 씁니다).

```bash
cd tests && npm ci && npx playwright install chromium && cd ..
node tools/intro/shoot.mjs                  # 스크린샷 전부 (기능 하나만: node tools/intro/shoot.mjs search mobile)
node tools/intro/record.mjs                 # 영상용 세로 화면 녹화 → tools/intro/.work/ (커밋하지 않음)
node --env-file=.env tools/intro/lyria.mjs  # 배경음을 새로 만들 때만 (Lyria 3, .env 의 GEMINI_API_KEY) → docs/media/intro/kankan-intro-music-lyria.mp3
node tools/intro/build.mjs                  # 자막·효과음·배경음을 얹고 -14 LUFS 로 맞춰 kankan-intro-shorts.mp4
```

- 찍기 전에 첫 방문 안내 두 개("장면" 안내 패널, 위쪽 한 줄 안내)를 이미 본 것으로 두어 지도를 가리지 않게 합니다. 처음 몇 초 동안 주제 목록이 비어 있으므로 목록이 찰 때까지 기다립니다.
- 도우미 답에 별표(`**`)가 그대로 보이면 그 화면은 쓰지 않고 다시 묻습니다(세 번까지).
- 자막에 넣는 숫자는 녹화 화면에 실제로 나오는 값이어야 합니다. 다시 녹화해 숫자가 바뀌면 `tools/intro/build.mjs` 의 `SEGMENTS` 자막과 이 문서를 함께 고칩니다.
