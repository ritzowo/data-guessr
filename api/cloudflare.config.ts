import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig(({ mode }) => ({
  worker: {
    name: "data-guessr",
    compatibilityDate: "2026-11-04",
    entrypoint,
    exports: {
      Room: exports.durableObject({ storage: "sqlite" }),
    },
    env: {
      DB: bindings.d1({
        name: "data_guessr",
        id: "032753c4-60c5-4d49-928c-aea650f0c25b",
      }),
      ACCESS_TOKEN_SECRET: bindings.secret(),
      GOOGLE_ID: bindings.secret(),
      GOOGLE_SECRET: bindings.secret(),
      WEB_ORIGIN: bindings.text(mode === "development" ? "http://localhost:5173" : ""),
    },
  },
}));
