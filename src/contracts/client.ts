/**
 * Browser-safe entry to the contracts: constants, UI words, rules and small helpers with NO zod, plus every
 * contract type. App and landing code import from "@/contracts/client" so zod (about 40 KB gzip) stays out
 * of the first-load bundle. Server and engine code import the schemas from "@/contracts".
 */
export * from "./constants";
export * from "./address";
export * from "./rules";
export * from "./share-leak";
export * from "./labels";
export * from "./source-health-rank";
export * from "./origin";
export * from "./format";
export * from "./money-shown";
export * from "./gap-shares";
export * from "./share-link";
export * from "./media";
export * from "./feature-facts";
export type * from "./primitives";
export type * from "./quote";
export type * from "./source-health";
export type * from "./wallet-report";
export type * from "./token-detail";
export type * from "./round-trip";
export type * from "./token-info";
export type * from "./market-lists";
export type * from "./watch";
export type * from "./share";
export type * from "./api";
