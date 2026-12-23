import { defineConfig } from "vite";

export default defineConfig({
  build: {
    outDir: "build/main",
    emptyOutDir: false,
    lib: { entry: "src/main/preload.ts", formats: ["cjs"], fileName: () => "preload.cjs" },
    rollupOptions: { external: ["electron"] },
  },
});
