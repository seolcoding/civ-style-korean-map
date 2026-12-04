# 도메인 연결 절차

추천 구성: `kankan.kr` 을 메인으로, `kankankorea.com` 을 글로벌용으로 사서 메인으로 301 넘깁니다. `kankan-korea.pages.dev` 는 그대로 두고 대표 주소만 바꿉니다. 구매 전에 등록 가능한지 가비아·Cloudflare 에서 직접 검색하세요 (아래 가격은 2026-12 기준 참고값).

| 도메인 | 등록처 | 연 비용 |
| --- | --- | --- |
| kankan.kr | 가비아 등 국내 등록대행자 (.kr 은 Cloudflare 에서 팔지 않음) | 약 24,200원 (VAT 포함) |
| kankankorea.com | Cloudflare Registrar | 약 $11 |

## 1. 사람이 할 일 (계정·결제)

1. 도메인 구매
2. `.kr`: 가비아 관리 화면에서 네임서버를 Cloudflare 가 알려 준 두 개로 바꿈 (Cloudflare 대시보드 → Add a domain → Free 플랜)
3. Cloudflare 대시보드 → Workers & Pages → `kankan-korea` → Custom domains → `kankan.kr` 과 `www.kankan.kr` 추가
4. `kankankorea.com` → Rules → Redirect Rules 로 `https://kankan.kr${path}` 에 301 (쿼리 유지)
5. (선택) Email Routing 으로 `hello@kankan.kr` → 개인 메일 전달

## 2. 저장소에서 바꿀 것 (Claude 에게 맡기면 됨)

대표 주소는 `web/site.json` 의 `base_url` 한 곳이 원본입니다.

1. `web/site.json` → `"base_url": "https://kankan.kr"`
2. `node tools/build_share.mjs --pages` → 공유 페이지(`web/c/`, `web/s/`), `sitemap.xml`, `robots.txt` 다시 생성
3. `web/index.html` 의 canonical, `og:url`, `og:image`, `twitter:image` 주소
4. `README.md`, `.github/ISSUE_TEMPLATE/config.yml`, `tests/RELEASE.md` 의 링크
5. `docs/launch/*.md` 의 링크

## 3. 연결 뒤 확인

- Google Search Console, 네이버 서치어드바이저에 `https://kankan.kr` 등록하고 sitemap 제출
- 카카오톡 공유 미리보기 캐시 초기화: [카카오 공유 디버거](https://developers.kakao.com/tool/debugger/sharing)
- 예전 `pages.dev` 링크가 계속 열리는지 (같은 사이트가 두 주소로 열리되 canonical 은 새 주소)
