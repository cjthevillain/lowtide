/**
 * The facts behind the landing's "What it does" cards (S5): the Delia token page and a $100 Check of Delia, in the
 * example basket. The server reads them from its own cached example answers (src/server/landing-features.ts) and
 * sends them with the page, so the landing makes no request of its own for them. When the server has nothing
 * recent, the cards show the dated snapshot below (read on 3 Dec 2026), and the footnote says so.
 *
 * Numbers, not words: the page formats them the way the app does.
 */
import type { StatusPill } from "./wallet-report";

export type FeatureFacts = {
  /** True when read from the server's cached example answers; false for the dated snapshot. */
  live: boolean;
  /** The quote time the footnote names (the older of the two cards' quotes). */
  at: string;
  token: {
    /** The card's token, for the chapter links to its token page and to Check. */
    mint: string;
    name: string;
    symbol: string;
    priceUsd: number;
    change24hPct: number | null;
    status: StatusPill;
    pctReal: number | null;
    priceLag: boolean;
    /** The token page's own lines (whole sale, exit door, pool age, top 10), as the engine wrote them. */
    reasons: { warn: boolean; text: string }[];
    amountRaw: string;
    decimals: number;
    curve: { points: number; noRoute: boolean; at: string };
  };
  check: {
    selectedUsd: number;
    rows: { putInUsd: number; backUsd: number; pct: number }[];
    at: string;
  };
};

/** The dated snapshot: the Delia page at 15:48 UTC and a $100 check at 17:54 UTC, both on 3 Dec 2026. */
export const FEATURE_SNAPSHOT: FeatureFacts = {
  live: false,
  at: "2026-12-03T15:48:00.000Z",
  token: {
    mint: "3gZmTYQwXBLj9cH1DCbH6xrv2xchP7DvpwoxnLx1z3q6",
    name: "Delia",
    symbol: "DELIA",
    priceUsd: 0.00005544,
    change24hPct: -58.7,
    status: "price_slips",
    pctReal: 93,
    priceLag: false,
    reasons: [
      { warn: true, text: "Selling the whole bag pays 93% of the screen price." },
      { warn: false, text: "Up to $432.47 sells while keeping 95% of the screen price." },
      { warn: false, text: "The pool opened 3 days ago." },
      { warn: false, text: "The top 10 wallets hold 42% of the supply." },
    ],
    amountRaw: "13000000000000",
    decimals: 6,
    curve: { points: 17, noRoute: false, at: "2026-12-03T15:48:00.000Z" },
  },
  check: {
    selectedUsd: 100,
    rows: [
      { putInUsd: 50, backUsd: 48.36, pct: 96.72 },
      { putInUsd: 100, backUsd: 95.84, pct: 95.84 },
      { putInUsd: 500, backUsd: 446.67, pct: 89.334 },
      { putInUsd: 1000, backUsd: 823.36, pct: 82.336 },
    ],
    at: "2026-12-03T17:54:00.000Z",
  },
};
