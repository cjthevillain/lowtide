/**
 * The wallet's "Where the gap comes from" rows, "What we see" sentences and the holdings count pills, on the recorded
 * example basket (fixtures/example-basket.json) and on variants of it. The variants change the recorded rows to reach
 * each case (every token sells in full, a dead biggest gap, a flat day...): they are test inputs, not market data.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { STATUS_LABEL, WalletReport, type Holding } from "@/contracts";
import { withLoss } from "@/engine/holding";
import { insightsOf } from "@/engine/insights";
import { centsAddingUpTo, formatLoss, moneyShown } from "@/lib/format";
import {
  change24h,
  countPills,
  OTHER_TOKENS,
  gapRowName,
  gapRowSpoken,
  gapRows,
  gapTone,
  groupWords,
  lossOf,
  noRouteWords,
  pctRealText,
  wholeShares,
  whatWeSee,
} from "./insights";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../fixtures/example-basket.json");
const MESSY = path.resolve(import.meta.dirname, "../../../../fixtures/example-messy.json");
const example = (): WalletReport => WalletReport.parse(JSON.parse(fs.readFileSync(FIXTURE, "utf8")));
const messy = (): WalletReport => WalletReport.parse(JSON.parse(fs.readFileSync(MESSY, "utf8")));
const row = (r: WalletReport, name: string): Holding => r.holdings.find((h) => h.token.name === name)!;
const at = "2026-12-02T18:13:04.673Z";

/** A row that sells for `pct` of its on-screen value. */
function sellsAt(h: Holding, pct: number, status: Holding["status"]) {
  const on = h.onScreenUsd.value!;
  h.status = status;
  h.sellNowUsd = {
    value: (on * pct) / 100,
    source: "lowtide",
    from: ["coingecko", "jupiter"],
    at,
  } as Holding["sellNowUsd"];
  h.pctReal = { ...h.pctReal, value: pct, raw: pct, priceLag: false } as Holding["pctReal"];
  h.lostUsd = withLoss(h).lostUsd;
}

/** The engine's "What we see" facts again, after a test changed the rows' 24h moves. */
function reinsight(r: WalletReport) {
  r.insights = insightsOf(r.holdings, at, "example");
}

describe("whole-number shares", () => {
  it("add up to exactly 100 by largest remainder, the largest value keeping its true rounding", () => {
    expect(wholeShares([401.74, 91.7, 53.23, 3.05])).toEqual([73, 16, 10, 1]);
    expect(wholeShares([1, 1, 1])).toEqual([34, 33, 33]);
    expect(wholeShares([0.004, 0.003]).reduce((a, b) => a + b, 0)).toBe(100);
    expect(wholeShares([0, 0])).toEqual([0, 0]);
    // A row that loses something never reads 0%.
    expect(wholeShares([500, 1.47])).toEqual([99, 1]);
    expect(wholeShares([401.74, 66.93, 41.06, 1.47])).toEqual([79, 13, 7, 1]);
    // $401.74 of the $432.80 the losing rows lose is 92.8%: the 1% floor on the smallest row takes its point from the
    // next row, not the largest.
    expect(wholeShares([401.74, 30.43, 0.63])).toEqual([93, 6, 1]);
    expect(wholeShares([2, 1, 1, 1, 0.01]).reduce((a, b) => a + b, 0)).toBe(100);
    expect(wholeShares([])).toEqual([]);
  });
});

describe("% real as shown: rounded down, ≈100 kept", () => {
  it("floors 92.9 to 92 and 99.92 to 99, and keeps ≈100 for a quote that beat the screen", () => {
    const r = example();
    const delia = row(r, "Delia");
    delia.pctReal = { ...delia.pctReal, value: 92.9 } as Holding["pctReal"];
    expect(pctRealText(delia)).toBe("92%");
    expect(pctRealText(row(r, "Wrapped SOL"))).toBe("99%");
    const lag = row(r, "Bonk");
    lag.pctReal = { ...lag.pctReal, value: 100, priceLag: true } as Holding["pctReal"];
    expect(pctRealText(lag)).toBe("≈100%");
  });
});

