import { defineConfig } from "@playwright/test"

const baseURL = "http://localhost:4173"

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/prepare.ts",
  forbidOnly: !!process.env.CI,
  use: { baseURL },
  projects: [
    { name: "phone", use: { viewport: { width: 360, height: 740 } } },
    { name: "computer", use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: "npx vite preview --mode sample --port 4173 --strictPort",
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
  },
})
