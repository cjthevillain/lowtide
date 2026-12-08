/**
 * TEST DATA for the sell slider: DELIA with the 17 sale sizes Jupiter quoted in the engine recording
 * (fixtures/engine/<stamp>/expected.json: size, outcome and what came back, 3 Dec 2026), scaled to the test wallet's
 * DELIA price (each share that comes back is as recorded); the row's sale is that curve's whole-bag point (the
 * engine's row and curve share one quote). The minimum out is Jupiter's own rule at 0.5% (out × 9,950 / 10,000); the routes are those of the recorded
 * basket quotes at the nearest recorded size. Variants: a failed quote, no route, and fees known at every size.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  TokenDetail as TokenDetailContract,
  type CurvePoint,
  type TokenDetail,
  type WalletReport,
} from "../../src/contracts";
import { pctRealOf } from "../../src/contracts/invariants";
import { withLoss } from "../../src/engine/holding";
import { retotal, tokenDetail, walletReport } from "./app-data";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ENGINE = path.join(root, "fixtures/engine");

type Recorded = [pctOfBag: number, sizeUsd: number, outcome: CurvePoint["outcome"], receivedUsd: number | null];

function recordedDeliaCurve(): Recorded[] {
  const stamp = fs
    .readdirSync(ENGINE)
    .filter((d) => /^\d{4}-/.test(d))
    .sort()
    .at(-1)!;
  const expected = JSON.parse(fs.readFileSync(path.join(ENGINE, stamp, "expected.json"), "utf8")) as {
    tokens: { symbol: string; curve: Recorded[] }[];
  };
  return expected.tokens.find((t) => t.symbol === "DELIA")!.curve;
}

const pointsOf = (d: TokenDetail) => ("points" in d.curve ? d.curve.points : []) as CurvePoint[];

export type SliderData = { report: WalletReport; detail: TokenDetail };

/** The test wallet and DELIA with 17 quoted sizes (see the header). */
export function deliaSlider(): SliderData {
  const report = walletReport();
  const detail = tokenDetail(report, "DELIA");
  const five = pointsOf(detail);
  const h = detail.holding;
  const bag = BigInt(h.amount.raw);
  const rec = recordedDeliaCurve();
  const at = five.at(-1)!.at;
  // The recording's sizes at this wallet's DELIA price: every share that comes back stays as recorded.
  const scale = h.onScreenUsd.value! / rec.at(-1)![1];
  // The first size is the $1 test sale: it stays $1 (its amount at this price), with the share it got back.
  const price = h.priceUsd.value!;
  const points: CurvePoint[] = rec.map(([recPct, recSizeUsd, outcome, recReceived], i) => {
    const probe = i === 0;
    const sizeUsd = probe ? recSizeUsd : recSizeUsd * scale;
    const received = recReceived === null ? null : probe ? recReceived : recReceived * scale;
    const sizeRaw =
      i === rec.length - 1
        ? bag
        : probe
          ? BigInt(Math.round((sizeUsd / price) * 10 ** h.amount.decimals))
          : (bag * BigInt(Math.round(recPct * 1e6))) / 100_000_000n;
    const pct = probe ? (Number(sizeRaw) / Number(bag)) * 100 : recPct;
    const nearest = five.reduce((a, b) => (Math.abs(b.pctOfBag - pct) < Math.abs(a.pctOfBag - pct) ? b : a));
    const base = { sizeRaw: sizeRaw.toString(), sizeUsd, pctOfBag: pct, at };
    if (outcome !== "quoted" || received === null)
      return {
        ...base,
        outcome,
        receivedUsd: outcome === "no_route" ? 0 : null,
        pctReceived: outcome === "no_route" ? 0 : null,
      };
    const min = nearest.minReceived!;
    return {
      ...base,
      outcome,
      receivedUsd: received,
      pctReceived: (received / sizeUsd) * 100,
      minReceived: { ...min, usd: (received * 9_950) / 10_000, raw: String(Math.floor(received * 0.995 * 1e6)) },
      route: nearest.route ?? null,
      poolFeeUsd: null,
      poolFeeLegs: { withFee: 0, total: nearest.route?.length ?? 1 },
      transferFeeUsd: 0,
      transferFeeCapRaw: null,
    };
  });
  const all = points.at(-1)!;
  h.sellNowUsd = { ...h.sellNowUsd, value: all.receivedUsd } as typeof h.sellNowUsd;
  h.lostUsd = withLoss(h).lostUsd;
  h.pctReal = pctRealOf(all.receivedUsd!, all.sizeUsd, h.sellNowUsd.at ?? at);
  if (h.quote.kind === "quoted")
    h.quote = { ...h.quote, outUsd: all.receivedUsd!, outAmountRaw: String(Math.round(all.receivedUsd! * 1e6)) };
  // The door from the recording: up to 40% of the bag keeps 95%.
  const door = points.findLastIndex((p) => p.outcome === "quoted" && p.pctReceived! >= 95);
  h.exitDoor = {
    kind: "part_of_bag",
    source: "jupiter",
    at,
    measured: { amountRaw: points[door]!.sizeRaw, usd: points[door]!.sizeUsd, pctOfBag: points[door]!.pctOfBag },
  };
  detail.curve = { ...(detail.curve as Extract<TokenDetail["curve"], { points: unknown }>), points };
  return { report: syncRow(report, detail), detail };
}

