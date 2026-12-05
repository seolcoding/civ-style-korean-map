# 세계유산 3D 모형

지도에서 세계유산(17곳)을 누르거나 도시 패널의 세계유산 이름을 누르면, 그 유산의 3D 모형이 금빛 무대 위에서 천천히 도는 공개 화면이 열린다.

## 어떻게 그리나

| 단계 | 어디서 | 무엇을 |
|---|---|---|
| 모형 | `web/js/wondermodels.js` | three.js 기본 도형으로 만든 저다각형 디오라마. 지도와 같은 육각 받침 위에 지형·건물·나무를 놓는다. |
| 미리 렌더링 | `tools/bake_wonders.mjs` | headless Chromium(WebGL, GPU 없이 SwiftShader)에서 모형을 36방향으로 찍어 투명 WebP 스프라이트 시트로 저장한다 → `web/assets/wonders/<slug>.webp`, `web/data/wonders3d.json` |
| 보여주기 | `web/js/wonder3d.js` | 시트 한 장만 내려받아 프레임을 넘기며 돌린다. 끌면 직접 돌릴 수 있다. |
| 실시간 3D | 같은 파일의 "직접 돌려보기" | 원하는 사람만 three.js(`web/vendor/`, 약 690KB)와 모형 코드를 불러와 브라우저에서 직접 그린다. 시트가 없는 유산도 이쪽으로 간다. |

렌더링을 서버(빌드 단계) 쪽으로 옮긴 이유: 휴대폰이 3D 엔진과 그림자를 매번 계산하지 않아도 되고, 처음 열 때 받는 것은 그림 한 장(유산당 약 400–700KB)뿐이다. Cloudflare Pages가 정적 파일로 캐시해서 내려준다.

Cloudflare Workers 안에서 요청마다 렌더링하는 방식은 쓰지 않았다. Workers에는 WebGL이 없고, Browser Rendering(유료 헤드리스 브라우저)을 쓰면 요청마다 비용과 지연이 생기는데, 모형은 17개로 고정되어 있어 미리 구워 두는 편이 빠르고 싸다.

## 모형을 고친 뒤

```sh
cd tests && npm ci && cd ..            # Playwright (한 번만)
node tools/bake_wonders.mjs            # 전부, 약 1분
node tools/bake_wonders.mjs --only jongmyo,hwaseong --still /tmp/contact.png   # 일부만 + 첫 프레임 모아보기
```

`wondermodels.js`의 `MODEL_VERSION`을 올리고, 바뀐 `.webp`와 `wonders3d.json`을 함께 커밋한다. `wonders3d.json`의 `?v=` 해시가 바뀌므로 일주일짜리 `/assets/*` 캐시도 새 그림을 받는다.

새 세계유산이 `layers.json`에 들어오면 `SLUG`와 `SITES`에 모형을 추가하고 다시 굽는다. `tests/specs/wonder3d.spec.js`가 빠진 모형이나 시트를 잡는다.

모형은 실제 배치와 비례를 단순하게 줄인 것이며, 화면에도 그렇게 적혀 있다.

## 쌓아 올리기 연출

`web/js/wonderbuild.js`의 `BUILD`에 든 모형은 공개 화면이 열릴 때 먼저 짧은 연출(약 3.4초)을 보여 준다. 모형 표면을 한 변 0.34의 블록으로 바꿔(복셀화), 블록들이 돌면서 떨어져 아래층부터 쌓이고, 다 쌓이면 진짜 모형이 아래에서부터 블록을 밀어내며 올라온다. 카메라는 뒤쪽 위에서 돌아 내려와 회전판의 첫 장면(각도 0)에 멈추므로, 연출이 끝나면 회전판이 끊김 없이 이어진다. 누르거나 키를 치면 건너뛰고, 움직임 줄이기 설정이면 연출 없이 바로 회전판이 나온다.

이것도 미리 구워 둔다: `bake_wonders.mjs`가 `BUILD`에 든 유산마다 36장짜리 시트 `assets/wonders/<slug>-build.webp`(약 0.9MB)를 함께 만들고, `wonders3d.json`의 `build` 항목에 적는다. 대상은 하나씩 눈으로 확인하며 `BUILD`에 추가한다.

```sh
node tools/bake_wonders.mjs --only bulguksa   # 회전판 + 쌓아 올리기 시트
```

## 랜드마크·문화재 모형

세계유산이 아닌 명소도 같은 키트로 모형을 만들어 같은 화면(쌓아 올리기 → 회전판)으로 연다. 하나씩 늘린다.

1. `wondermodels.js`의 `SITES`에 모형을, `LANDMARK_SLUG`에 `landmarks.json` 이름 → slug를 넣는다.
2. `landmarks.js`의 `MODELED`에 같은 이름을, `wonderbuild.js`의 `BUILD`에 slug를 넣는다.
3. `node tools/bake_wonders.mjs --only <slug>`로 굽는다.

지도에서 그 명소를 누르거나, 도시 패널 명소 카드의 「3D 모형 보기」를 누르면 열린다. 첫 대상은 숭례문.