/** The totals as the engine sums them, after a test changed some rows (the gap is on screen minus if sold now). */
function retotal(r: WalletReport) {
  for (const h of r.holdings) h.lostUsd = withLoss(h).lostUsd;
  reinsight(r);
  const inT = r.holdings.filter((h) => h.inTotals);
  const on = inT.reduce((a, h) => a + h.onScreenUsd.value!, 0);
  const sell = inT.reduce((a, h) => a + h.sellNowUsd.value!, 0);
  r.totals.onScreenUsd = { ...r.totals.onScreenUsd, value: on } as typeof r.totals.onScreenUsd;
  r.totals.ifSoldNowUsd = { ...r.totals.ifSoldNowUsd, value: sell } as typeof r.totals.ifSoldNowUsd;
  r.totals.gap.totalUsd = { ...r.totals.gap.totalUsd, value: on - sell } as typeof r.totals.gap.totalUsd;
  const slips = inT
    .filter((h) => h.quote.kind === "quoted")
    .reduce((a, h) => a + (h.onScreenUsd.value! - h.sellNowUsd.value!), 0);
  const noBuyers = inT.filter((h) => h.quote.kind === "no_route").reduce((a, h) => a + h.onScreenUsd.value!, 0);
  r.totals.gap.priceSlipsUsd = { ...r.totals.gap.priceSlipsUsd, value: slips } as typeof r.totals.gap.priceSlipsUsd;
  r.totals.gap.noBuyersUsd = { ...r.totals.gap.noBuyersUsd, value: noBuyers } as typeof r.totals.gap.noBuyersUsd;
}
/** The summary card's gap figure and the rows' amounts, both in whole cents as printed. */
const summaryCents = (r: WalletReport) =>
  Number(formatLoss(moneyShown(r.totals, r.holdings).gap!).replace(/[$,+]/g, "").replace("−", "-")) * -100;
const rowCents = (r: WalletReport) =>
  gapRows(r).rows.map((x) => Number(formatLoss(x.lossUsd).replace(/[$,+]/g, "").replace("−", "-")) * -100);
const sum = (xs: number[]) => Math.round(xs.reduce((a, x) => a + x, 0));
/**
 * The example basket's shape at 22:01 UTC on 3 Dec: one dead token, two that slip, and three that sell at or above
 * the screen price (here Bonk at 100%, Jupiter at 101%, Wrapped SOL at 102%, made-up ratios).
 */
function basketWithGains(): WalletReport {
  const r = example();
  sellsAt(row(r, "Bonk"), 100, "sells_in_full");
  sellsAt(row(r, "Jupiter"), 101, "sells_in_full");
  sellsAt(row(r, "Wrapped SOL"), 102, "sells_in_full");
  retotal(r);
  return r;
}

