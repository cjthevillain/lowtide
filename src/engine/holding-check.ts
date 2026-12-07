/**
 * Each wallet row is checked against the contract on its own before the totals are worked out, so one row that
 * breaks a rule is shown as Not available instead of taking the whole wallet down.
 */
import { Holding, type Unknown } from "@/contracts";
import { holdingOf, withLoss } from "./holding";
import type { Row } from "./rows";
import type { WalletSnapshot } from "./snapshot";
import { iso } from "./sourced";

/** The rules a payload broke, as zod reports them: where, and which rule. */
export type ContractIssues = { path: PropertyKey[]; message: string }[];

/**
 * A row as the contract wants it; or, when it breaks one of the contract's rules, a row that says Not available and
 * stays out of the totals (`onInvalid` hears which rules). One bad row never takes the whole wallet down.
 */
export function checkedHoldingOf(snap: WalletSnapshot, r: Row, onInvalid: (issues: ContractIssues) => void): Holding {
  const h = holdingOf(snap, r);
  const parsed = Holding.safeParse(h);
  if (parsed.success) return h;
  onInvalid(parsed.error.issues);
  return unavailableHoldingOf(snap, r);
}

/** A row whose numbers did not pass the contract: every value unknown, Not available, out of the totals. */
function unavailableHoldingOf(snap: WalletSnapshot, r: Row): Holding {
  const at = iso(r.amountAt);
  const unknown: Unknown = { value: null, reason: "not_applicable", note: "This row did not pass our checks." };
  return withLoss({
    snapshotId: snap.id,
    token: r.token,
    amount: { raw: r.amountRaw.toString(), decimals: r.facts.decimals, source: r.amountSource, at },
    priceUsd: unknown,
    change24hPct: unknown,
    onScreenUsd: unknown,
    sellNowUsd: unknown,
    pctReal: unknown,
    quote: {
      kind: "error",
      source: "jupiter",
      at,
      error: "bad_response",
      message: "This row's numbers did not pass our checks, so it is left out.",
    },
    crossCheck: { kind: "not_checked", reason: "not_applicable" },
    screenAboveSmallSale: false,
    status: "unavailable",
    exitDoor: { kind: "unknown", reason: "not_applicable" },
    lookalikeOf: null,
    transferFeeBps: unknown,
    feesInQuote: null,
    frozen: r.frozen,
    inTotals: false,
    notInTotalsReason: "quote_failed",
    reasons: [
      {
        code: "row_unchecked",
        tone: "neutral",
        text: "We could not check this row's numbers just now, so it is left out of the totals.",
        source: "lowtide",
        at,
      },
    ],
  });
}
