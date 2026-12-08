#!/usr/bin/env node
// Scroll smoothness of the landing's motion: scrolls "/" top to bottom with the mouse wheel at 4x CPU slowdown (Chrome
// DevTools throttling), at 1440x900 and 390x844, and counts the frames the page draws while it scrolls. The target is
// at least 50 fps at both sizes. Not part of CI (timing depends on the machine); run `npm run build` first, then
// `npm run motion:fps`. Starts the production server on a port from the project range and stops it by PID. The
// landing's live example is served from the test fixture, as in the e2e tests. Writes ci-reports/motion-fps.json.
// MOTION_FPS_URL=http://127.0.0.1:<port> measures a server that is already running instead (to compare two builds).
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import { ciServerEnv } from "./ci/config.mjs";
import { freePort, root, startServer, waitForUrl } from "./ci/lib.mjs";

const FIXTURE = path.join(root, "fixtures/example-basket.json");
const SIZES = [
  ["desktop", { width: 1440, height: 900 }, 1],
  ["phone", { width: 390, height: 844 }, 2],
];
const CPU_SLOWDOWN = 4;
const TARGET_FPS = 50;
const STEP_PX = 100; // one wheel notch
const STEP_MS = 40; // 2,500 px a second: a brisk read-through

const given = process.env.MOTION_FPS_URL;
const port = given ? null : await freePort();
const base = given || `http://127.0.0.1:${port}`;
const server = given ? { stop: async () => {} } : startServer(port, ciServerEnv);
let browser;
let code = 1;
const results = [];
try {
  await waitForUrl(base + "/api/health");
  browser = await chromium.launch();
  for (const [name, viewport, scale] of SIZES) {
    const ctx = await browser.newContext({
      viewport,
      deviceScaleFactor: scale,
      colorScheme: "light",
      reducedMotion: "no-preference",
      serviceWorkers: "block",
    });
    // Light as an explicit pick: with no pick the landing is dark.
    await ctx.addInitScript(() => localStorage.setItem("lowtide-theme", "light"));
    const page = await ctx.newPage();
    await page.route(
      (u) => u.pathname === "/api/wallet/example-basket",
      (r) => r.fulfill({ status: 200, contentType: "application/json", path: FIXTURE }),
    );
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU_SLOWDOWN });
    await page.goto(base + "/", { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(3500); // the hero's load sequence has ended
    await page.mouse.move(viewport.width / 2, viewport.height / 2);
    await page.evaluate(() => {
      const w = /** @type {any} */ (window);
      w.__frames = [];
      w.__counting = true;
      const tick = (t) => {
        w.__frames.push(t);
        if (w.__counting) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const end = Date.now() + 30_000;
    while (Date.now() < end) {
      await page.mouse.wheel(0, STEP_PX);
      await page.waitForTimeout(STEP_MS);
      if (await page.evaluate(() => window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2))
        break;
    }
    await page.waitForTimeout(500); // the last reveals start
    const frames = await page.evaluate(() => {
      const w = /** @type {any} */ (window);
      w.__counting = false;
      return w.__frames;
    });
    const gaps = frames
      .slice(1)
      .map((t, i) => t - frames[i])
      .sort((a, b) => a - b);
    const seconds = (frames[frames.length - 1] - frames[0]) / 1000;
    const r = {
      size: `${viewport.width}x${viewport.height}`,
      name,
      fps: Math.round(((frames.length - 1) / seconds) * 10) / 10,
      frames: frames.length,
      seconds: Math.round(seconds * 10) / 10,
      p95FrameMs: Math.round(gaps[Math.floor(gaps.length * 0.95)] * 10) / 10,
      longFrames: gaps.filter((g) => g > 50).length,
      scrolledPx: await page.evaluate(() => window.scrollY),
    };
    r.ok = r.fps >= TARGET_FPS;
    results.push(r);
    console.log(
      `${r.ok ? "ok  " : "SLOW"} ${r.size} at ${CPU_SLOWDOWN}x CPU slowdown: ${r.fps} fps over ${r.seconds} s (p95 frame ${r.p95FrameMs} ms, ${r.longFrames} frames over 50 ms)`,
    );
    await ctx.close();
  }
  fs.mkdirSync(path.join(root, "ci-reports"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "ci-reports/motion-fps.json"),
    JSON.stringify({ cpuSlowdown: CPU_SLOWDOWN, targetFps: TARGET_FPS, results }, null, 2) + "\n",
  );
  code = results.every((r) => r.ok) ? 0 : 1;
} catch (e) {
  console.error(e?.stack || e);
} finally {
  await browser?.close();
  await server.stop();
}
process.exit(code);