describe("where the gap comes from", () => {
  it("a token Holdings calls Dead reads Dead here too, not No buyers (test data)", () => {
    const r = example();
    row(r, "Ted Crypto").status = "dead";
    const { rows } = gapRows(r);
    expect(rows[0]).toMatchObject({ name: "Ted Crypto", reason: STATUS_LABEL.dead, tone: "down" });
  });

  it("a bar takes the kind of loss, not the pill's colour: red where nothing sells, amber for slips", () => {
    expect(
      (["no_buyers", "dead", "price_slips", "sells_in_full", "lookalike"] as Holding["status"][]).map(gapTone),
    ).toEqual(["down", "down", "warn", "warn", "warn"]);
  });

  it("the example basket: the top three on their own rows, the rest on one, shares adding up to 100", () => {
    const r = example();
    const { rows, gapUsd, anyLoss } = gapRows(r);
    expect(rows.map((x) => x.name)).toEqual(["Ted Crypto", "Delia", "FORTNITE INFINITE", "JUP, Bonk, SOL"]);
    expect(rows.map((x) => x.reason)).toEqual([
      "No buyers right now",
      "Price slips as you sell",
      "Price slips as you sell",
      "Sell in full, small slips",
    ]);
    // Bars by the kind of loss, as the hero splits it: red where nothing sells, amber for slips; the merged row neutral.
    expect(rows.map((x) => x.tone)).toEqual(["down", "warn", "warn", "neutral"]);
    expect(rows.map((x) => x.merged)).toEqual([false, false, false, true]);
    expect(rows.map((x) => x.kind)).toEqual(["loss", "loss", "loss", "loss"]);
    expect(rows.reduce((a, x) => a + x.sharePct!, 0)).toBe(100);
    expect(rows.map((x) => x.sharePct)).toEqual([73, 16, 10, 1]);
    expect(anyLoss).toBe(true);
    expect(gapUsd).toBe(549.72);
    expect(rows.map((x) => formatLoss(x.lossUsd))).toEqual(["−$401.74", "−$91.70", "−$53.23", "−$3.05"]);
    expect(sum(rowCents(r))).toBe(summaryCents(r));
    // The top row fills the bar; every other row is a share of it, and a tiny loss still gets a bar (6 px minimum on screen).
    expect(rows[0]!.fillPct).toBe(100);
    expect(rows[3]!.fillPct).toBeGreaterThan(0);
    expect(rows[3]!.fillPct).toBeLessThan(1);
    expect(rows[1]!.fillPct).toBeCloseTo((rows[1]!.lossUsd / rows[0]!.lossUsd) * 100, 6);
  });

  it('a merged row of 4 or more tokens reads "Other tokens"; 2 or 3 show their symbols (test data)', () => {
    const r = example();
    expect(gapRows(r).rows[3]!.name).toBe("JUP, Bonk, SOL");
    // TEST DATA: a copy of Bonk under another name and a made-up mint, so the merged row holds four tokens.
    const bonk = row(r, "Bonk");
    r.holdings.push({
      ...structuredClone(bonk),
      token: { ...bonk.token, mint: "test-copy-of-bonk", name: "Bonk Two" },
    });
    retotal(r);
    const { rows } = gapRows(r);
    expect(rows).toHaveLength(4);
    expect(rows[3]!.merged).toBe(true);
    expect(rows[3]!.tokens).toHaveLength(4);
    expect(rows[3]!.name).toBe(OTHER_TOKENS);
    expect(rows.slice(0, 3).map((x) => x.name)).toEqual(["Ted Crypto", "Delia", "FORTNITE INFINITE"]);
    expect(sum(rowCents(r))).toBe(summaryCents(r));
  });

  it("the row's title by how many tokens it holds", () => {
    const tokens = example().holdings.slice(0, 5);
    const names = tokens.map((h) => h.token.name);
    expect(gapRowName(tokens.slice(0, 1))).toBe(names[0]);
    // 2 or 3: their symbols in row order, as the data gives them (no case change); screen readers hear the names.
    expect(gapRowName(tokens.slice(0, 2))).toBe("TED, DELIA");
    expect(gapRowName(tokens.slice(0, 3))).toBe("TED, DELIA, INFINITE");
    expect(gapRowName([tokens[4]!, tokens[3]!])).toBe("Bonk, JUP");
    expect(gapRowSpoken(tokens.slice(0, 2))).toBe("Ted Crypto, Delia");
    expect(gapRowSpoken(tokens.slice(0, 3))).toBe(names.slice(0, 3).join(", "));
    expect(gapRowSpoken(tokens.slice(0, 1))).toBeNull();
    expect(gapRowSpoken(tokens.slice(0, 4))).toBeNull();
    expect(gapRowName(tokens.slice(0, 4))).toBe("Other tokens");
    expect(gapRowName(tokens)).toBe("Other tokens");
  });

  it('a single row drops a trailing "(X)" only when X is its own symbol, ignoring case (test data)', () => {
    const [h] = example().holdings;
    const named = (name: string, symbol: string): Holding => ({ ...h!, token: { ...h!.token, name, symbol } });
    expect(gapRowName([named("Marinade staked SOL (mSOL)", "mSOL")])).toBe("Marinade staked SOL");
    expect(gapRowName([named("Marinade staked SOL (MSOL)", "mSOL")])).toBe("Marinade staked SOL");
    // Any other parenthesis stays: another symbol, a word, or one that is not at the end.
    expect(gapRowName([named("Wrapped Ether (Wormhole)", "WETH")])).toBe("Wrapped Ether (Wormhole)");
    expect(gapRowName([named("Coin (ABC)", "XYZ")])).toBe("Coin (ABC)");
    expect(gapRowName([named("Coin (ABC) v2", "ABC")])).toBe("Coin (ABC) v2");
    expect(gapRowName([named("(ABC)", "ABC")])).toBe("(ABC)");
    // A merged row is by symbol anyway: the rule only shortens single rows.
    expect(gapRowName([named("Marinade staked SOL (mSOL)", "mSOL"), named("USD Coin", "USDC")])).toBe("mSOL, USDC");
  });

  it('a merged row that nets a gain: "+$x" with no share and no fill; the rows add up to the summary gap to the cent', () => {
    const r = basketWithGains();
    const { rows } = gapRows(r);
    const merged = rows[3]!;
    expect(merged.merged).toBe(true);
    expect(merged.name).toBe("Bonk, JUP, SOL");
    expect(merged.kind).toBe("gain");
    // Net: Bonk 0, Jupiter +1% of $310.08, Wrapped SOL +2% of $201.98 (gains and losses of its tokens together).
    expect(formatLoss(merged.lossUsd)).toBe("+$7.14");
    expect(merged.sharePct).toBeNull();
    expect(merged.fillPct).toBe(0);
    expect(rows.slice(0, 3).map((x) => x.kind)).toEqual(["loss", "loss", "loss"]);
    expect(rows.slice(0, 3).reduce((a, x) => a + x.sharePct!, 0)).toBe(100);
    expect(formatLoss(r.totals.gap.totalUsd.value!)).toBe("−$539.53");
    expect(sum(rowCents(r))).toBe(summaryCents(r));
    expect(sum(rowCents(r))).toBe(53953);
  });

  it("a single row that gains, and a row at $0.00: amount as printed, no share, no fill", () => {
    const r = basketWithGains();
    r.holdings = r.holdings.filter((h) => h.token.name !== "Jupiter" && h.token.name !== "Bonk");
    sellsAt(row(r, "FORTNITE INFINITE"), 100, "sells_in_full");
    retotal(r);
    const { rows } = gapRows(r);
    expect(rows.map((x) => x.name)).toEqual(["Ted Crypto", "Delia", "FORTNITE INFINITE", "Wrapped SOL"]);
    expect(rows.map((x) => x.kind)).toEqual(["loss", "loss", "zero", "gain"]);
    // Each token is rounded first, as its Holdings row prints it, then added up: Ted Crypto is −$401.74 here as in
    // Holdings ($401.74 on screen, $0.00 if sold now), and the summary's gap is the rows' sum.
    expect(formatLoss(moneyShown(r.totals, r.holdings).gap!)).toBe("−$489.40");
    expect(rows.map((x) => formatLoss(x.lossUsd))).toEqual(["−$401.74", "−$91.70", "$0.00", "+$4.04"]);
    expect(rows.map((x) => x.sharePct)).toEqual([81, 19, null, null]);
    expect(rows.map((x) => x.fillPct > 0)).toEqual([true, true, false, false]);
    expect(sum(rowCents(r))).toBe(summaryCents(r));
    // Under half a cent either way is $0.00 too.
    sellsAt(row(r, "Wrapped SOL"), 100, "sells_in_full");
    row(r, "Wrapped SOL").sellNowUsd = {
      ...row(r, "Wrapped SOL").sellNowUsd,
      value: row(r, "Wrapped SOL").onScreenUsd.value! + 0.004,
    } as Holding["sellNowUsd"];
    retotal(r);
    expect(gapRows(r).rows[3]).toMatchObject({ kind: "zero", sharePct: null, fillPct: 0 });
    expect(formatLoss(gapRows(r).rows[3]!.lossUsd)).toBe("$0.00");
  });

  it("losing rows: shares over the losing rows only, at least 1% each, adding up to 100 (the largest keeps its rounding)", () => {
    const r = basketWithGains();
    sellsAt(row(r, "FORTNITE INFINITE"), 99.998, "sells_in_full"); // loses about 2 cents
    retotal(r);
    const { rows } = gapRows(r);
    const losing = rows.filter((x) => x.kind === "loss");
    expect(losing.map((x) => x.name)).toEqual(["Ted Crypto", "Delia", "FORTNITE INFINITE"]);
    // 81.4 + 18.6 + 0.004: rounded 81 + 19 + 1 (the minimum) is 101, so the next row, not the largest, gives one back.
    expect(losing.map((x) => x.sharePct)).toEqual([81, 18, 1]);
    expect(losing.reduce((a, x) => a + x.sharePct!, 0)).toBe(100);
    expect(rows.filter((x) => x.kind !== "loss").every((x) => x.sharePct === null)).toBe(true);
    expect(sum(rowCents(r))).toBe(summaryCents(r));
  });

  it("rows that come to the same amount (two $0.00 rows) keep the bigger one on screen first, whatever the float noise", () => {
    const r = basketWithGains();
    sellsAt(row(r, "FORTNITE INFINITE"), 100, "sells_in_full");
    retotal(r);
    const { rows } = gapRows(r);
    expect(rows.map((x) => x.name)).toEqual(["Ted Crypto", "Delia", "FORTNITE INFINITE", "Bonk, JUP, SOL"]);
    expect(rows.map((x) => x.kind)).toEqual(["loss", "loss", "zero", "gain"]);
    expect(sum(rowCents(r))).toBe(summaryCents(r));
  });

  it("cents: each amount within a cent of its exact value, adding up to the target exactly", () => {
    expect(centsAddingUpTo([0.335, 0.335, 0.335], 101)).toEqual([34, 34, 33]);
    expect(centsAddingUpTo([401.7428, -6.8149, 89.734], 48466)).toEqual([40174, -681, 8973]);
    expect(centsAddingUpTo([1.004, 1.004], 200)).toEqual([100, 100]);
    expect(centsAddingUpTo([], 0)).toEqual([]);
    // Many rows of made-up values: always the target, never more than a cent off.
    for (let seed = 1; seed < 200; seed++) {
      const vals = Array.from({ length: 4 }, (_, i) => Math.sin(seed * (i + 3)) * 500);
      const target = Math.round(vals.reduce((a, v) => a + v, 0) * 100);
      const cents = centsAddingUpTo(vals, target);
      expect(cents.reduce((a, c) => a + c, 0)).toBe(target);
      cents.forEach((c, i) => expect(Math.abs(c - vals[i]! * 100)).toBeLessThan(1));
    }
  });

  it("a single token left after the top three keeps its own row; the merged row is worded by its mix, not its worst token", () => {
    const r = example();
    r.holdings = r.holdings.filter((h) => h.token.name !== "Bonk" && h.token.name !== "Wrapped SOL");
    expect(gapRows(r).rows.map((x) => x.merged)).toEqual([false, false, false, false]);
    const m = example();
    sellsAt(row(m, "Bonk"), 90, "price_slips");
    const merged = gapRows(m).rows.find((x) => x.merged)!;
    expect(merged.reason).toBe("Mostly sell in full");
    expect(merged.tone).toBe("neutral");
  });

  it("a sale that beats the screen is a gain (a negative loss), and a wallet where no row loses has no rows to draw", () => {
    const r = example();
    for (const h of r.holdings) sellsAt(h, 100, "sells_in_full");
    sellsAt(row(r, "Jupiter"), 101, "sells_in_full");
    retotal(r);
    expect(lossOf(row(r, "Jupiter"))).toBeCloseTo(-3.1, 2);
    expect(gapRows(r).anyLoss).toBe(false);
    expect(whatWeSee(r).map((s) => s.key)).not.toContain("biggest_gap");
  });
});

