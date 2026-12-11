import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: process.env.CF_WORKER_NAME || "kankan-korea",
    entrypoint: "./worker/index.js",
    compatibilityDate: "2026-11-26",
    // 대표 주소. 배포할 때 Cloudflare 가 DNS 레코드와 인증서를 만든다 (존 seolcoding.com 은 같은 계정).
    // 프리뷰 배포(cf previews deploy)는 도메인 설정을 적용하지 않는다.
    domains: ["kankan.seolcoding.com"],
    // workers.dev 주소도 계속 연다: 배포 후 스모크 테스트와 프리뷰가 이 주소를 쓴다.
    workersDev: true,
    assets: {
      runWorkerFirst: ["/api/chat"],
    },
    env: {
      ASSETS: bindings.assets(),
    },
  },
});
