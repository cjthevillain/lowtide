import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL || "http://127.0.0.1:4311";

/**
 * Every browser starts as a visitor who has already seen the wallet page's first-visit guide
 * (localStorage["lowtide:guide"] = "done"), so it never covers a page another test is checking. This holds for the
 * fixtures' pages and for contexts a test opens itself. e2e/guide.spec.ts starts without it.
 */
const guideSeen = {
  cookies: [],
  origins: [baseURL, process.env.E2E_WATCH_BASE_URL]
    .filter((u): u is string => !!u)
    .map((u) => ({ origin: new URL(u).origin, localStorage: [{ name: "lowtide:guide", value: "done" }] })),
};

/**
 * E2E runs against ONE production build (`npm run ci:build`, then the Nitro server), offline and without keys.
 * `scripts/ci/run-e2e.mjs` (npm run e2e) starts the server on a port from the project range (4310-4314), passes
 * E2E_BASE_URL and stops the server by PID. Two projects: phone (390x844) and desktop (1440x900).
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 3,
  outputDir: "test-results",
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    storageState: guideSeen,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // The app registers a service worker in production builds; block it so page.route mocks see every request.
    serviceWorkers: "block",
    launchOptions: process.env.PW_CHROME_PATH ? { executablePath: process.env.PW_CHROME_PATH } : {},
  },
  projects: [
    {
      name: "mobile",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 3,
        userAgent: devices["iPhone 14"].userAgent,
      },
    },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
});