/** The wallet row is the token page's row (same snapshot), and the wallet's totals count it. */
function syncRow(report: WalletReport, detail: TokenDetail): WalletReport {
  const i = report.holdings.findIndex((x) => x.token.mint === detail.token.mint);
  report.holdings[i] = structuredClone(detail.holding);
  return retotal(report);
}

/** A failed quote at 75% and no route at 90% (TEST DATA). */
export function deliaSliderGaps(): SliderData {
  const s = deliaSlider();
  const pts = pointsOf(s.detail);
  const blank = {
    minReceived: null,
    route: null,
    poolFeeUsd: null,
    poolFeeLegs: null,
    transferFeeUsd: null,
    transferFeeCapRaw: null,
  };
  const k75 = pts.findIndex((p) => p.pctOfBag === 75);
  const k90 = pts.findIndex((p) => p.pctOfBag === 90);
  pts[k75] = { ...pts[k75]!, ...blank, outcome: "error", receivedUsd: null, pctReceived: null };
  pts[k90] = { ...pts[k90]!, ...blank, outcome: "no_route", receivedUsd: 0, pctReceived: 0 };
  return s;
}

/**
 * Fees known at every size (TEST DATA): a 2.69% transfer fee capped at 150,000 DELIA, and pool fees of 0.25% on the
 * first leg only (the route's other pools list none).
 */
export function deliaSliderFees(): SliderData {
  const s = deliaSlider();
  const h = s.detail.holding;
  h.transferFeeBps = { ...h.transferFeeBps, value: 269 } as typeof h.transferFeeBps;
  const cap = 150_000_000_000n;
  const price = h.priceUsd.value!;
  for (const p of pointsOf(s.detail)) {
    if (p.outcome !== "quoted") continue;
    const share = (BigInt(p.sizeRaw) * 269n + 9_999n) / 10_000n;
    const fee = share > cap ? cap : share;
    p.transferFeeUsd = (Number(fee) / 1e6) * price;
    p.transferFeeCapRaw = share > cap ? cap.toString() : null;
    p.poolFeeUsd = p.sizeUsd * 0.0025;
    p.poolFeeLegs = { withFee: 1, total: p.route!.length };
  }
  const all = pointsOf(s.detail).at(-1)!;
  h.feesInQuote = {
    transferUsd: { value: all.transferFeeUsd!, source: "lowtide", from: ["solana_rpc", "coingecko"], at: all.at },
    poolUsd: { value: all.poolFeeUsd!, source: "lowtide", from: ["jupiter", "coingecko"], at: all.at },
    poolLegs: all.poolFeeLegs!,
  };
  return { report: syncRow(s.report, s.detail), detail: s.detail };
}

/** Every variant must pass the contract the API serves. */
export function checked(s: SliderData): SliderData {
  const r = TokenDetailContract.safeParse(s.detail);
  if (!r.success) throw new Error(`TEST DATA breaks the contract: ${r.error.issues.map((i) => i.message).join("; ")}`);
  return s;
}

export const slider = () => checked(deliaSlider());
export const sliderGaps = () => checked(deliaSliderGaps());
export const sliderFees = () => checked(deliaSliderFees());
export { pointsOf };
