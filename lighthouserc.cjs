// Lighthouse budgets. Mobile emulation (Lighthouse default), three runs per URL, median-run assertions.
// Run through `npm run lighthouse` (scripts/ci/run-lighthouse.mjs): it starts the production server and Chromium on
// ports from the project range and stops both by PID. Budgets are strict on purpose: never loosen them to pass.
const base = process.env.LHCI_BASE_URL || "http://127.0.0.1:4311";
const { address: TEST_WALLET } = require("./src/contracts/test-wallet.json");
module.exports = {
  ci: {
    collect: {
      // The wallet route uses a generated test key (32 bytes of 7), not anybody's wallet.
      url: ["/", `/w/${TEST_WALLET}`, "/check", "/how"].map((p) => base + p),
      numberOfRuns: Number(process.env.LHCI_RUNS || 3),
      settings: {
        chromeFlags: "--no-sandbox --headless=new --disable-dev-shm-usage",
        onlyCategories: ["performance", "accessibility", "best-practices"],
      },
    },
    assert: {
      assertions: {
        "categories:performance": ["error", { minScore: 0.9, aggregationMethod: "median-run" }],
        "categories:accessibility": ["error", { minScore: 0.95, aggregationMethod: "median-run" }],
        "categories:best-practices": ["error", { minScore: 0.95, aggregationMethod: "median-run" }],
        "largest-contentful-paint": ["error", { maxNumericValue: 2500, aggregationMethod: "median-run" }],
        "cumulative-layout-shift": ["error", { maxNumericValue: 0.05, aggregationMethod: "median-run" }],
        "total-blocking-time": ["error", { maxNumericValue: 200, aggregationMethod: "median-run" }],
      },
    },
    upload: { target: "filesystem", outputDir: ".lighthouseci" },
  },
};
