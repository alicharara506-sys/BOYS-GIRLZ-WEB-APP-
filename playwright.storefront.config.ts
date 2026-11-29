import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/browser",
  testMatch: "*.spec.ts",
  outputDir: "./test-results/storefront",
  workers: 1,
  retries: 0,
  timeout: 45000,
  expect: { timeout: 15000 },
  webServer: {
    command: "node scripts/preview-storefront.mjs",
    url: "http://127.0.0.1:5583/shop",
    timeout: 120000,
    reuseExistingServer: false,
  },
  use: {
    baseURL: "http://127.0.0.1:5583",
    channel: process.env.CI ? undefined : "msedge",
    headless: true,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    viewport: { width: 1280, height: 800 },
  },
});
