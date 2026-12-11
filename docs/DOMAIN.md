# 도메인 연결

대표 주소는 `https://kankan.seolcoding.com` 입니다 (2026-12-11 연결). 같은 사이트가 `https://kankan-korea.seolcoding.workers.dev` 로도 열리고, canonical 과 공유 링크는 대표 주소를 가리킵니다.

| 주소 | 무엇 |
| --- | --- |
| https://kankan.seolcoding.com | 대표 주소 (`main` 배포) |
| https://kankan-korea.seolcoding.workers.dev | 같은 Worker 의 workers.dev 주소. CI 스모크 테스트가 이 주소를 봅니다 |
| https://dev-kankan-korea.seolcoding.workers.dev | `dev` 프리뷰 |
| https://kankan-korea.pages.dev | 옛 Cloudflare Pages 프로젝트. 2026-12-08 배포에서 멈춰 있고 더 갱신되지 않습니다 |

## 1. 어떻게 연결돼 있나

- `cloudflare.config.ts` 의 `worker.domains: ["kankan.seolcoding.com"]` 이 원본입니다. `main` 에 push 되면 CI 의 `cf deploy` 가 Worker 를 올리면서 이 도메인을 붙이고, Cloudflare 가 DNS 레코드와 인증서를 만듭니다 ([Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)). 존 `seolcoding.com` 은 같은 Cloudflare 계정에 있습니다.
- `workersDev: true` 라 workers.dev 주소도 계속 열립니다.
- `dev` 프리뷰 배포(`cf previews deploy`)는 도메인 설정을 적용하지 않습니다.
- 도메인을 처음 붙이거나 바꾸는 배포에는 CI 의 `CLOUDFLARE_API_TOKEN` 에 **Zone > Workers Routes > Edit** 권한(대상 존 `seolcoding.com`)이 있어야 합니다 ([Routes and Custom Domains](https://developers.cloudflare.com/workers/authorization/workers/#routes-and-custom-domains)). 한 번 붙은 뒤 도메인 설정이 바뀌지 않는 배포는 Worker 편집 권한만으로 됩니다.
- 같은 호스트 이름에 CNAME 레코드가 이미 있으면 연결이 실패합니다. 대시보드 DNS 에서 그 레코드를 먼저 지워야 합니다.

## 2. 대표 주소를 바꿀 때 저장소에서 고칠 것 (Claude 에게 맡기면 됨)

대표 주소는 `web/site.json` 의 `base_url` 한 곳이 원본입니다.

1. `cloudflare.config.ts` 의 `domains`
2. `web/site.json` → `"base_url": "https://<새 주소>"`
3. `node tools/build_share.mjs --pages` → 공유 페이지(`web/c/`, `web/s/`), `sitemap.xml`, `robots.txt` 다시 생성
4. `web/index.html` 의 canonical, `og:url`, `og:image`, `twitter:image` 주소
5. `README.md`, `README.en.md`, `AGENTS.md`, `CONTRIBUTING.md`, `human.md`, `.github/ISSUE_TEMPLATE/config.yml`, `tests/RELEASE.md`, `docs/STUDIO.md` 의 링크
6. `docs/launch/*.md` 의 링크
7. `.github/workflows/ci.yml` 의 머리말과 "대표 주소 확인" 단계의 `SITE_URL`

## 3. 연결 뒤 확인

- `https://kankan.seolcoding.com` 이 열리는지, 첫 `main` 배포의 CI "대표 주소 확인" 단계에 경고가 없는지
- Google Search Console, 네이버 서치어드바이저에 `https://kankan.seolcoding.com` 등록하고 sitemap 제출
- 카카오톡 공유 미리보기 캐시 초기화: [카카오 공유 디버거](https://developers.kakao.com/tool/debugger/sharing)
- 카카오 공유를 켰다면 Kakao Developers 의 플랫폼 > Web 에 새 주소 등록
- 자리가 잡히면 저장소 Variable `CF_SITE_URL` 에 대표 주소를 넣어 배포 후 스모크 테스트 전체를 그 주소로 돌릴 수 있습니다 (비워 두면 workers.dev)

## 4. (선택) 전용 도메인으로 옮길 때

`kankan.kr` 을 메인으로, `kankankorea.com` 을 글로벌용으로 사서 메인으로 301 넘기는 구성을 검토했습니다. 구매 전에 등록 가능한지 가비아·Cloudflare 에서 직접 검색하세요 (아래 가격은 2026-12 기준 참고값).

| 도메인 | 등록처 | 연 비용 |
| --- | --- | --- |
| kankan.kr | 가비아 등 국내 등록대행자 (.kr 은 Cloudflare 에서 팔지 않음) | 약 24,200원 (VAT 포함) |
| kankankorea.com | Cloudflare Registrar | 약 $11 |

사람이 할 일 (계정·결제):

1. 도메인 구매
2. `.kr`: 가비아 관리 화면에서 네임서버를 Cloudflare 가 알려 준 두 개로 바꿈 (Cloudflare 대시보드 → Add a domain → Free 플랜)
3. `kankankorea.com` → Rules → Redirect Rules 로 `https://kankan.kr${path}` 에 301 (쿼리 유지)
4. (선택) Email Routing 으로 `hello@kankan.kr` → 개인 메일 전달
5. Claude 에게 "도메인 연결됐어" 라고 하면 2절을 처리합니다. 옛 대표 주소(`kankan.seolcoding.com`)는 `domains` 에 함께 남겨 링크가 끊기지 않게 합니다
