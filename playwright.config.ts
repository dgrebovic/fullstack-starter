import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3000);

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  timeout: 45_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "sr-Latn-RS",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // Za okruženja bez Playwright CDN-a: putanja do sopstvenog Chromium-a.
        launchOptions: process.env.CHROMIUM_PATH
          ? {
              executablePath: process.env.CHROMIUM_PATH,
              args: [
                "--no-sandbox",
                "--disable-dev-shm-usage",
                "--disable-gpu",
              ],
            }
          : undefined,
      },
    },
  ],
  // Testira se PRODUKCIJSKI build (npm run build pre toga), sa CSP-om i svim zaglavljima.
  webServer: {
    command: "npm run start",
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      PORT: String(PORT),
      EMAIL_PROVIDER: "console",
      JOBS_DRIVER: "inline",
      STORAGE_DRIVER: "local", // [module:storage]
      REALTIME_ENABLED: "true", // [module:realtime]
      AUTH_EMAIL_VERIFICATION: "required",
    },
  },
});
