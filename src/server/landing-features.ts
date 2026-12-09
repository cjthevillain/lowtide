import "@tanstack/react-start/server-only";
/**
 * The landing's "What it does" cards, live from the example basket: the Delia token page and a $100 Check of Delia,
 * read through the engine's own caches (the example snapshot and the Check cache). Visitors never wait on that work:
 * the page gets whatever is on hand now, and at most once every REFRESH_MS a landing request starts one refresh in
 * the background (not awaited). Facts older than KEEP_MS, or none yet, give the dated snapshot instead.
 */
import { EXAMPLE_ADDRESS, type RoundTripCheck, type TokenDetail } from "@/contracts";
import { FEATURE_SNAPSHOT, type FeatureFacts } from "@/contracts/feature-facts";
import { getEngine, type Engine } from "@/engine/engine";
import { EXAMPLE_BASKET } from "@/engine/example-basket";

export const FEATURE_SYMBOL = "DELIA";
export const FEATURE_CHECK_USD = 100;
export const REFRESH_MS = 15 * 60_000;
export const KEEP_MS = 2 * 60 * 60_000;

/** The token page's lines the card shows, in this order. */
const CARD_LINES = ["full_sale", "exit_door", "pool_age", "top10"] as const;

export const mintOf = (symbol: string) => EXAMPLE_BASKET.find((t) => t.symbol === symbol)!.mint;

/** The card facts from the example's token page and Check, or null when either lacks what the cards show. */
export function featureFactsOf(d: TokenDetail, c: RoundTripCheck): FeatureFacts | null {
  const price = d.price.usd.value;
  if (!d.example || !("points" in d.curve) || price === null) return null;
  const rows = c.rows.flatMap((r) =>
    r.backOutUsd.value === null || r.comesBackPct.value === null
      ? []
      : [{ putInUsd: r.putInUsd, backUsd: r.backOutUsd.value, pct: r.comesBackPct.value }],
  );
  if (rows.length !== c.rows.length || !rows.some((r) => r.putInUsd === c.selectedUsd)) return null;
  const h = d.holding;
  const points = d.curve.points;
  return {
    live: true,
    at: new Date(Math.min(Date.parse(d.curve.at), Date.parse(c.snapshotAt))).toISOString(),
    token: {
      mint: d.token.mint,
      name: d.token.name,
      symbol: d.token.symbol,
      priceUsd: price,
      change24hPct: d.price.change24hPct.value,
      status: h.status,
      pctReal: h.pctReal.value,
      priceLag: "priceLag" in h.pctReal ? !!h.pctReal.priceLag : false,
      reasons: CARD_LINES.flatMap((code) => {
        const r = d.reasons.find((x) => x.code === code);
        return r ? [{ warn: r.tone === "warn" || r.tone === "bad", text: r.text }] : [];
      }),
      amountRaw: h.amount.raw,
      decimals: h.amount.decimals,
      curve: { points: points.length, noRoute: points.every((p) => p.outcome === "no_route"), at: d.curve.at },
    },
    check: { selectedUsd: c.selectedUsd, rows, at: c.snapshotAt },
  };
}

/** One holder per process: the last good facts, and when a refresh last started. */
export function createLandingFeatures(engine: () => Engine, now: () => number = Date.now) {
  let held: { facts: FeatureFacts; at: number } | null = null;
  let triedAt = -Infinity;
  let running: Promise<void> | null = null;
  const mint = mintOf(FEATURE_SYMBOL);

  async function refresh(): Promise<void> {
    const e = engine();
    const [d, c] = await Promise.all([e.token(mint, EXAMPLE_ADDRESS), e.check(mint, FEATURE_CHECK_USD)]);
    if (!d.ok || !c.ok) return;
    const facts = featureFactsOf(d.value, c.value);
    if (facts) held = { facts, at: now() };
  }

  return {
    /** The facts for this page view (never waits), starting a background refresh when one is due. */
    current(): FeatureFacts {
      const t = now();
      if (!running && t - triedAt >= REFRESH_MS) {
        triedAt = t;
        running = refresh()
          .catch(() => undefined)
          .finally(() => {
            running = null;
          });
      }
      return held && t - held.at < KEEP_MS ? held.facts : FEATURE_SNAPSHOT;
    },
    /** The refresh in flight, if any (tests wait on it). */
    settled: (): Promise<void> => running ?? Promise.resolve(),
  };
}

let shared: ReturnType<typeof createLandingFeatures> | null = null;
export function landingFeatures(): FeatureFacts {
  shared ??= createLandingFeatures(getEngine);
  return shared.current();
}
