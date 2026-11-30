# 출시 기준 체크리스트

`cd tests && npx playwright test` 한 번으로 아래를 모두 본다. 매시간 점검이 같은 스위트를 돌린다.

| 영역 | 기준 | 테스트 |
|---|---|---|
| 성능 | 첫 로드 gzip 3MB 미만 | specs/release/perf.spec.js |
| 성능 | 느린 4G(1.6Mbps 상당, 150ms) + CPU 4배 느림에서 8초 안에 지도 | 같은 파일 |
| 성능 | 렌즈 전환 p90 250ms 미만, 힙 300MB 미만 | 같은 파일 |
| 모바일 | 375·360·390px, 시트, 핀치, 렌즈 레일, 터치 40px, 가로 스크롤 없음 | specs/e2e/mobile, specs/viral |
| 공유 | og 미리보기, 링크 복사·공유 시트, 링크 복원, PNG·순위 카드, 장면 링크 | specs/viral, specs/e2e/scenes |
| 데이터 정확성 | 합계·순위·범위·시계열·격자 정합 | specs/data.spec.js |
| 콘솔 에러 | 모든 테스트에서 콘솔 에러·페이지 예외·자체 요청 실패 0 | specs/fixtures.js |
| 깨진 값 | 패널·범례·툴팁·일람·조언자에 NaN·undefined·Infinity 없음 | 전 스위트 |

측정값은 실행마다 test-results/perf.json 에 남는다.

## 배포 주소가 정해진 뒤 한 번 더

`CIV_RELEASE=1 npx playwright test -g "출시 직전"` — 공유 페이지의 og:url·og:image 가 https 절대 주소인지, sitemap.xml 에 자리표시 주소가 남지 않았는지 본다. 카카오·페이스북·X는 상대 주소를 무시해서 미리보기 카드가 안 뜬다.

## 배포 사이트 점검

`CIV_URL=https://kankan-korea.pages.dev CIV_RELEASE=1 npx playwright test --workers=3` — 같은 스위트를 실제 배포 주소로 돌린다(로컬 서버를 띄우지 않음). perf.json 에 응답 압축 방식(encodings)도 남는다.
