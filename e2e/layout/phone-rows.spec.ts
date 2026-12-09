/**
 * Phone holdings rows at 390 and 360 px, on the wallet page and on Holdings, for both example baskets: every token's
 * name and amount is shown whole (a long name wraps; a token fee note goes under the amount), the pill carries the %
 * with no meter beside it, and under 375 px the pill drops its dot. TEST DATA (the recorded baskets, mocked).
 */
import { expect, test } from "../fixtures";
import { exampleReport } from "../support/app-data";
import { mockWallet } from "../support/app-mock";
import { messyReport } from "../support/messy-data";
import { formatTokenAmountShort } from "../../src/lib/format";
import type { WalletReport } from "../../src/contracts";

test.skip(({ isMobile }) => !isMobile, "the phone list shows below 1024 px");

const BASKETS: [string, () => WalletReport][] = [
  ["example-basket", exampleReport],
  ["example-messy", messyReport],
];

for (const width of [390, 360]) {
  for (const [address, report] of BASKETS) {
    test(`${address} at ${width} px: every name and amount whole, the % in the pill, ${width < 375 ? "no dot" : "its dot"}`, async ({
      page,
      errors,
    }) => {
      const r = report();
      await mockWallet(page, address, r);
      await page.setViewportSize({ width, height: 844 });
      for (const path of [`/w/${address}`, `/w/${address}/holdings`]) {
        await page.goto(path);
        const rows = page.getByTestId("holding-row").locator("visible=true");
        await expect(rows.first()).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        const seen = await rows.evaluateAll((els) =>
          els.map((row) => {
            const part = (id: string) => {
              const el = row.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
              const box = el.getBoundingClientRect();
              const kids = [...el.querySelectorAll("*"), el].map((e) => e.getBoundingClientRect().right);
              return {
                text: el.textContent!.replace(/\s+/g, " ").trim(),
                // Cut when the text runs past its box, or its box past the row's text column.
                cut: el.scrollWidth > el.clientWidth || Math.max(...kids) > box.right + 0.5,
                ellipsis: getComputedStyle(el).textOverflow === "ellipsis",
              };
            };
            const pill = row.querySelector<HTMLElement>('[data-testid="pct-pill"]')!;
            const dot = pill.querySelector<HTMLElement>("span[aria-hidden]")!;
            return {
              mint: row.getAttribute("data-mints")!,
              name: part("row-name"),
              amount: part("row-amount"),
              pill: pill.textContent!.trim(),
              dot: getComputedStyle(dot).display !== "none",
              meters: row.querySelectorAll(".h-1.w-8").length,
              // A token fee: what shows (no dot) and whether it sits on its own line under the amount.
              fee: (() => {
                const fee = row.querySelector<HTMLElement>('[data-testid="transfer-tax"]');
                if (!fee) return null;
                const amount = fee.previousElementSibling!.getBoundingClientRect();
                return { shown: fee.innerText.trim(), ownLine: fee.getBoundingClientRect().top >= amount.bottom - 1 };
              })(),
              height: Math.round(row.getBoundingClientRect().height),
            };
          }),
        );
        expect(seen.length, `${path}: rows`).toBeGreaterThan(0);
        for (const s of seen) {
          const h = r.holdings.find((x) => x.token.mint === s.mint)!;
          const where = `${path} at ${width}: ${h.token.name}`;
          expect(s.name.text, where).toBe(h.token.name);
          expect(s.name.cut || s.name.ellipsis, `${where}: the name is whole`).toBe(false);
          expect(
            s.amount.text.startsWith(`${formatTokenAmountShort(h.amount.raw, h.amount.decimals)} ${h.token.symbol}`),
            where,
          ).toBe(true);
          expect(s.amount.cut || s.amount.ellipsis, `${where}: the amount is whole`).toBe(false);
          if (h.pctReal.value !== null) expect(s.pill, `${where}: the pill has the %`).toMatch(/^≈?\d+% · /);
          expect(s.meters, `${where}: no meter beside the pill`).toBe(0);
          expect(s.dot, `${where}: the pill's dot`).toBe(width >= 375);
          const bps = h.transferFeeBps.value;
          if (bps) {
            expect(s.fee, `${where}: the token fee`).toEqual({ shown: `${bps / 100}% token fee`, ownLine: true });
            // Its own line, every time: 88 px with a one-line name, 112 with a name that wraps.
            expect([88, 112], `${where}: row height ${s.height}`).toContain(s.height);
          } else expect(s.fee, where).toBeNull();
        }
      }
      expect(errors).toEqual([]);
    });
  }
}
