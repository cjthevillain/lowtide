/**
 * Money adds up to the cent as shown. Every screen that shows a gap and its parts takes its figures from moneyShown
 * (the wallet summary and its gap rows, the landing's hero peek, app window and receipt) or shownGap (the token page),
 * and prints them with formatUsd and formatLoss. Here the printed text is read back as cents and checked:
 *  - On screen − If sold now = the gap; Price slips + No buyers = the gap; On screen − both parts = If sold now;
 *  - the gap-by-token rows add up to the gap; the token page's On screen − its hero = its gap;
 *  - each token is rounded first, then added up: the totals are the sums of the Holdings rows as they print, and each
 *    token's gap row is its Holdings row's On screen − If sold now, to the cent, so one token reads the same everywhere.
 * Over the recorded fixtures (the example basket, the engine's golden run on recorded answers) and 400 generated
 * reports. The generated ones are TEST DATA: random raw amounts (BigInt, as the engine reads them), prices and sell
 * quotes, valued and summed the way the engine does (usdOf, then the same sums as report.ts).
 */
import fs from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { WalletReport, type Holding, type TokenDetail } from "@/contracts";
import { pctRealOf } from "@/contracts/invariants";
import { T1, testHolding, testReport } from "@/contracts/test-factory";
import { gapRows } from "@/components/app/data/insights";
import { usdOf } from "@/engine/amounts";
import { FIXTURE_PATH } from "../../scripts/fixtures/build-example-basket";
import { MESSY_FIXTURE_PATH } from "../../scripts/fixtures/example-messy";
import {
  loadEngineRecording,
  newestEngineRecording,
  replayEngine,
  runGolden,
} from "../../scripts/fixtures/engine-golden";
import { formatLoss, formatUsd, moneyShown, shownGap, splitUsd, toCents } from "./format";

/** Printed money back to whole cents: "$3,700.77" 370077, "−$509.30" −50930, "+$4.04" 404; "<$0.01" counts as 0. */
function printedCents(text: string): number {
  if (text.includes("<$0.01")) return 0;
  const n = Number(text.replace(/[$,+]/g, "").replace("−", "-"));
  if (!Number.isFinite(n)) throw new Error(`not money: ${text}`);
  return Math.round(n * 100) || 0;
}
/** A loss as printed ("−$x" is a loss of x, "+$x" a gain) back to cents lost. */
const lossCents = (text: string) => -printedCents(text) || 0;
/** How the summary rows print a part: "$0.00" for none, else as a loss. */
const partText = (v: number) => (v === 0 ? formatUsd(0) : formatLoss(v));

type Case = { name: string; report: WalletReport };

function checkWallet({ name, report }: Case): void {
  const t = report.totals;
  const s = moneyShown(t, report.holdings);
  if (t.onScreenUsd.value === null || t.ifSoldNowUsd.value === null || t.gap.totalUsd.value === null) return;
  const on = printedCents(formatUsd(s.onScreen!));
  const sold = printedCents(formatUsd(s.ifSoldNow!));
  const gap = lossCents(formatLoss(s.gap!));
  const slips = lossCents(partText(s.priceSlips!));
  const none = lossCents(partText(s.noBuyers!));
  const at = `${name}: on ${t.onScreenUsd.value}, sold ${t.ifSoldNowUsd.value}, slips ${t.gap.priceSlipsUsd.value}, no buyers ${t.gap.noBuyersUsd.value}`;

  // Each token first, then added up: the totals are the Holdings rows as they print, summed (the hero at rest too).
  const counted = report.holdings.filter((h) => h.inTotals);
  const printedRow = (v: number | null) => printedCents(formatUsd(v!));
  expect(on, at).toBe(counted.reduce((a, h) => a + printedRow(h.onScreenUsd.value), 0));
  expect(sold, at).toBe(counted.reduce((a, h) => a + printedRow(h.sellNowUsd.value), 0));
  const hero = splitUsd(s.ifSoldNow!);
  expect(hero.whole + hero.decimals, at).toBe(formatUsd(s.ifSoldNow!));

  // The summary, the landing's hero peek and app window: On screen − If sold now = the gap; the parts add up to it.
  expect(on - sold, at).toBe(gap);
  expect(slips + none, at).toBe(gap);
  // The receipt: On screen − Price slips − No buyers = If sold now.
  expect(on - slips - none, at).toBe(sold);
  // Each figure stays within half a cent per token of its exact value.
  for (const [cents, exact] of [
    [on, t.onScreenUsd.value],
    [sold, t.ifSoldNowUsd.value],
    [gap, t.gap.totalUsd.value],
    [slips, t.gap.priceSlipsUsd.value!],
    [none, t.gap.noBuyersUsd.value!],
  ] as const) {
    expect(Math.abs(cents - exact * 100), at).toBeLessThanOrEqual(counted.length + 0.01);
  }

  // The gap-by-token rows add up to the gap shown above them, and each is its tokens' Holdings rows as they print.
  const rows = gapRows(report).rows;
  expect(
    rows.reduce((a, r) => a + lossCents(formatLoss(r.lossUsd)), 0),
    at,
  ).toBe(gap);
  for (const r of rows)
    expect(lossCents(formatLoss(r.lossUsd)), `${at} / ${r.name}`).toBe(
      r.tokens.reduce((a, h) => a + printedRow(h.onScreenUsd.value) - printedRow(h.sellNowUsd.value), 0),
    );

  // The share payload carries no money at all (a percentage, a count, logos and a time).
  if (report.share) expect(JSON.stringify(report.share)).not.toMatch(/usd|\$/i);

  // The token page of every row: On screen − its hero (if sold now) = its gap.
  for (const h of report.holdings)
    checkTokenPage(`${name} / ${h.token.symbol}`, h.onScreenUsd.value, h.sellNowUsd.value);
}

