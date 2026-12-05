# 실사 3D (해운대)

해운대구 패널의 **실사 3D** 단추(또는 `#real3d=haeundae`)가 여는 전체 화면. 건물은 브이월드의 진짜 3D 모형, 바닥은 우리가 만든 지도.

## 건물: 브이월드 3D Tiles
- `https://cdn.vworld.kr/TDServer/services/map4/LoDALL.json` — OGC 3D Tiles(b3dm, glTF 안은 Draco 메쉬 + KTX2(Basis) 사진 텍스처, unlit). 키가 필요 없고 `Access-Control-Allow-Origin: *`. 한국 밖(클라우드 컨테이너, GitHub Actions)에서는 연결이 끊긴다.
- 그 안에 `TG9ENA`(= "LoD4", 부산은 `TG9ENA/Busan/Busan`) 실사 모형과 `TG9EMURJRkY`(= "LoD1DIFF", 모형이 없는 건물의 흰 덩어리, 엘시티 등)가 섞여 있다. LoD1 은 빛을 받는 옅은 돌색 재질로 바꿔 그린다(real3d.js).
- 높이는 해수면 기준으로 읽혀서(해변 건물 밑면 2–4 m, DEM 과 같음) 따로 내리지 않는다(`BASE_HEIGHT`).
- 렌더러: `3d-tiles-renderer` 0.5.4 + three r170 의 MapControls·DRACOLoader·KTX2Loader 를 `web/vendor/tiles-0.5.4.module.min.js` 로 묶어 둔다(three 본체는 `web/vendor/three-0.170.0.module.min.js` 공유). 디코더는 `web/vendor/draco/`, `web/vendor/basis/`. 다시 만들기: `bash tools/vendor_tiles.sh`.
- 건물은 바닥판 가장자리에서 잘라(clipping plane) 하나의 모형처럼 보이게 한다.
- 출처 표기: 화면 아래 띠에 "3D 건물: 브이월드 (국토교통부 공간정보 오픈플랫폼)". 타일은 저장하지 않고 그때그때 받는다.

## 바닥: `web/data/real3d/<spot>.json`
`uv run python scripts/real3d.py` (받아 둔 원본만: `--cached`). Overpass 는 공개 서버가 큰 질의에 시간 초과를 내서 다섯 묶음으로 나눠 묻는다.
- 해안선으로 경계 상자를 잘라 육지(OSM 관례: 해안선 왼쪽이 육지), 모래사장·녹지·운동장·물·길(등급별 폭)·방파제.
- 땅 높이: Terrarium 고도 타일(z15) → 20 m 격자, 바다 점은 -6 m. 화면에서는 이 격자에 지도를 그린 캔버스를 입히고, 가장자리에 벽을 세운다.
- 이름표와 시점 버튼: `SPOTS[spot].labels` (view 가 있는 이름표가 버튼이 된다).

## 다른 곳 더하기
1. `scripts/real3d.py` 의 `SPOTS` 에 경계 상자·원점·육지/바다 표본점·이름표·처음 시점을 넣고 돌린다.
2. `web/js/app.js` 의 `REAL3D` 에 시군구 id → spot 을 더한다.
3. 브이월드에 그 지역 LoD4 가 있는지 먼저 본다(없으면 흰 덩어리만 나온다).

## 시험
`tests/specs/real3d.spec.js` 는 cdn.vworld.kr 를 빈 타일셋으로 바꿔 놓고 바닥·대화상자·연결만 본다. 실제 건물은 한국 안의 브라우저에서 눈으로 확인한다.