describe("the merged row’s words", () => {
  /** Rows of the given statuses (TEST DATA: only the status matters here). */
  const rows = (...statuses: Holding["status"][]) =>
    statuses.map((status) => ({ ...example().holdings[0]!, status }) as Holding);

  it("all selling in full follows the group's net: a loss slips, a gain sells above, under a cent sells in full", () => {
    const full = rows("sells_in_full", "sells_in_full", "sells_in_full");
    expect([groupWords(full, 62), groupWords(full, 1)].map((w) => w.reason)).toEqual([
      "Sell in full, small slips",
      "Sell in full, small slips",
    ]);
    expect([groupWords(full, -152), groupWords(full, -1)].map((w) => w.reason)).toEqual([
      "Sell in full, above screen price",
      "Sell in full, above screen price",
    ]);
    expect(groupWords(full, 0)).toEqual({ reason: "Sell in full" });
    // A mix keeps its words whatever the net.
    expect(groupWords(rows("sells_in_full", "sells_in_full", "no_buyers"), -500).reason).toBe(
      "Mostly sell in full · 1 no buyers",
    );
  });

  it('all the same status keeps its words; all selling in full is "Sell in full, small slips"', () => {
    expect(groupWords(rows("sells_in_full", "sells_in_full"), 100)).toEqual({ reason: "Sell in full, small slips" });
    expect(groupWords(rows("price_slips", "price_slips"), 100)).toEqual({ reason: "Price slips as you sell" });
    expect(groupWords(rows("no_buyers", "no_buyers"), 100)).toEqual({ reason: "No buyers right now" });
    expect(groupWords(rows("dead", "dead"), 100)).toEqual({ reason: "Dead" });
  });

  it("a mix names the majority, then counts each other kind where nothing sells", () => {
    expect(groupWords(rows("sells_in_full", "sells_in_full", "no_buyers"), 100)).toEqual({
      reason: "Mostly sell in full · 1 no buyers",
    });
    expect(groupWords(rows("sells_in_full", "sells_in_full", "sells_in_full", "no_buyers", "dead"), 100)).toEqual({
      reason: "Mostly sell in full · 1 no buyers · 1 dead",
    });
    expect(groupWords(rows("price_slips", "price_slips", "sells_in_full", "dead"), 100)).toEqual({
      reason: "Mostly price slips · 1 dead",
    });
    expect(groupWords(rows("no_buyers", "no_buyers", "no_buyers", "dead", "sells_in_full"), 100)).toEqual({
      reason: "Mostly no buyers · 1 dead",
    });
    expect(groupWords(rows("dead", "dead", "no_buyers", "no_buyers", "no_buyers", "dead", "dead"), 100)).toEqual({
      reason: "Mostly dead · 3 no buyers",
    });
    // Slips and selling in full are never counted on: only the kinds where nothing sells are.
    expect(groupWords(rows("sells_in_full", "sells_in_full", "price_slips"), 100)).toEqual({
      reason: "Mostly sell in full",
    });
  });

  it('no single majority reads "Mixed", with the same counts and no colour of its own', () => {
    expect(groupWords(rows("sells_in_full", "no_buyers"), 100)).toEqual({ reason: "Mixed · 1 no buyers" });
    expect(
      groupWords(rows("sells_in_full", "sells_in_full", "price_slips", "price_slips", "no_buyers", "dead"), 100),
    ).toEqual({ reason: "Mixed · 1 no buyers · 1 dead" });
  });

  it('SOL and USDC in a group with one token that has no buyers never read "No buyers right now" (test data)', () => {
    const r = example();
    // Ted Crypto (no buyers) joins Jupiter, Bonk and Wrapped SOL in the merged row once three tokens lose more.
    sellsAt(row(r, "Ted Crypto"), 0, "no_buyers");
    row(r, "Ted Crypto").onScreenUsd = { ...row(r, "Ted Crypto").onScreenUsd, value: 0.01 } as Holding["onScreenUsd"];
    retotal(r);
    const merged = gapRows(r).rows.find((x) => x.merged)!;
    expect(merged.tokens.map((h) => h.token.name)).toContain("Wrapped SOL");
    expect(merged.tokens.map((h) => h.token.name)).toContain("Ted Crypto");
    expect(merged.reason).toBe("Mostly sell in full · 1 no buyers");
    expect(merged.tone).toBe("neutral");
  });
});

