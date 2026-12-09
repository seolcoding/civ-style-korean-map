import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: process.env.CF_WORKER_NAME || "kankan-korea",
    entrypoint: "./worker/index.js",
    compatibilityDate: "2026-11-26",
    workersDev: true,
    assets: {
      runWorkerFirst: ["/api/chat"],
    },
    env: {
      ASSETS: bindings.assets(),
    },
  },
});
