import "dotenv/config";
import { defineConfig } from "@playwright/test";
import { enforceLocalTestEnvironment } from "./scripts/test-environment.mjs";
const ready = enforceLocalTestEnvironment();
export default defineConfig({
  testDir: "./tests/owner-browser",
  outputDir: "./test-results/owner",
  workers: 1,
  retries: 0,
  timeout: 180000,
  expect: { timeout: 25000 },
  webServer:
    ready
      ? {
          command: "node scripts/server.mjs",
          env: {
            HOST: "127.0.0.1", PORT: "5482", APP_ORIGIN: "http://127.0.0.1:5482",
            CLOUDINARY_CLOUD_NAME: "", CLOUDINARY_API_KEY: "", CLOUDINARY_API_SECRET: "",
            VITE_GA_MEASUREMENT_ID: "", LEGACY_IMAGE_ORIGINS: "",
          },
          url: "http://127.0.0.1:5482/admin/login",
          timeout: 120000,
        }
      : undefined,
  use: {
    baseURL: "http://127.0.0.1:5482",
    channel: process.env.CI ? undefined : "chrome",
    headless: true,
    trace: "off",
    screenshot: "off",
    viewport: { width: 1440, height: 1000 },
  },
});