describe("what we see", () => {
  it("the example basket: three sentences in the design’s words", () => {
    const s = whatWeSee(example());
    expect(s.map((x) => [x.key, x.tone])).toEqual([
      ["biggest_gap", "down"],
      ["change_24h", "warn"],
      ["cross_check", "warn"],
    ]);
    // The recording has no pool size for Ted Crypto, so the second sentence is left out.
    expect(s[0]!.text).toBe("No buyer came back for Ted Crypto.");
    expect(s[1]!.text).toMatch(
      /^At screen prices, the tokens you hold are down \d+\.\d% from 24 hours ago\. FORTNITE INFINITE makes up 99% of that drop\.$/,
    );
    expect(s[2]!.text).toBe("A $1 test sale of Delia lands 7% above CoinGecko’s price.");
  });

  it("a no-buyers biggest gap names the size of its biggest pool", () => {
    const r = example();
    const ted = row(r, "Ted Crypto");
    const size = (v: number) => {
      ted.biggestPoolReserveUsd = { value: v, source: "coingecko", at };
      return whatWeSee(r)[0]!.text;
    };
    expect(size(0.004)).toBe("No buyer came back for Ted Crypto. Its biggest pool still has under $0.01 to sell into.");
    expect(size(12.4)).toBe("No buyer came back for Ted Crypto. Its biggest pool still has $12.40 to sell into.");
    expect(size(40_400)).toBe("No buyer came back for Ted Crypto. Its biggest pool still has $40.4K to sell into.");
  });

  it("the biggest pool never reads more than the token’s liquidity, the number Check shows (test data)", () => {
    const r = example();
    const ted = row(r, "Ted Crypto");
    // A pool that counts 213 million unsold tokens at the last price, in a token CoinGecko gives $22.93 of liquidity.
    ted.biggestPoolReserveUsd = { value: 600_695, source: "coingecko", at };
    ted.liquidityUsd = { value: 22.93, source: "coingecko", at };
    expect(whatWeSee(r)[0]!.text).toBe(
      "No buyer came back for Ted Crypto. Its biggest pool still has $22.93 to sell into.",
    );
    // A pool below the token's liquidity keeps its own reserve.
    ted.biggestPoolReserveUsd = { value: 12.4, source: "coingecko", at };
    expect(whatWeSee(r)[0]!.text).toBe(
      "No buyer came back for Ted Crypto. Its biggest pool still has $12.40 to sell into.",
    );
  });

  it("a token Jupiter does not trade, and a pool nobody traded, each say so; together, both sentences (test data)", () => {
    const r = example();
    const ted = row(r, "Ted Crypto");
    const q = ted.quote as Extract<Holding["quote"], { kind: "no_route" }>;
    ted.biggestPoolReserveUsd = { value: 600_695, source: "coingecko", at };
    ted.liquidityUsd = { value: 22.93, source: "coingecko", at };
    // Not tradable, the pool not idle: the one sentence.
    ted.quote = { ...q, noRouteReason: "not_tradable" };
    ted.biggestPoolIdle = false;
    expect(noRouteWords(ted)).toBe("Jupiter marks Ted Crypto as not tradable, so no sell quote came back.");
    // Both: the two sentences together, with the capped pool figure.
    ted.biggestPoolIdle = true;
    ted.biggestPoolVolume24hUsd = { value: 0, source: "coingecko", at };
    expect(whatWeSee(r)[0]).toEqual({
      key: "biggest_gap",
      tone: "down",
      text: "Jupiter marks Ted Crypto as not tradable, so no sell quote came back. Its biggest pool has $22.93 to sell into, but nobody traded there in the last 24 hours.",
    });
    // Under a cent traded is nobody; from a cent up to the Dead line, the amount.
    ted.biggestPoolVolume24hUsd = { value: 0.004, source: "coingecko", at };
    expect(noRouteWords(ted)).toMatch(/but nobody traded there in the last 24 hours\.$/);
    ted.biggestPoolVolume24hUsd = { value: 0.42, source: "coingecko", at };
    expect(noRouteWords(ted)).toMatch(
      /Its biggest pool has \$22\.93 to sell into, but only \$0\.42 traded there in the last 24 hours\.$/,
    );
    // Idle, with a route that found nothing for this size.
    ted.quote = { ...q, noRouteReason: "no_route" };
    expect(noRouteWords(ted)).toBe(
      "No buyer came back for Ted Crypto. Its biggest pool has $22.93 to sell into, but only $0.42 traded there in the last 24 hours.",
    );
    // Neither: as before, with the pool's figure.
    ted.biggestPoolIdle = false;
    expect(noRouteWords(ted)).toBe(
      "No buyer came back for Ted Crypto. Its biggest pool still has $22.93 to sell into.",
    );
  });

  it("a wallet where every token sells in full: the biggest gap in %, and the test sales within a few %", () => {
    const r = example();
    for (const h of r.holdings) {
      sellsAt(h, 99.5, "sells_in_full");
      h.quote = row(example(), "Jupiter").quote;
      h.crossCheck = { ...row(example(), "Jupiter").crossCheck };
    }
    const delia = row(r, "Delia");
    sellsAt(delia, 97.6, "sells_in_full");
    const s = whatWeSee(r);
    const share = gapRows(r).rows[0]!.sharePct;
    expect(s[0]).toEqual({
      key: "biggest_gap",
      tone: "warn",
      text: `Delia is ${share}% of the gap. Selling all of it gets 97% of the screen price.`,
    });
    expect(s[2]).toEqual({
      key: "cross_check",
      tone: "neutral",
      text: "A $1 test sale of each other token lands within 1% of CoinGecko’s price. Their gap comes from selling the whole amount.",
    });
  });

  it("a test sale more than 5% under CoinGecko’s price is named, rounded up", () => {
    const r = example();
    const delia = row(r, "Delia");
    if (delia.crossCheck.kind !== "agree") throw new Error("recorded cross-check changed");
    delia.crossCheck = { ...delia.crossCheck, kind: "screen_above", diffPct: -8.2 } as Holding["crossCheck"];
    expect(whatWeSee(r).find((x) => x.key === "cross_check")).toEqual({
      key: "cross_check",
      tone: "warn",
      text: "A $1 test sale of Delia lands 9% under CoinGecko’s price.",
    });
  });

  it("24h: down, up and flat at screen prices, with the tokens that move it most", () => {
    const r = example();
    const set = (pcts: Record<string, number | null>) => {
      for (const h of r.holdings)
        h.change24hPct =
          (pcts[h.token.name] ?? null) === null
            ? { value: null, reason: "not_listed", source: "coingecko" }
            : { value: pcts[h.token.name]!, source: "coingecko", at };
      reinsight(r);
    };
    const all = (v: number) => Object.fromEntries(r.holdings.map((h) => [h.token.name, v]));
    set(all(-10));
    expect(change24h(r)!.pct).toBeCloseTo(-10, 6);
    expect(whatWeSee(r).find((x) => x.key === "change_24h")).toMatchObject({
      tone: "warn",
      text: expect.stringMatching(/^At screen prices, the tokens you hold are down 10\.0% from 24 hours ago\./),
    });
    set({ ...all(0), Delia: 20, Jupiter: 1 });
    const up = whatWeSee(r).find((x) => x.key === "change_24h")!;
    expect(up.tone).toBe("up");
    // Delia is 98% of the rise, so Jupiter is not named.
    expect(up.text).toMatch(
      /^At screen prices, the tokens you hold are up \d+\.\d% from 24 hours ago\. Delia makes up 98% of that rise\.$/,
    );
    // One token alone when it is the only one that moves that way.
    set({ ...all(0), Delia: 20 });
    expect(whatWeSee(r).find((x) => x.key === "change_24h")!.text).toMatch(/ Delia makes up 100% of that rise\.$/);
    // The two that move it most.
    set({ ...all(0), Delia: 10, "FORTNITE INFINITE": 12, Jupiter: 30, Bonk: 30, "Wrapped SOL": 30 });
    expect(whatWeSee(r).find((x) => x.key === "change_24h")!.text).toMatch(
      / Delia and FORTNITE INFINITE make up \d+% of that rise\.$/,
    );
    set(all(0.02));
    expect(whatWeSee(r).find((x) => x.key === "change_24h")).toEqual({
      key: "change_24h",
      tone: "neutral",
      text: "At screen prices, the tokens you hold are about where they were 24 hours ago.",
    });
  });

  it("24h: left out when no row has a change, or when the rows without one hold more than 10% of the screen value", () => {
    const r = example();
    for (const h of r.holdings) h.change24hPct = { value: null, reason: "not_listed", source: "coingecko" };
    reinsight(r);
    expect(change24h(r)).toBeNull();
    expect(whatWeSee(r).map((x) => x.key)).toEqual(["biggest_gap", "cross_check"]);
    const some = example();
    row(some, "Delia").change24hPct = { value: null, reason: "not_listed", source: "coingecko" }; // Delia is far over 10%
    reinsight(some);
    expect(change24h(some)).toBeNull();
    const small = example();
    row(small, "Wrapped SOL").change24hPct = { value: null, reason: "not_listed", source: "coingecko" }; // under 10%
    reinsight(small);
    expect(change24h(small)).not.toBeNull();
  });

  it("the messy basket: the lookalike's own line takes the third slot from the test sale", () => {
    const r = messy();
    const pepe = r.holdings.find((h) => h.reasons.some((x) => x.code === "lookalike"))!;
    const line = pepe.reasons.find((x) => x.code === "lookalike")!;
    expect(line.text).toMatch(
      /^Same symbol as Pepe \(PEPE\), a bigger coin that CoinGecko lists with no Solana address\.$/,
    );
    const s = whatWeSee(r);
    expect(s.map((x) => x.key)).toEqual(["biggest_gap", "change_24h", "lookalike"]);
    expect(s[2]).toEqual({ key: "lookalike", tone: "down", text: line.text });
  });

  it("a lookalike outranks the test sale, never the biggest gap or the 24h move; three sentences at most (test data)", () => {
    const r = example();
    const delia = row(r, "Delia");
    const look = {
      code: "lookalike",
      tone: "bad" as const,
      text: "Same name as Delia, a bigger coin.",
      source: "coingecko" as const,
      at,
    };
    delia.reasons = [look, ...delia.reasons];
    expect(whatWeSee(r).map((x) => x.key)).toEqual(["biggest_gap", "change_24h", "lookalike"]);
    expect(whatWeSee(r)[2]).toEqual({ key: "lookalike", tone: "down", text: look.text });
    // With no 24h figure there is room for the test sale after it.
    for (const h of r.holdings) h.change24hPct = { value: null, reason: "not_listed", source: "coingecko" };
    reinsight(r);
    expect(whatWeSee(r).map((x) => x.key)).toEqual(["biggest_gap", "lookalike", "cross_check"]);
    // Two lookalikes: the one worth more on screen is named.
    const bonk = row(r, "Bonk");
    bonk.reasons = [{ ...look, text: "Same name as Bonk, a bigger coin." }, ...bonk.reasons];
    const bigger = [delia, bonk].sort((a, b) => b.onScreenUsd.value! - a.onScreenUsd.value!)[0]!;
    expect(whatWeSee(r)[1]!.text).toBe(bigger.reasons[0]!.text);
  });

  it("never gives advice, and never says safe", () => {
    for (const s of [...whatWeSee(example()), ...whatWeSee(messy())])
      expect(s.text).not.toMatch(/\b(safe|should|buy now|sell now|avoid|recommend)\b/i);
  });
});

