#!/usr/bin/env node
// Screenshots of the shell for review: phone 390x844 and desktop 1440x900, into ci-reports/shots/ (gitignored).
// Starts the production server on a port from the project range and stops it by PID. Run `npm run build` first.
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import { ciServerEnv } from "./config.mjs";
import { freePort, root, startServer, waitForUrl } from "./lib.mjs";
import testWallet from "../../src/contracts/test-wallet.json" with { type: "json" };

const TEST_WALLET = testWallet.address; // generated test key, not a wallet
const PAGES = [
  ["landing", "/"],
  ["wallet", `/w/${TEST_WALLET}`],
  ["token", `/w/${TEST_WALLET}/t/JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN`],
  ["check", "/check"],
  ["watch", "/watch"],
  ["how", "/how"],
];
const VIEWPORTS = [
  ["mobile", { width: 390, height: 844 }, 2],
  ["desktop", { width: 1440, height: 900 }, 1],
];

const out = path.join(root, "ci-reports/shots");
fs.mkdirSync(out, { recursive: true });
const port = await freePort();
const base = `http://127.0.0.1:${port}`;
const server = startServer(port, ciServerEnv);
let browser;
let code = 1;
try {
  await waitForUrl(base + "/api/health");
  browser = await chromium.launch();
  for (const [vp, viewport, scale] of VIEWPORTS) {
    const ctx = await browser.newContext({
      viewport,
      deviceScaleFactor: scale,
      isMobile: vp === "mobile",
      hasTouch: vp === "mobile",
    });
    const page = await ctx.newPage();
    for (const [name, url] of PAGES) {
      await page.goto(base + url, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      const file = path.join(out, `${vp}-${name}.png`);
      await page.screenshot({ path: file });
      console.log("saved", path.relative(root, file));
    }
    await ctx.close();
  }
  code = 0;
} catch (e) {
  console.error(e?.stack || e);
} finally {
  await browser?.close();
  await server.stop();
}
process.exit(code);
