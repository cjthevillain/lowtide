/**
 * Short phrases that read as one part stay on one line on narrow phones: the line may wrap around them, never inside
 * them. At 390 and 320 px: Review sell's "Jupiter quote · <date, time> UTC", the clean-up "about $x back" on the card
 * and in the sheet, and "· Token-2022" on an empty account's row, each clear of what is beside it. Every /api answer is a route mock with TEST DATA
 * from app-data.ts (the recorded example basket; a made-up SOL price for the rent in dollars).
 */
import type { Locator, Page } from "@playwright/test";
import { TEST_WALLET, expect, test } from "./fixtures";
import { tokenDetail, walletReport } from "./app-data";
import { mockToken, mockWallet } from "./app-mock";

const WIDTHS = [390, 320] as const;

/**
 * How many lines `part` (a piece of the element's text) is drawn on, and the right edge of its last line. Reads the
 * drawn text itself, so it holds whether the part is kept whole by a span or by its characters.
 */
async function partBox(el: Locator, part: string): Promise<{ lines: number; right: number }> {
  return el.evaluate((root, part) => {
    const text = root.textContent ?? "";
    const at = text.indexOf(part);
    if (at < 0) throw new Error(`"${part}" not in "${text}"`);
    const range = document.createRange();
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let seen = 0;
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const len = node.textContent!.length;
      if (seen <= at && at < seen + len) range.setStart(node, at - seen);
      if (seen < at + part.length && at + part.length <= seen + len) range.setEnd(node, at + part.length - seen);
      seen += len;
    }
    const tops: number[] = [];
    let right = 0;
    for (const r of range.getClientRects()) {
      if (r.width > 0 && !tops.some((t) => Math.abs(t - r.top) < r.height / 2)) tops.push(r.top);
      right = Math.max(right, r.right);
    }
    return { lines: tops.length, right };
  }, part);
}

/** `part` sits on one line and ends before `edge` (the right of its own box, or the left of the column beside it). */
async function expectWhole(el: Locator, part: string, width: number, edge: Locator = el) {
  const { lines, right } = await partBox(el, part);
  expect(lines, `${width} px: "${part}" on one line`).toBe(1);
  const box = (await edge.boundingBox())!;
  const limit = edge === el ? box.x + box.width : box.x;
  expect(right, `${width} px: "${part}" stays clear of what is beside it`).toBeLessThanOrEqual(limit + 0.5);
}

const atWidth = (page: Page, width: number) => page.setViewportSize({ width, height: 900 });

test.describe("narrow phones: short parts are never split across lines", () => {
  test.skip(({ isMobile }) => !isMobile, "phone widths");

  test('Review sell: "Jupiter sell quote, <time> UTC" stays together', async ({ page, errors }) => {
    const r = walletReport();
    const mint = r.holdings.find((h) => h.token.symbol === "DELIA")!.token.mint;
    await mockWallet(page, TEST_WALLET, r);
    await mockToken(page, mint, tokenDetail(r, "DELIA"));
    for (const width of WIDTHS) {
      await atWidth(page, width);
      await page.goto(`/w/${TEST_WALLET}/t/${mint}`);
      await page.getByTestId("sell-action").click();
      const note = page
        .getByRole("dialog", { name: "Review sell" })
        .locator('[data-row="back"] dd')
        .filter({ hasText: "Jupiter sell quote" });
      const quote = (await note.textContent())!.match(/Jupiter sell quote, .+ UTC/)![0];
      await expectWhole(note, quote, width);
      await page.keyboard.press("Escape");
    }
    expect(errors).toEqual([]);
  });

  test('clean-up: "about $x back" on the card and in the sheet, and "· Token-2022" on its account', async ({
    page,
    errors,
  }) => {
    const r = walletReport();
    // TEST DATA: the fixture's rent at a made-up SOL price of $200.
    const c = r.cleanup as Extract<typeof r.cleanup, { emptyAccounts: number }>;
    c.reclaimableUsd = {
      value: (Number(c.reclaimableLamports) / 1e9) * 200,
      source: "lowtide",
      from: ["solana_rpc", "coingecko"],
      at: r.snapshotAt,
    };
    await mockWallet(page, TEST_WALLET, r);
    for (const width of WIDTHS) {
      await atWidth(page, width);
      await page.goto(`/w/${TEST_WALLET}`);
      const card = page.getByTestId("cleanup-card");
      await expectWhole(card, (await card.textContent())!.match(/About \S+ back/)![0], width);
      await card.click();
      const back = page.getByTestId("cleanup-back");
      await expectWhole(back, (await back.textContent())!.match(/about \S+ back/)![0], width);
      const list = page.getByTestId("cleanup-accounts");
      await list.locator("summary").click();
      const token2022 = list.getByTestId("cleanup-account").filter({ hasText: "Token-2022" });
      await expect(token2022).not.toHaveCount(0);
      for (const row of await token2022.all()) {
        // Clear of the rent and the "Holds fees" pill in the row's right column.
        await expectWhole(row.getByText(/^Account /), "· Token-2022", width, row.locator(":scope > span").last());
      }
      await page.keyboard.press("Escape");
    }
    expect(errors).toEqual([]);
  });
});
