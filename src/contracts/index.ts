/**
 * Shared data contracts: the interface the engine fills and the app and the landing render.
 * Import from "@/contracts". A schema change here reaches the engine, the app and the landing: see docs/ARCHITECTURE.md.
 */
export * from "./primitives";
export * from "./rules";
export * from "./quote";
export * from "./source-health";
export * from "./source-health-rank";
export * from "./wallet-report";
export * from "./token-detail";
export * from "./round-trip";
export * from "./token-info";
export * from "./market-lists";
export * from "./watch";
export * from "./share";
export * from "./share-leak";
export * from "./share-link";
export * from "./money-shown";
export * from "./gap-shares";
export * from "./api";
export * from "./actions";
export * from "./labels";
export * from "./origin";
export {
  addIssues,
  checkHolding,
  checkRoundTrip,
  checkTokenDetail,
  checkWalletReport,
  findBlankLabels,
  findNonFinite,
  pctRealOf,
  sumKnown,
  type Violation,
} from "./invariants";
