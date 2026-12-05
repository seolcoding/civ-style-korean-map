# human.md — 사람이 직접 해야 하는 일

Claude 가 자동화할 수 없는 일(계정·결제·외부 서비스 설정·판단)을 모아 둡니다. 끝낸 항목은 `[x]` 로 바꾸고 날짜를 적어 주세요. 다른 작업에서 생긴 할 일도 여기에 이어서 적습니다.

## 다음 개선 10개 (2026-12-04, PR #55)

자동으로 되는 것: 첫 화면 이름표, 내 위치로·우리 동네, 폰 첫 화면, `/area/` 지역 페이지 3,790쪽, `?embed`, 해시 캐시·PWA, 배포 후 스모크 테스트.

- [ ] **카카오톡 공유 켜기.** [Kakao Developers](https://developers.kakao.com) → 내 애플리케이션 → 앱 만들기 → 앱 키의 **JavaScript 키** 복사 → 플랫폼 > Web 에 `https://kankan-korea.pages.dev` 와 `https://dev.kankan-korea.pages.dev` 등록 → `web/site.json` 의 `kakao_js_key` 에 넣기 (Claude 에게 키를 주며 "카카오 공유 켜 줘" 라고 해도 됩니다). JavaScript 키는 등록한 도메인에서만 동작해 공개돼도 괜찮은 값입니다.
- [ ] **Google Search Console 에 `sitemap-areas.xml` 제출.** https://search.google.com/search-console → 사이트 추가 → Sitemaps 에 `sitemap.xml`, `sitemap-areas.xml`. 네이버 서치어드바이저(https://searchadvisor.naver.com)도 같은 방법.
- [ ] **데이터 월간 자동 갱신 러너 준비.** 파이프라인은 `raw/`(원자료)가 있는 컴퓨터에서만 돕니다. 그 맥을 GitHub self-hosted runner 로 등록(저장소 Settings > Actions > Runners > New self-hosted runner, macOS 안내대로 3줄)하고, Settings > Secrets and variables > Actions 에서
  - Variables: `DATA_RUNNER` = `self-hosted`
  - Secrets: `KOSIS_API_KEY`, `PUBLIC_DATA_API_KEY`, `SGIS_CONSUMER_KEY`, `SGIS_CONSUMER_SECRET`, `ECOS_API_KEY`
  를 넣으면 매달 4일 새벽에 갱신 PR 이 dev 로 열립니다(`.github/workflows/data-refresh.yml`). Actions 탭에서 "data-refresh" → Run workflow 로 바로 시험할 수도 있습니다.
- [ ] **언론·지자체에 embed 안내.** `<iframe src="https://kankan-korea.pages.dev/?embed#l=density&c=11680" width="800" height="520" style="border:0" loading="lazy"></iframe>` 처럼 쓰면 지도만 들어갑니다(렌즈·도시는 주소 뒤 `#` 부분).

## 크레딧 · 문의 창구 (2026-12-04)

자동으로 되는 것: 사이트 "정보 · 문의" 창의 크레딧, GitHub 문의 이슈 양식, 이메일 문의 버튼(ssalssi1@gmail.com), 새 이슈 자동 라벨(`inquiry` / `data` / `logo`)과 접수 댓글(`.github/workflows/triage.yml`).

- [ ] **`dev` → `main` 머지로 프로덕션 반영.** 크레딧·문의 변경은 지금 `dev` 프리뷰(https://dev.kankan-korea.pages.dev)에만 있습니다. 프리뷰에서 오른쪽 아래 "정보 · 문의"를 눌러 확인한 뒤 `dev` → `main` PR 을 머지해 주세요.
- [ ] **GitHub 알림 켜기.** 저장소 페이지 오른쪽 위 Watch → "All Activity"(또는 Custom → Issues). 새 문의·신고 이슈가 메일로 옵니다. https://github.com/seolcoding/civ-style-korean-map
- [ ] **Gmail 필터 만들기.** 이메일 문의 제목은 `[칸칸대한민국] 문의` 로 시작합니다. Gmail 검색창에 `subject:"[칸칸대한민국]"` → 필터 만들기 → 라벨 "칸칸" 붙이기, 중요 표시. GitHub 알림 메일도 `from:notifications@github.com civ-style-korean-map` 으로 같은 라벨에 넣으면 한곳에서 봅니다.
- [ ] **답장 약속 지키기.** 자동 접수 댓글이 "보통 3일 안에 답드린다"고 말합니다. 기한을 바꾸려면 `.github/workflows/triage.yml` 의 문구를 고치면 됩니다.
- [ ] **(선택) 공개 메일 주소 분리.** 개인 Gmail 이 사이트와 README 에 공개되어 스팸이 늘 수 있습니다. 별도 주소(예: Gmail 별칭 `ssalssi1+kankan@gmail.com`, 또는 도메인을 사면 `hello@도메인`)로 바꾸려면 `web/site.json` 의 `contact_email` 한 줄과 README 를 고치면 됩니다.
- [ ] **(선택) 로고 삭제 요청 처리.** `logo` 라벨 이슈는 권리자 확인 후 `web/data/logos.json` 과 `web/assets/logos/` 에서 내리고, `web/data/corrections.json` 에 정정 기록을 남깁니다. Claude 에게 이슈 번호를 주면 PR 까지 만들 수 있습니다.

## 지도 도우미 (학년별 지도, 2026-12-04)

학년 모드와 탐구 질문은 바로 동작합니다. AI 도우미 답변만 키가 있어야 켜집니다. 자세한 절차는 [docs/CURRICULUM.md](docs/CURRICULUM.md).

- [ ] **xAI(Grok) API 키 만들기와 월 한도 걸기** ([console.x.ai](https://console.x.ai), 유료, 사용량 과금)
- [ ] **Cloudflare Pages 에 `XAI_API_KEY` 비밀값 추가** (Production, Preview). 넣는 즉시 도우미가 Grok 으로 켜집니다(재배포 불필요)
- [x] `web/site.json` 의 `chat_endpoint` 를 `"/api/chat"` 으로 (2026-12-05, 키가 없으면 화면이 알아서 꺼진 상태로 보임)
- [ ] **(권장) Cloudflare Rate limiting 규칙으로 `/api/chat` 연타 막기**
- [ ] **(선택) 1~2학년 통합교과 성취기준 원문 대조**: 교육부 고시 제2022-33호 [별책 3] 과 `scripts/curriculum/standards_2022.json` 의 `[2슬02-01]` 등 4개 문장

## 홍보 · 도메인 · 수익화

계획 문서: [칸칸대한민국 홍보·도메인·수익화 계획](https://claude.ai/artifact/6i4CiXMJ8YoywAfW3YSupv). 저장소 쪽 준비(후원 버튼 자리, 영문 README, 홍보 초안, 도메인 절차 문서)는 끝났고, 아래는 계정·결제·게시가 필요해 직접 하셔야 하는 일입니다. 끝낸 항목은 체크해 두세요.

### 1주차: 기반

- [ ] **방문 분석 켜기**: Cloudflare 대시보드 → Workers & Pages → `kankan-korea` → Metrics → Web Analytics 켜기. 코드 수정 없이 Cloudflare 가 스크립트를 넣어 줍니다 (무료, 쿠키 없음). 홍보 효과는 링크의 `?ref=` 값으로 나눠 봅니다
- [ ] **도메인 가용성 확인**: 가비아에서 `kankan.kr`, Cloudflare Registrar 에서 `kankankorea.com` 검색 (참고 가격: 연 약 24,200원, 약 $11)
- [ ] **도메인 구매·연결**: [docs/DOMAIN.md](docs/DOMAIN.md) 1장. 끝나면 Claude 에게 "도메인 연결됐어" 라고 하면 2장(저장소 주소 교체)을 처리합니다
- [ ] **후원 계정 만들기**: Buy Me a Coffee, GitHub Sponsors, 토스 익명송금 링크 중 하나. 주소를 Claude 에게 주거나 `web/site.json` 의 `donate_url` 에 넣으면 정보 창에 "후원하기" 버튼이 나옵니다
- [ ] **검색 등록**: Google Search Console, 네이버 서치어드바이저에 사이트 등록, `sitemap.xml` 제출 (도메인 연결 뒤에 하면 한 번에 끝남)

### 2~3주차: 국내 홍보 (초안: [docs/launch/](docs/launch/))

- [ ] GeekNews 에 Show GN 올리기 ([ko-geeknews.md](docs/launch/ko-geeknews.md))
- [ ] X · 스레드 · 링크드인 타래 올리기 ([ko-social.md](docs/launch/ko-social.md)). 공유 카드 이미지는 앱의 "카드 저장" 으로 만들기
- [ ] 커뮤니티 게시 ([ko-community.md](docs/launch/ko-community.md)). 게시판별 자작 홍보 규칙 먼저 확인
- [ ] 언론 제보 메일 ([ko-press.md](docs/launch/ko-press.md)). 받는 주소는 각 매체 누리집에서 확인

### 4주차 이후: 글로벌, 수익화 결정

- [ ] 영문 UI 최소판을 만들지 결정 (Claude 에게 요청 가능). 그 뒤 Reddit, Show HN ([en-reddit.md](docs/launch/en-reddit.md), [en-show-hn.md](docs/launch/en-show-hn.md))
- [ ] 한 달 방문 수를 보고 광고(카카오 애드핏 등) 여부 결정. 추천은 보류
- [ ] 언론사·지자체·교육 문의가 오면 임베드 · 맞춤 지도 견적 응대. 유료 작업에는 로고를 끄는 옵션과 OSM(ODbL) 조건을 먼저 확인

## 홍보 · 도메인 · 수익화 (2026-12-04)

계획 문서: [칸칸대한민국 홍보·도메인·수익화 계획](https://claude.ai/artifact/6i4CiXMJ8YoywAfW3YSupv). 저장소 쪽 준비(후원 버튼 자리, 영문 README, 홍보 초안, 도메인 절차 문서)는 끝났고, 아래는 계정·결제·게시가 필요해 직접 하셔야 하는 일입니다. 끝낸 항목은 체크해 두세요.

### 1주차: 기반

- [ ] **방문 분석 켜기**: Cloudflare 대시보드 → Workers & Pages → `kankan-korea` → Metrics → Web Analytics 켜기. 코드 수정 없이 Cloudflare 가 스크립트를 넣어 줍니다 (무료, 쿠키 없음). 홍보 효과는 링크의 `?ref=` 값으로 나눠 봅니다
- [ ] **도메인 가용성 확인**: 가비아에서 `kankan.kr`, Cloudflare Registrar 에서 `kankankorea.com` 검색 (참고 가격: 연 약 24,200원, 약 $11)
- [ ] **도메인 구매·연결**: [docs/DOMAIN.md](docs/DOMAIN.md) 1장. 끝나면 Claude 에게 "도메인 연결됐어" 라고 하면 2장(저장소 주소 교체)을 처리합니다
- [ ] **후원 계정 만들기**: Buy Me a Coffee, GitHub Sponsors, 토스 익명송금 링크 중 하나. 주소를 Claude 에게 주거나 `web/site.json` 의 `donate_url` 에 넣으면 정보 창에 "후원하기" 버튼이 나옵니다
- [ ] **검색 등록**: Google Search Console, 네이버 서치어드바이저에 사이트 등록, `sitemap.xml` 제출 (도메인 연결 뒤에 하면 한 번에 끝남)

### 2~3주차: 국내 홍보 (초안: [docs/launch/](docs/launch/))

- [ ] GeekNews 에 Show GN 올리기 ([ko-geeknews.md](docs/launch/ko-geeknews.md))
- [ ] X · 스레드 · 링크드인 타래 올리기 ([ko-social.md](docs/launch/ko-social.md)). 공유 카드 이미지는 앱의 "카드 저장" 으로 만들기
- [ ] 커뮤니티 게시 ([ko-community.md](docs/launch/ko-community.md)). 게시판별 자작 홍보 규칙 먼저 확인
- [ ] 언론 제보 메일 ([ko-press.md](docs/launch/ko-press.md)). 받는 주소는 각 매체 누리집에서 확인

### 4주차 이후: 글로벌, 수익화 결정

- [ ] 영문 UI 최소판을 만들지 결정 (Claude 에게 요청 가능). 그 뒤 Reddit, Show HN ([en-reddit.md](docs/launch/en-reddit.md), [en-show-hn.md](docs/launch/en-show-hn.md))
- [ ] 한 달 방문 수를 보고 광고(카카오 애드핏 등) 여부 결정. 추천은 보류
- [ ] 언론사·지자체·교육 문의가 오면 임베드 · 맞춤 지도 견적 응대. 유료 작업에는 로고를 끄는 옵션과 OSM(ODbL) 조건을 먼저 확인

## 스튜디오 — 카드뉴스·영상 메이커 (2026-12-04)

- [ ] 처음 한 번 `https://kankan-korea.pages.dev/#studio=<열쇠>` 로 열어 브라우저에 기억시키기 (열쇠는 프로젝트 스레드에서 전달, 저장소에는 해시만 있음)
- [ ] 열쇠를 바꾸고 싶으면 `printf %s '새열쇠' | sha256sum` 값을 `web/site.json` 의 `studio_lock` 에 넣기
- 사용법: [docs/STUDIO.md](docs/STUDIO.md)
