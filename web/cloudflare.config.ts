import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "data-guessr-web",
    compatibilityDate: "2026-11-04",
    assets: {
      notFoundHandling: "single-page-application",
    },
  },
});
