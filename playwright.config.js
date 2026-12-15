import { defineConfig } from "@playwright/test";

/**
 * 真浏览器冒烟（Chromium）：登录页渲染、无页面错误、SW 注册、断网重载。
 * 不连真实 Supabase（serve.mjs 注入假配置），不碰生产数据。
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: "http://localhost:4173",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node scripts/serve.mjs",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 15_000,
  },
});