function checkTokenPage(at: string, onScreen: number | null, received: number | null): void {
  const gap = shownGap(onScreen, received);
  if (gap === null) return;
  expect(printedCents(formatUsd(onScreen!)) - printedCents(formatUsd(received!)), at).toBe(lossCents(formatLoss(gap)));
  expect(Math.abs(lossCents(formatLoss(gap)) - (onScreen! - received!) * 100), at).toBeLessThan(1);
}

// ---------------------------------------------------------------- generated reports (TEST DATA)

/** A small seeded generator (mulberry32), so every run checks the same 400 reports. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const USDC_DECIMALS = 6;

/** One holding the way the engine values it: a raw balance (BigInt) x the price; a sale's raw USDC x the USDC price. */
function generatedHolding(n: number, rand: () => number, usdcPrice: number): Holding | null {
  const decimals = [0, 5, 6, 8, 9][Math.floor(rand() * 5)]!;
  const raw =
    BigInt(1 + Math.floor(rand() * 999_999)) * 10n ** BigInt(Math.floor(rand() * (decimals + 5))) +
    BigInt(Math.floor(rand() * 1000));
  const price = 10 ** (rand() * 10 - 8);
  const onScreen = usdOf(raw, decimals, price);
  if (!(onScreen >= 0.01 && onScreen < 5e7)) return null;
  const noRoute = rand() < 0.15;
  const ratio = rand() < 0.1 ? 1 : 0.3 + rand() * 0.75; // some sell in full to the cent, some slip, a few beat the screen
  const outRaw = noRoute ? 0n : BigInt(Math.floor(((onScreen * ratio) / usdcPrice) * 10 ** USDC_DECIMALS));
  const sell = noRoute ? 0 : usdOf(outRaw, USDC_DECIMALS, usdcPrice);
  const base = testHolding(n, 1, noRoute ? null : 1);
  const pct = pctRealOf(sell, onScreen, T1);
  return {
    ...base,
    amount: { ...base.amount, raw: raw.toString(), decimals },
    priceUsd: { ...base.priceUsd, value: price },
    onScreenUsd: { ...base.onScreenUsd, value: onScreen },
    sellNowUsd: { ...base.sellNowUsd, value: sell },
    lostUsd: { ...base.lostUsd, value: onScreen - sell },
    pctReal: pct,
    quote:
      base.quote.kind === "quoted"
        ? { ...base.quote, inAmountRaw: raw.toString(), outAmountRaw: outRaw.toString(), outUsd: sell }
        : { ...base.quote, inAmountRaw: raw.toString() },
    status: noRoute ? "no_buyers" : pct.value !== null && pct.raw >= 95 ? "sells_in_full" : "price_slips",
  } as Holding;
}

function generatedReport(seed: number): WalletReport {
  const rand = seeded(seed);
  const usdcPrice = 0.9997 + rand() * 0.0005;
  const holdings: Holding[] = [];
  const count = 1 + Math.floor(rand() * 14);
  for (let i = 0; holdings.length < count && i < count * 4; i++) {
    const h = generatedHolding(holdings.length + 1, rand, usdcPrice);
    if (h) holdings.push(h);
  }
  return testReport(holdings);
}

// ---------------------------------------------------------------- the checks

describe("money adds up to the cent as shown", () => {
  let golden: { wallet: WalletReport; tokens: TokenDetail[] };
  beforeAll(async () => {
    const { manifest, exchanges } = loadEngineRecording(newestEngineRecording());
    golden = await runGolden(replayEngine(manifest.clockMs, exchanges, () => undefined));
  }, 30_000);

  it("the recorded example basket", () => {
    checkWallet({
      name: "example basket",
      report: WalletReport.parse(JSON.parse(fs.readFileSync(FIXTURE_PATH, "utf8"))),
    });
  });

  it("the recorded messy example", () => {
    checkWallet({
      name: "messy example",
      report: WalletReport.parse(JSON.parse(fs.readFileSync(MESSY_FIXTURE_PATH, "utf8"))),
    });
  });

  it("the engine’s golden run on recorded answers: the wallet and each token page", () => {
    checkWallet({ name: "golden wallet", report: golden.wallet });
    for (const t of golden.tokens)
      checkTokenPage(`golden token ${t.token.symbol}`, t.holding.onScreenUsd.value, t.holding.sellNowUsd.value);
  });

  it("400 generated reports (BigInt raw amounts valued like the engine): contract-valid, and every screen adds up", () => {
    let partsDiffered = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const report = generatedReport(seed);
      const parsed = WalletReport.safeParse(report);
      expect(parsed.success, `seed ${seed}: ${parsed.success ? "" : parsed.error.issues[0]?.message}`).toBe(true);
      checkWallet({ name: `seed ${seed}`, report });
      // How often the parts, each rounded on its own, would not have added up (what the one rule above fixes).
      const t = report.totals;
      const alone = (v: number | null) => toCents(v ?? 0);
      if (
        alone(t.onScreenUsd.value) - alone(t.ifSoldNowUsd.value) !== alone(t.gap.totalUsd.value) ||
        alone(t.gap.priceSlipsUsd.value) + alone(t.gap.noBuyersUsd.value) !== alone(t.gap.totalUsd.value)
      )
        partsDiffered++;
    }
    // Rounding each figure on its own would have been a cent out in a good share of them.
    expect(partsDiffered).toBeGreaterThan(40);
  });
});
