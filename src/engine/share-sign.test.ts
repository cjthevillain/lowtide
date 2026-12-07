import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { WalletReport, type SignedLeak } from "@/contracts";
import { gapRows } from "@/components/app/data/insights";
import { trustedShareFacts } from "@/server/share-facts";
import { sharePayloadOf, topGapRow } from "./share";
import { SHARE_SECRET_MIN, shareSecret, shareSecretNote, signLeak, verifiedLeak } from "./share-sign";

// Made for this run: two different keys, 32 bytes each.
const SECRET = randomBytes(32).toString("hex");
const OTHER = randomBytes(32).toString("hex");

const example = (): WalletReport =>
  WalletReport.parse(
    JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../fixtures/example-basket.json"), "utf8")),
  );

const facts = { pct: 75, example: true, about: false };
const leakOf = (secret = SECRET): SignedLeak => {
  const l = { symbol: "TED", gapSharePct: 90, status: "dead" as const, tokenPctReal: 0 };
  return { ...l, sig: signLeak(secret, facts, l) };
};

describe("the share secret", () => {
  it("is read from the environment, only at 32 characters or more", () => {
    expect(shareSecret({ SHARE_SECRET: SECRET })).toBe(SECRET);
    expect(shareSecret({ SHARE_SECRET: "x".repeat(SHARE_SECRET_MIN - 1) })).toBeNull();
    expect(shareSecret({ SHARE_SECRET: "" })).toBeNull();
    expect(shareSecret({})).toBeNull();
  });

  it("says at start whether the leak line is on, and never prints the value", () => {
    expect(shareSecretNote({})).toMatch(/not set: share cards show the % real only/);
    expect(shareSecretNote({ SHARE_SECRET: "short" })).toMatch(/shorter than 32/);
    const on = shareSecretNote({ SHARE_SECRET: SECRET });
    expect(on).toMatch(/is set/);
    expect(on).not.toContain(SECRET);
  });
});

describe("a signed leak", () => {
  it("a valid signature draws the leak", () => {
    expect(leakOf().sig).toMatch(/^[0-9a-f]{16}$/);
    expect(verifiedLeak(SECRET, facts, leakOf())).toEqual(leakOf());
  });

  it("a forged field, a truncated signature, another secret or no secret draws the plain card", () => {
    const l = leakOf();
    for (const forged of [
      { ...l, symbol: "BONK" },
      { ...l, symbol: null },
      { ...l, gapSharePct: 100 },
      { ...l, status: "no_buyers" as const },
      { ...l, tokenPctReal: 1 },
      { ...l, sig: l.sig.slice(0, 15) },
      { ...l, sig: `${l.sig.slice(0, 15)}${l.sig.endsWith("0") ? "1" : "0"}` },
    ])
      expect(verifiedLeak(SECRET, facts, forged)).toBeNull();
    for (const f of [
      { ...facts, pct: 74 },
      { ...facts, example: false },
    ])
      expect(verifiedLeak(SECRET, f, l)).toBeNull();
    expect(verifiedLeak(OTHER, facts, l)).toBeNull();
    expect(verifiedLeak(SECRET, facts, leakOf(OTHER))).toBeNull();
    expect(verifiedLeak(null, facts, l)).toBeNull();
    expect(verifiedLeak(SECRET, facts, null)).toBeNull();
  });

  it("reads a link: the leak only when it checks out, else the plain facts, never an error", () => {
    const l = leakOf();
    const q = { example: "1", t: "TED", g: "90", k: "d", r: "0", s: l.sig };
    expect(trustedShareFacts(75, q, SECRET)).toEqual({ ...facts, leak: l });
    expect(trustedShareFacts(75, { ...q, g: "99" }, SECRET)).toEqual({ ...facts, leak: null });
    expect(trustedShareFacts(75, { ...q, s: undefined }, SECRET)).toEqual({ ...facts, leak: null });
    expect(trustedShareFacts(75, { ...q, s: l.sig.slice(0, 12) }, SECRET)).toEqual({ ...facts, leak: null });
    expect(trustedShareFacts(75, q, OTHER)).toEqual({ ...facts, leak: null });
    expect(trustedShareFacts(75, q, null)).toEqual({ ...facts, leak: null });
    expect(trustedShareFacts(75, { ...q, t: "<script>" }, SECRET)).toEqual({ ...facts, leak: null });
  });
});

describe("sharePayloadOf: the biggest leak", () => {
  it("names the example basket's top gap row, with the share the wallet's gap card shows", () => {
    const r = example();
    const share = sharePayloadOf(r, SECRET)!;
    const top = gapRows(r).rows[0]!;
    expect(share.leak).toMatchObject({ gapSharePct: top.sharePct, status: top.tokens[0]!.status });
    expect(share.leak!.symbol).toBe(top.tokens[0]!.token.symbol);
    const f = { pct: share.pctReal, example: true, about: false };
    expect(verifiedLeak(SECRET, f, share.leak!)).toEqual(share.leak);
    expect(WalletReport.safeParse({ ...r, share }).success).toBe(true);
  });

  it("has no leak without a secret", () => {
    expect(sharePayloadOf(example(), null)!.leak).toBeNull();
  });

  it("follows the rule on the report: no leak with a price lag or above 95% real", () => {
    const r = example();
    const lag = structuredClone(r);
    lag.totals.pctReal = { ...lag.totals.pctReal, value: 100, priceLag: true } as typeof lag.totals.pctReal;
    expect(sharePayloadOf(lag, SECRET)!.leak).toBeNull();
    const high = structuredClone(r);
    high.totals.pctReal = { ...high.totals.pctReal, value: 96.2 } as typeof high.totals.pctReal;
    expect(sharePayloadOf(high, SECRET)!.leak).toBeNull();
    high.totals.pctReal = { ...high.totals.pctReal, value: 95.9 } as typeof high.totals.pctReal;
    expect(sharePayloadOf(high, SECRET)!.leak).not.toBeNull();
  });

  it("reads the same top row as the wallet's gap card", () => {
    const r = example();
    const row = gapRows(r).rows[0]!;
    expect(topGapRow(r)).toMatchObject({ merged: row.merged, sharePct: row.sharePct });
  });
});
