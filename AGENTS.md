# AGENTS.md — 칸칸대한민국 (KanKan Korea) 작업 안내

AI 코딩 에이전트(Grok Build, Claude Code 등)와 사람이 함께 쓰는 저장소 규칙입니다. 자세한 기여 안내는 [CONTRIBUTING.md](CONTRIBUTING.md).

## 프로젝트
- 공공데이터를 1km 육각 칸 약 4만 개에 담은 대한민국 전략 게임풍 지도. 운영: https://kankan-korea.pages.dev
- `web/`: 빌드 없는 정적 웹앱 (Canvas 2D ES 모듈, `web/js/`). 데이터는 `web/data/` (Python 파이프라인 `scripts/` 가 만듦)
- `worker/index.js`, `worker/chat.js`: 유일한 서버 코드. 지도 도우미 챗봇 (xAI Grok `grok-4.7`, Responses API, `XAI_API_KEY`)
- `tests/`: Playwright 스위트 (약 250개). `tools/`: 공유 페이지·3D 세계유산 굽기 (Node)

## 브랜치와 PR
- 작업 브랜치에서 **`dev` 로 PR**. `main` 은 운영 배포 브랜치라 `dev` → `main` PR 로만 바뀝니다.
- CI(`.github/workflows/ci.yml`): gitleaks → 정적 검사 → Playwright → Cloudflare 배포 → 배포 후 스모크 테스트.
- 커밋 메시지는 바뀐 곳을 앞에: `web: …`, `scripts: …`, `tests: …`

## 확인 방법
```bash
cd web && python3 -m http.server 8765                  # 지도 보기
cd tests && npm ci && npx playwright install chromium
npx playwright test                                    # 전체 (web/ 를 dist/ 로 빌드해 8799 포트)
npx playwright test specs/grade.spec.js -g "도우미"     # 일부만
```
- 바꾼 화면에 맞는 테스트를 같이 추가·수정합니다. 테스트를 끄거나 건너뛰어 통과시키지 않습니다.
- 테스트에서 전국 지도가 필요하면 `wholeCountry()` (첫 화면 기본 중심은 부산).

## 지켜야 할 것
- 화면 문구는 자연스러운 한국어. 게임 번역투(알마낙, 자료실 등) 대신 연감·출처 같은 말. UI에 "문명"이라는 단어를 쓰지 않습니다 (`tools/build_share.mjs` BANNED 목록).
- 키·토큰·`.env` 는 커밋하지 않습니다. 데이터 API 키는 `.env.example` 참고.
- 데이터(`web/data/`)를 바꾸면 원자료와 스크립트를 PR 에 적습니다. 공공누리 제1유형 자료만 씁니다.
- 지자체·기업 로고는 MIT 대상이 아닙니다. Firaxis·Civilization 과 무관함을 유지합니다.
