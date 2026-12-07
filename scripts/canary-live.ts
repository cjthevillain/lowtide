/**
 * Live canary: one run of the real engine against the real sources, to catch schema drift and numbers that stop
 * adding up. Run it by hand (it is not scheduled):
 *
 *   COINGECKO_PRO_API_KEY=... npx tsx scripts/canary-live.ts      (the key comes from this one command's environment)
 *
 * About 70 calls: the example basket (no wallet), the token page of its most liquid token and a $100 round trip.
 * Checks, besides the contracts (the engine parses every payload; a drifted source shows up as a source error):
 *  - every source answered, and is ok or slow (not down)
 *  - the USDC price is within 2% of $1
 *  - liquid tokens (SOL, JUP, BONK at a few hundred dollars) sell in full and their CoinGecko price agrees with a $1
 *    probe sale (cross-check v2), unflagged: if not, decimals, prices or the quote currency are wrong somewhere
 *  - every row's "On screen" is its amount at the CoinGecko price (the cross-check never changes it)
 *  - rows in the totals add up, the breakdown adds up to the gap, % real is capped
 *  - the token page curve starts at the row's $1 probe and ends at its full-sale quote
 *  - a $100 round trip on a liquid token comes back with at least 95%
 * Exit 1 on any failure. Prints no key, no URL with a key, no wallet.
 */
import { ATTRIBUTION, nearlyEqual } from "../src/contracts";
import { createEngine } from "../src/engine/engine";
import { USDC_MINT } from "../src/contracts/constants";

if (!process.env.COINGECKO_PRO_API_KEY) {
  console.error("COINGECKO_PRO_API_KEY is not set for this command.");
  process.exit(2);
}
const LIQUID = [
  "So11111111111111111111111111111111111111112",
  "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
  "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
];

const results: { name: string; ok: boolean; detail: string }[] = [];
const check = (name: string, ok: unknown, detail = "") => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? "  -> " + detail : ""}`);
};

const engine = createEngine({ config: { offline: false } });
const t0 = Date.now();
const w = await engine.wallet("example-basket", { waitMs: 60_000 });
const coldMs = Date.now() - t0;
check(
  `wallet report (example basket): contract-valid 200 in ${coldMs} ms`,
  w.ok,
  w.ok ? "" : `${w.error.code}: ${w.error.message}`,
);

if (w.ok) {
  const r = w.value;
  check("report is complete", r.progress.complete, JSON.stringify(r.progress));
  for (const s of r.sourceHealth)
    check(`source ${s.source} is ok or slow`, s.status === "ok" || s.status === "slow", `${s.status}: ${s.message}`);
  check('credit line is "Powered by CoinGecko API"', r.attribution.text === ATTRIBUTION.text);

  const usdc = (await engine.cg.tokenPrices([USDC_MINT])).get(USDC_MINT);
  const usdcPrice = usdc?.kind === "ok" ? usdc.value.priceUsd : null;
  check(
    "USDC is within 2% of $1 on CoinGecko",
    usdcPrice !== null && Math.abs(usdcPrice - 1) <= 0.02,
    String(usdcPrice),
  );

  for (const mint of LIQUID) {
    const h = r.holdings.find((x) => x.token.mint === mint);
    const name = h?.token.symbol ?? mint.slice(0, 6);
    check(
      `${name}: sells in full`,
      h?.status === "sells_in_full",
      h ? `${h.status}, % real ${h.pctReal.value}` : "missing row",
    );
    const cc = h?.crossCheck;
    check(
      `${name}: CoinGecko and a $1 probe sale agree, no flag`,
      cc?.kind === "agree" && h?.screenAboveSmallSale === false,
      cc && cc.kind !== "not_checked" ? `${cc.kind}, probe ${cc.diffPct.toFixed(1)}% from CoinGecko` : cc?.kind,
    );
  }
  check(
    "every row is on screen at the CoinGecko price",
    r.holdings.every((h) => h.priceUsd.value === null || ("source" in h.priceUsd && h.priceUsd.source === "coingecko")),
  );

  const inT = r.holdings.filter((h) => h.inTotals);
  const sum = (f: (h: (typeof inT)[number]) => number | null) => inT.reduce((a, h) => a + (f(h) ?? 0), 0);
  check(
    'rows add up to "on screen"',
    r.totals.onScreenUsd.value !== null &&
      nearlyEqual(
        sum((h) => h.onScreenUsd.value),
        r.totals.onScreenUsd.value,
      ),
  );
  check(
    'rows add up to "if sold now"',
    r.totals.ifSoldNowUsd.value !== null &&
      nearlyEqual(
        sum((h) => h.sellNowUsd.value),
        r.totals.ifSoldNowUsd.value,
      ),
  );
  const g = r.totals.gap;
  check(
    "price slips + no buyers = the gap",
    g.totalUsd.value !== null &&
      nearlyEqual((g.priceSlipsUsd.value ?? 0) + (g.noBuyersUsd.value ?? 0), g.totalUsd.value),
  );
  check(
    "% real is capped at 100",
    r.holdings.every((h) => h.pctReal.value === null || h.pctReal.value <= 100),
  );
  console.log(
    `      on screen ${r.totals.onScreenUsd.value?.toFixed(2)} · if sold now ${r.totals.ifSoldNowUsd.value?.toFixed(2)} · % real ${r.totals.pctReal.value?.toFixed(1)}`,
  );

  const jup = r.holdings.find((h) => h.token.mint === LIQUID[1]);
  if (jup) {
    const t = await engine.token(jup.token.mint, "example-basket");
    check(
      "token page (JUP): contract-valid, same snapshot",
      t.ok && t.value.snapshotId === r.snapshotId,
      t.ok ? "" : t.error.message,
    );
    if (t.ok && "points" in t.value.curve) {
      const pts = t.value.curve.points;
      check(
        `token page curve: ${pts.length} points, ends at the row's full sale`,
        pts.length >= 10 &&
          pts.at(-1)!.sizeRaw === jup.amount.raw &&
          nearlyEqual(pts.at(-1)!.receivedUsd ?? -1, jup.sellNowUsd.value ?? -2),
      );
      const probeUsd = jup.crossCheck.kind === "agree" ? jup.crossCheck.probeUsd : null;
      check(
        "token page curve starts at the $1 probe",
        probeUsd !== null && probeUsd !== undefined && nearlyEqual(pts[0]!.sizeUsd, probeUsd),
        `${pts[0]!.sizeUsd} vs ${probeUsd}`,
      );
    } else check("token page curve has points", false);
    const c = await engine.check(jup.token.mint, 100);
    const row = c.ok ? c.value.rows.find((x) => x.putInUsd === 100) : null;
    check(
      "round trip $100 on JUP comes back with at least 95%",
      (row?.comesBackPct.value ?? 0) >= 95,
      c.ok ? String(row?.comesBackPct.value) : c.error.message,
    );
  }
}

const failed = results.filter((x) => !x.ok);
console.log(`\nCanary: ${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
