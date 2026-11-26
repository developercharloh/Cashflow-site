import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "../task-earn-pro/src"),
    },
  },
  test: {
    css: true,
    environment: "jsdom",
    environmentOptions: {
      jsdom: {
        url: "https://taskearn-admin.vercel.app/",
      },
    },
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    restoreMocks: true,
  },
});
