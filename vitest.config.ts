import { resolve } from "node:path"
import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "code",
          include: ["{src,shared,worker}/**/*.test.{ts,tsx}"],
        },
      },
      {
        extends: true,
        test: { name: "database", include: ["db/**/*.db.test.ts"] },
      },
    ],
  },
})
