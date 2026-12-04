import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3105";

export default defineConfig({
  testDir: "./tests/browser",
  use: { baseURL, browserName: "chromium" },
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port 3105",
    url: baseURL + "/job-sites",
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
});
