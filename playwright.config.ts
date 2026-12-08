import { defineConfig, devices } from "@playwright/test";

/**
 * `npm run e2e` (scripts/ci/run-e2e.mjs) starts the servers and passes E2E_BASE_URL. A plain `npx playwright test`
 * starts one itself (webServer below): the production build, offline, on the second port of the project range
 * (LOWTIDE_PORTS, default 4310-4314, as in scripts/ci/config.mjs; the dev server takes the first). The Watch test
 * that needs the second server and the mock push service is skipped then.
 */
const [firstPort] = (process.env.LOWTIDE_PORTS || "4310-4314").split("-").map(Number);
const ownPort = firstPort! + 1;
const baseURL = process.env.E2E_BASE_URL || `http://127.0.0.1:${ownPort}`;

/**
 * Every browser starts as a visitor who has already seen the wallet page's first-visit guide
 * (localStorage["lowtide:guide"] = "done"), so it never covers a page another test is checking. This holds for the
 * fixtures' pages and for contexts a test opens itself. e2e/wallet/guide.spec.ts starts without it.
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
  // The specs live in one folder per part of the product (e2e/wallet, e2e/token, ...).
  testDir: "./e2e",
  // Only the browser specs: e2e/support/*.test.ts check the test data and run in Vitest.
  testMatch: "**/*.spec.ts",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // No retries anywhere: a test that passes only on a second try is a flaky test, and a retry would hide it.
  retries: 0,
  workers: process.env.CI ? 2 : 3,
  outputDir: "test-results",
  reporter: [["list"], ["html", { open: "never" }]],
  // Builds when there is no build yet, else reuses it (scripts/ci/e2e-server.mjs). Locally a server already answering
  // on that port is reused; in CI the port must be free.
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "node scripts/ci/e2e-server.mjs",
        url: `${baseURL}/api/health`,
        env: { PORT: String(ownPort) },
        reuseExistingServer: !process.env.CI,
        timeout: 600_000,
        stdout: "pipe",
      },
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
    // Safari's engine (WebKit) on the same phone screen, opt-in: `npm run e2e:webkit`. Off by default because WebKit
    // needs its own browser and, on Linux, system libraries (npx playwright install --with-deps webkit).
    ...(process.env.E2E_WEBKIT
      ? [
          {
            name: "mobile-webkit",
            use: { ...devices["iPhone 14"], viewport: { width: 390, height: 844 } },
          },
        ]
      : []),
  ],
});
