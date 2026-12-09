/**
 * The wallet summary on narrow phones: under 390 px wide Share takes its own full row, so the words beside the gauge
 * keep one line each; at 390 and 430 Share stays beside the gauge. TEST DATA from app-data.ts; every /api answer
 * mocked.
 */
import { TEST_WALLET, expect, lines, sideways, startWithPick, test } from "../fixtures";
import { walletReport } from "../support/app-data";
import { mockWallet } from "../support/app-mock";

test.describe("the wallet summary on narrow phones", () => {
  test.skip(({ isMobile }) => !isMobile, "phone sizes, touch");

  test("Share takes its own 44 px row 16 under the gauge; the words beside the gauge keep one line each; 390 and 430 unchanged", async ({
    page,
  }) => {
    await mockWallet(page, TEST_WALLET, walletReport());
    await startWithPick(page, "auto");
    for (const width of [320, 360, 375, 390, 430]) {
      for (const colorScheme of ["light", "dark"] as const) {
        const at = `${width} ${colorScheme}`;
        await page.setViewportSize({ width, height: 844 });
        await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await page.goto(`/w/${TEST_WALLET}`);
        const row = page.getByTestId("score-row");
        const share = row.getByRole("button", { name: /^Share \d+%$/ });
        await expect(share, at).toBeVisible();
        // The pill says "Share" (the % is by the Vessel); its name keeps the %.
        await expect(share, at).toHaveText("Share");
        // One Share on the first screen: the score card's (the header has none below 1024 px).
        await expect(page.getByRole("button", { name: /^Share/ }).locator("visible=true"), at).toHaveCount(1);
        const [r, b] = [(await row.boundingBox())!, (await share.boundingBox())!];
        const words = row.locator("p").first();
        expect(await sideways(page), at).toBe(0);
        if (width < 390) {
          expect(Math.round(b.width), `${at}: Share takes the row`).toBe(Math.round(r.width));
          expect(Math.round(b.height), `${at}: 44 tall`).toBe(44);
          expect(Math.round(b.y - (r.y + 64)), `${at}: 16 under the gauge row`).toBe(16);
          expect((await words.boundingBox())!.y, at).toBeLessThan(b.y);
          expect(await lines(words), `${at}: "{word} real" on one line`).toBe(1);
          expect(await lines(row.locator("p").nth(1)), `${at}: "of the screen price" on one line`).toBe(1);
          expect(await share.evaluate((e) => getComputedStyle(e).justifyContent), at).toBe("center");
        } else {
          // As before: Share beside the gauge, on the same row, and the words beside it on two lines.
          expect(b.width, at).toBeLessThan(r.width / 2);
          expect(Math.abs(b.y + b.height / 2 - (r.y + r.height / 2)), at).toBeLessThanOrEqual(1);
          expect(await lines(words), `${at}: "{n}% real" on one line`).toBe(1);
          expect(await lines(row.locator("p").nth(1)), `${at}: "of the screen price" on one line`).toBe(1);
        }
        // The label never wraps.
        expect(await lines(page.locator("#sold-now")), at).toBe(1);
      }
    }
  });
});
