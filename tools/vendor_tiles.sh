#!/usr/bin/env bash
# 실사 3D (web/js/real3d.js) 의 묶음을 다시 만든다: 3d-tiles-renderer + three 의 MapControls·DRACOLoader·KTX2Loader
# → web/vendor/tiles-<ver>.module.min.js ("three" 는 web/vendor/three-0.170.0.module.min.js 를 같이 쓴다),
# 그리고 Draco·Basis 디코더 → web/vendor/draco/, web/vendor/basis/.
#   bash tools/vendor_tiles.sh
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd); VER=0.5.4
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
cd "$W" && npm init -y >/dev/null && npm i --silent "3d-tiles-renderer@$VER" three@0.170.0 esbuild@0.25
cat > entry.js <<'J'
export { TilesRenderer } from "3d-tiles-renderer/three";
export { GLTFExtensionsPlugin, ReorientationPlugin, TilesFadePlugin, UnloadTilesPlugin } from "3d-tiles-renderer/plugins";
export { MapControls } from "three/examples/jsm/controls/MapControls.js";
export { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
export { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
J
cat > build.mjs <<J
import * as esbuild from "esbuild";
await esbuild.build({ entryPoints: ["entry.js"], bundle: true, format: "esm", minify: true, legalComments: "eof",
  outfile: "$ROOT/web/vendor/tiles-$VER.module.min.js",
  plugins: [{ name: "three", setup(b) { b.onResolve({ filter: /^three\$/ }, () => ({ path: "./three-0.170.0.module.min.js", external: true })); } }] });
J
node build.mjs
L=node_modules/three/examples/jsm/libs
mkdir -p "$ROOT/web/vendor/draco" "$ROOT/web/vendor/basis"
cp $L/draco/draco_wasm_wrapper.js $L/draco/draco_decoder.wasm "$ROOT/web/vendor/draco/"
cp $L/basis/basis_transcoder.js $L/basis/basis_transcoder.wasm "$ROOT/web/vendor/basis/"
cp node_modules/3d-tiles-renderer/LICENSE "$ROOT/web/vendor/tiles.LICENSE.txt"
ls -la "$ROOT/web/vendor/tiles-$VER.module.min.js"