describe("holdings count pills", () => {
  it("counts the row statuses, only those above 0", () => {
    expect(countPills(example()).map((p) => p.text)).toEqual(["3 sell in full", "2 price slips", "1 no buyers"]);
    const r = example();
    r.holdings[0]!.status = "dead";
    expect(countPills(r).map((p) => p.text)).toEqual(["3 sell in full", "2 price slips", "1 dead"]);
  });
});

describe("the gap card’s first view", () => {
  it("By token under 3 checks, History from 3, and the person’s pick holds", async () => {
    const { gapViewOf } = await import("./session");
    expect([gapViewOf(null, 1), gapViewOf(null, 2), gapViewOf(null, 3), gapViewOf(null, 7)]).toEqual([
      "token",
      "token",
      "history",
      "history",
    ]);
    expect([gapViewOf("token", 5), gapViewOf("history", 2)]).toEqual(["token", "history"]);
  });

  it("with one check there is no History to pick, so By token even after a pick elsewhere", async () => {
    const { gapViewOf } = await import("./session");
    expect([gapViewOf("history", 0), gapViewOf("history", 1), gapViewOf(null, 0)]).toEqual(["token", "token", "token"]);
  });
});

describe("one % real everywhere: pill, sentence, share card and Blink agree", () => {
  it("rounds down the same way in the wallet, the engine’s words and the share payload", async () => {
    const { sharePctOf } = await import("@/contracts/rules");
    const { pctRealWords } = await import("@/engine/words");
    const { pctRealWhole } = await import("@/lib/format");
    for (const v of [92.9, 91.6, 85.11896658054408, 94.999, 99.97, 0.4, 100]) {
      const pill = pctRealWhole(v);
      expect(sharePctOf(v, false), `share at ${v}`).toBe(pill);
      expect(pctRealWords(v), `words at ${v}`).toBe(`${pill}%`);
    }
    // A capped quote that beat the screen: ≈100 in the wallet, 100 with the price-lag flag in the share payload.
    expect(sharePctOf(100, true)).toBe(100);
    const r = example();
    const h = row(r, "Bonk");
    h.pctReal = { ...h.pctReal, value: 100, priceLag: true } as Holding["pctReal"];
    expect(pctRealText(h)).toBe("≈100%");
  });
});
