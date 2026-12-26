import { resolve } from "node:path"
import { cloudflare } from "@cloudflare/vite-plugin"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig(({ mode }) => {
  // "--mode sample" runs with made-up people and no sign-in. See worker/local.ts.
  const local = mode === "sample"

  return {
    plugins: [
      react(),
      tailwindcss(),
      cloudflare(
        local
          ? {
              configPath: "wrangler.local.jsonc",
              // Every run starts without an attendance device.
              persistState: false,
              config: {
                vars: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? "" },
              },
            }
          : {}
      ),
    ],
    build: { outDir: local ? "dist-local" : "dist" },
    resolve: {
      alias: {
        "@": resolve(import.meta.dirname, "./src"),
      },
    },
  }
})
