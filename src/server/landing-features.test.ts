import { describe, expect, it } from "vitest";
import { FEATURE_SNAPSHOT } from "@/contracts/feature-facts";
import type { Engine } from "@/engine/engine";
import { roundTrip, tokenDetail, walletReport } from "../../e2e/support/app-data";
import { FEATURE_SYMBOL, KEEP_MS, REFRESH_MS, createLandingFeatures, featureFactsOf, mintOf } from "./landing-features";

/** TEST DATA: the Delia page from the screen tests' wallet, marked as the example basket, and a $100 check. */
function example() {
  const d = tokenDetail(walletReport(), "DELIA");
  d.example = { label: "Real tokens, live quotes, example amounts.", recordedAt: null };
  return { d, c: roundTrip(100) };
}

describe("the landing's feature cards from the example's token page and Check", () => {
  it("takes the token page's own lines, the holding's pill and every Check size", () => {
    const { d, c } = example();
    const f = featureFactsOf(d, c)!;
    expect(f.live).toBe(true);
    expect(f.token.symbol).toBe("DELIA");
    expect(f.token.mint).toBe(d.token.mint);
    expect(f.token.priceUsd).toBe(d.price.usd.value);
    expect(f.token.status).toBe(d.holding.status);
    expect(f.token.pctReal).toBe(d.holding.pctReal.value);
    const codes = ["full_sale", "exit_door", "pool_age", "top10"];
    expect(f.token.reasons.map((r) => r.text)).toEqual(
      codes.flatMap((code) => d.reasons.filter((r) => r.code === code).map((r) => r.text)),
    );
    expect(f.check.selectedUsd).toBe(100);
    expect(f.check.rows.map((r) => r.putInUsd)).toEqual(c.rows.map((r) => r.putInUsd));
    expect(f.check.rows.map((r) => r.backUsd)).toEqual(c.rows.map((r) => r.backOutUsd.value));
    // The footnote names the older of the two quote times.
    const older = Math.min(Date.parse((d.curve as { at: string }).at), Date.parse(c.snapshotAt));
    expect(Date.parse(f.at)).toBe(older);
  });

  it("the dated snapshot's token is the feature token, so the chapter links and the card never disagree", () => {
    expect(FEATURE_SNAPSHOT.token.mint).toBe(mintOf(FEATURE_SYMBOL));
    expect(FEATURE_SNAPSHOT.token.symbol).toBe(FEATURE_SYMBOL);
  });

  it("gives nothing (so the dated snapshot shows) without the example, a curve, a price or every Check amount", () => {
    const { d, c } = example();
    expect(featureFactsOf({ ...d, example: null }, c)).toBeNull();
    expect(
      featureFactsOf({ ...d, curve: { value: null, reason: "not_listed", source: "jupiter" } } as never, c),
    ).toBeNull();
    expect(
      featureFactsOf(
        { ...d, price: { ...d.price, usd: { value: null, reason: "no_price", source: "coingecko" } } } as never,
        c,
      ),
    ).toBeNull();
    const gap = structuredClone(c);
    gap.rows[0]!.backOutUsd = { value: null, reason: "no_route", source: "jupiter" } as never;
    expect(featureFactsOf(d, gap)).toBeNull();
  });
});

describe("the landing's feature facts holder", () => {
  function setup(ok = true) {
    const { d, c } = example();
    let t = 1_000_000;
    let calls = 0;
    const engine = {
      token: async () => {
        calls++;
        return ok ? { ok: true, value: d } : { ok: false, error: { code: "upstream_unavailable", message: "x" } };
      },
      check: async () => ({ ok: true, value: c }),
    } as unknown as Engine;
    const h = createLandingFeatures(
      () => engine,
      () => t,
    );
    return { h, advance: (ms: number) => (t += ms), calls: () => calls };
  }

  it("never waits: the first view gets the dated snapshot and starts one refresh in the background", async () => {
    const { h, calls } = setup();
    expect(h.current()).toBe(FEATURE_SNAPSHOT);
    expect(h.current()).toBe(FEATURE_SNAPSHOT);
    await h.settled();
    expect(calls()).toBe(1);
    expect(h.current().live).toBe(true);
  });

  it("refreshes at most once per interval, and falls back to the snapshot once its facts are too old", async () => {
    const { h, advance, calls } = setup();
    h.current();
    await h.settled();
    advance(REFRESH_MS - 1);
    h.current();
    expect(calls()).toBe(1);
    advance(1);
    h.current();
    await h.settled();
    expect(calls()).toBe(2);
    const { h: h2, advance: adv2 } = setup();
    h2.current();
    await h2.settled();
    adv2(KEEP_MS);
    // Due again: a refresh starts, but this view gets the snapshot rather than facts this old.
    expect(h2.current()).toBe(FEATURE_SNAPSHOT);
  });

  it("keeps the dated snapshot when the example cannot be read", async () => {
    const { h } = setup(false);
    h.current();
    await h.settled();
    expect(h.current()).toBe(FEATURE_SNAPSHOT);
  });
});
