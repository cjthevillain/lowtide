/**
 * The research figures on the landing page, copied exactly from research note 07 ("Wallet Sweep validation on real
 * Solana wallets", measured 2 Dec 2026, read-only). They are a dated, sourced citation, not live market numbers:
 * every live number on the page comes from the example-basket snapshot instead.
 *
 * Strings are kept as printed in the note so nothing gets re-rounded. The few numbers the tide story animates are
 * kept next to them.
 */
export const RESEARCH = {
  /** How the page cites the study wherever one of its figures appears. */
  citation: "Research, 2 Dec 2026, 40 real wallets",
  /** For figures that cover every sampled wallet (the token-account counts). */
  citationSample: "Research, 2 Dec 2026, 48 real wallets sampled",
  measured: "2 Dec 2026",
  /** The study by its day, where a line names it without a wallet count ("our 2 Dec study"). */
  studyDay: "2 Dec",
  walletsSampled: "48",
  walletsPriced: "40",
  /** Median % real per wallet (the 40 wallets with priced tokens). */
  medianPctReal: "26.5%",
  /** All 40 wallets added together. */
  onScreen: "$9,901",
  ifSoldNow: "$3,321",
  pctReal: "33.5%",
  gap: "$6,580",
  priceImpact: "$4,743",
  priceImpactShare: "72%",
  noRoute: "$1,837",
  noRouteShare: "28%",
  /** Token accounts across all 48 sampled wallets. */
  emptyAccounts: "1,251",
  tokenAccounts: "1,652",
} as const;

/** The same figures as numbers: the research bar's weights. */
export const RESEARCH_USD = { onScreen: 9901, priceImpact: 4743, noRoute: 1837, ifSoldNow: 3321 } as const;

/** The figures that count up as they come into view (S2 stats, the S6 clean-up card), as numbers. */
export const RESEARCH_COUNT = { walletsPriced: 40, medianPctReal: 26.5, gapUsd: 6580, emptyAccounts: 1251 } as const;

/** Share of token accounts that were empty, for the clean-up bar (1,251 of 1,652). */
export const EMPTY_ACCOUNT_SHARE = 1251 / 1652;
