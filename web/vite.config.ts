/// <reference types="vitest/config" />
import { cloudflare } from "@cloudflare/vite-plugin";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [svelte(), tailwindcss(), cloudflare()],
  server: {
    proxy: {
      "/api": "http://localhost:8787",
    },
  },
  // e2e/はPlaywrightで走らせるので、vitestには含めない
  test: { include: ["src/**/*.test.ts"] },
});
