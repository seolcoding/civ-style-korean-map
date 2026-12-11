# 기여 안내

이슈와 PR 모두 환영합니다. 데이터 오류 제보, 새 렌즈 아이디어, 버그 수정, 문서 개선 무엇이든 좋습니다.

## 브랜치

- `main`: 배포되는 브랜치입니다(Cloudflare Workers 프로덕션, https://kankan.seolcoding.com). 직접 push 할 수 없고 PR 로만 바뀝니다.
- `dev`: 작업 브랜치입니다(Cloudflare Workers 프리뷰). **PR 은 `dev` 로 보내 주세요.** 모아서 `dev` → `main` 으로 올립니다.

## 개발 환경

```bash
# 지도 보기 (빌드 없음, 정적 파일)
cd web && python3 -m http.server 8765    # http://localhost:8765

# 테스트 (Playwright, web/ 를 자체 포트 8799 로 띄웁니다)
cd tests && npm ci && npx playwright install chromium && npx playwright test
```

데이터를 다시 만들려면 [README](README.md#데이터-다시-만들기)를 보세요. API 키는 `.env.example` 에 발급 방법이 있습니다.

만든 데이터는 DuckDB 로 점검하고, 분석용으로 내보낼 수 있습니다. 사이트는 이 결과를 쓰지 않습니다 (빌드 단계 전용).

```bash
uv run --group check python scripts/datacheck.py            # SQL 정합성 점검 (CI 에서도 돌아갑니다)
uv run --group check python scripts/datacheck.py --export   # build/kankan.duckdb, build/parquet/*.parquet
uv run --group check python scripts/datacheck.py --sql "select name, population from cities order by 2 desc limit 5"
```

## PR 전에

1. `cd tests && npx playwright test` 가 통과하는지 확인합니다. CI 도 같은 스위트를 돌립니다.
2. 키·토큰·`.env` 를 커밋하지 않았는지 확인합니다. CI 의 gitleaks 가 막습니다.
3. 데이터(`web/data/`)를 바꿨다면 어떤 원자료·스크립트로 만들었는지 PR 에 적어 주세요.
4. 커밋 메시지는 바뀐 곳을 앞에 둡니다. 예) `web: 범례 구간 설명 추가`, `scripts: 2025 GRDP 반영`

## 데이터 오류 제보

"데이터 오류" 이슈 양식에 지역(시군구), 렌즈, 지도에 보이는 값, 공식 출처의 값과 링크를 적어 주세요.

## 로고

로고는 각 권리자의 상표입니다. 새 로고를 넣을 때는 출처와 라이선스를 `web/data/logos.json` 에 함께 적어 주세요. 권리자의 삭제 요청은 "로고 삭제 요청" 양식으로 받습니다.
