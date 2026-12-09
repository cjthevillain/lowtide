/**
 * The money on screen adds up to the cent: On screen − If sold now = the gap, Price slips + No buyers = the gap, and the
 * gap rows add up to it, on the wallet page; the same on the landing's hero peek, app window (S4) and receipt (S8).
 * TEST DATA: the recorded example basket with made-up sell ratios (FORTNITE INFINITE at 100%, Wrapped SOL at 102%,
 * Jupiter and Bonk left out), picked because the totals rounded on their own would be a cent out there: $3,123.68 on
 * screen and $2,634.27 if sold now. Each token rounded first and then added up gives $2,634.28 and a gap of $489.40.
 */
import type { Locator } from "@playwright/test";
import { GAP_LABEL, type Holding, type WalletReport } from "../../src/contracts/client";
import { pctRealOf } from "../../src/contracts/invariants";
import { toCents } from "../../src/lib/format";
import { exampleReport, retotal, walletReport } from "../support/app-data";
import { mockWallet } from "../support/app-mock";
import { TEST_WALLET, expect, firstVisible, test } from "../fixtures";

/** "$3,123.68" 312368, "−$489.41" −48941, "+$4.04" 404, "$0.00" 0. */
const cents = (text: string) => Math.round(Number(text.replace(/[$,+\s]/g, "").replace("−", "-")) * 100) || 0;
/** A loss as printed ("−$489.41") in cents lost (48941). */
const lost = (text: string) => -cents(text) || 0;

/** The example basket's rows with the made-up ratios above, totals summed as the engine sums them. */
function offByACent(r: WalletReport): WalletReport {
  const ratio: Record<string, number> = { INFINITE: 100, SOL: 102 };
  r.holdings = r.holdings.filter((h) => h.token.symbol !== "JUP" && h.token.symbol !== "Bonk");
  for (const h of r.holdings) {
    const pct = ratio[h.token.symbol];
    if (pct === undefined) continue;
    const sell = (h.onScreenUsd.value! * pct) / 100;
    h.sellNowUsd = { ...h.sellNowUsd, value: sell } as Holding["sellNowUsd"];
    if (h.quote.kind === "quoted") h.quote = { ...h.quote, outUsd: sell };
    h.pctReal = pctRealOf(sell, h.onScreenUsd.value!, r.snapshotAt);
    h.status = "sells_in_full";
  }
  const t = retotal(r).totals;
  // The test data is a real case: rounded on its own, the gap would not be On screen − If sold now as printed.
  expect(toCents(t.onScreenUsd.value!) - toCents(t.ifSoldNowUsd.value!)).not.toBe(toCents(t.gap.totalUsd.value!));
  return r;
}

/** Checks the printed figures: On screen − If sold now = gap, and the two parts add up to the gap. */
function addsUp(at: string, f: { onScreen: string; ifSoldNow: string; gap: string; slips: string; noBuyers: string }) {
  expect(cents(f.onScreen) - cents(f.ifSoldNow), `${at}: ${JSON.stringify(f)}`).toBe(lost(f.gap));
  expect(lost(f.slips) + lost(f.noBuyers), `${at}: ${JSON.stringify(f)}`).toBe(lost(f.gap));
  return lost(f.gap);
}

test.describe("money adds up to the cent as shown", () => {
  test("wallet page: the summary, its two parts and the gap rows", async ({ page, errors }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const r = offByACent(walletReport());
    await mockWallet(page, TEST_WALLET, r);
    await page.goto(`/w/${TEST_WALLET}`);
    const line = firstVisible(page.getByTestId("on-screen-line"));
    await expect(line).toHaveText("On screen $3,123.68 · −$489.40");
    const [onScreen, gap] = (await line.innerText()).replace("On screen ", "").split(" · ") as [string, string];
    const part = (label: string) =>
      firstVisible(
        page
          .locator("dl > div")
          .filter({ has: page.locator("dt", { hasText: label }) })
          .locator("dd"),
      ).innerText();
    const shown = addsUp("wallet summary", {
      onScreen,
      ifSoldNow: (await firstVisible(page.getByTestId("hero-value")).locator("[aria-hidden]").textContent())!,
      gap,
      slips: await part(GAP_LABEL.priceSlips),
      noBuyers: await part(GAP_LABEL.noBuyers),
    });
    const rows = (await page.getByTestId("gap-card").getByTestId("gap-amount").allInnerTexts()).map(lost);
    expect(rows.reduce((a, b) => a + b, 0)).toBe(shown);
    expect(errors).toEqual([]);
  });

  test("landing: the hero peek, the app window and the receipt", async ({ page, errors }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const r = offByACent(exampleReport());
    await page.route(
      (u) => u.pathname === "/api/wallet/example-basket",
      (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(r) }),
    );
    await page.goto("/");
    await expect(page.getByTestId("peek-value")).toHaveText("$2,634.28");
    const text = async (l: Locator) => ((await l.textContent()) ?? "").trim();
    const summaryLine = async (scope: Locator) => {
      const [onScreen, gap] = (await text(scope.locator(".sg-sum-line").first()))
        .replace("On screen ", "")
        .split(" · ") as [string, string];
      return { onScreen, gap };
    };

    const peek = page.getByTestId("peek");
    const s4 = page.getByTestId("s4");
    const brk = s4.locator(".sg-brk dd");
    const peekLine = await summaryLine(peek);
    const s4Line = await summaryLine(s4);
    expect(peekLine).toEqual({ onScreen: "$3,123.68", gap: "−$489.40" });
    addsUp("S4 app window", {
      ...s4Line,
      ifSoldNow: await text(page.getByTestId("app-value")),
      slips: await text(brk.nth(0)),
      noBuyers: await text(brk.nth(1)),
    });

    // The receipt: On screen − Price slips − No buyers = If sold now.
    const rc = page.getByTestId("receipt").locator(".sg-rc dd");
    const [onScreen, slips, noBuyers, ifSoldNow] = [
      await text(rc.nth(0)),
      await text(rc.nth(1)),
      await text(rc.nth(2)),
      await text(rc.nth(3)),
    ];
    expect(
      cents(onScreen) - lost(slips) - lost(noBuyers),
      JSON.stringify({ onScreen, slips, noBuyers, ifSoldNow }),
    ).toBe(cents(ifSoldNow));
    expect(ifSoldNow).toBe("$2,634.28");
    expect(errors).toEqual([]);
  });
});
