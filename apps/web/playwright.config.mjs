import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3105";

export default defineConfig({
  testDir: "./tests/browser",
  // 첫 화면의 3D 장면(WebGL)을 머리 없는 브라우저에서도 그리도록 소프트웨어 렌더링을 켠다
  use: { baseURL, browserName: "chromium", launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } },
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port 3105",
    url: baseURL + "/job-sites",
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
});
