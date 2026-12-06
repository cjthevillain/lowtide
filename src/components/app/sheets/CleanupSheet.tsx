/**
 * Clean up: what closing the empty token accounts would bring back in rent ("A small extra, not a payout"). Built from
 * the engine's measured accounts, each with its own rent (`Cleanup.accounts`). Empty Token-2022 accounts that still
 * hold withheld transfer fees cannot be closed by a plain close, so they are marked and left out of it.
 * Lowtide only shows this: closing accounts takes a signature in the person's own wallet app, and nothing here asks
 * for one.
 */
import type { Cleanup, CleanupAccount } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { formatSol, shortAddress } from "@/lib/format";
import { isCleanupKnown, rentBackWords } from "../report/CleanupCard";
import { Sheet } from "../ui/Sheet";
import { Pill } from "../ui/primitives";

/** How many accounts the sheet lists one by one before "and N more". */
const LIST_MAX = 50;

/** The accounts a plain close can close and the ones it cannot, with their rent added up (u64, so BigInt). */
export function splitAccounts(accounts: CleanupAccount[]) {
  const closable = accounts.filter((a) => !a.hasWithheldFees);
  const held = accounts.filter((a) => a.hasWithheldFees);
  const sum = (xs: CleanupAccount[]) => xs.reduce((s, a) => s + BigInt(a.lamports), 0n).toString();
  return { closable, held, closableLamports: sum(closable), heldLamports: sum(held) };
}

/** "2 accounts × 0.00203928 SOL, 1 account × 0.00148844 SOL": the rents as measured, biggest first. */
export function rentGroups(accounts: CleanupAccount[]): string {
  const groups = new Map<string, number>();
  for (const a of accounts) groups.set(a.lamports, (groups.get(a.lamports) ?? 0) + 1);
  return [...groups.entries()]
    .sort((a, b) => (BigInt(b[0]) > BigInt(a[0]) ? 1 : BigInt(b[0]) < BigInt(a[0]) ? -1 : 0))
    .map(([lamports, n]) => `${n} ${n === 1 ? "account" : "accounts"} × ${formatSol(lamports)}`)
    .join(", ");
}

const accountsWord = (n: number) => `${n} empty ${n === 1 ? "account" : "accounts"}`;

export function CleanupSheet({ open, onClose, cleanup }: { open: boolean; onClose: () => void; cleanup: Cleanup }) {
  if (!isCleanupKnown(cleanup)) return null;
  const listed = cleanup.accounts ?? null;
  // With the accounts listed one by one, the plain close leaves out the ones holding withheld fees.
  const split = listed ? splitAccounts(listed) : null;
  const allListed = listed !== null && listed.length === cleanup.emptyAccounts;
  const n = split ? cleanup.emptyAccounts - split.held.length : cleanup.emptyAccounts;
  const back =
    split && allListed
      ? split.closableLamports
      : split
        ? (BigInt(cleanup.reclaimableLamports) - BigInt(split.heldLamports)).toString()
        : cleanup.reclaimableLamports;
  const rent = split && split.closable.length ? rentGroups(split.closable) : null;
  return (
    <Sheet open={open} onClose={onClose} title="Clean up" sub="A small extra, not a payout." testId="cleanup-sheet">
      <div className="flex flex-col gap-1 rounded-card bg-surface-1 p-4" data-testid="light-cleanup">
        <h3 className="text-body font-medium text-fg-1">Empty accounts</h3>
        <p className="text-callout text-fg-1" data-testid="cleanup-back">
          Close {accountsWord(n)} · <span className="whitespace-nowrap">{rentBackWords(cleanup, back, 6)} back</span>
        </p>
        {cleanup.frozenSkipped ? (
          <p className="text-callout text-fg-2">
            {cleanup.frozenSkipped} frozen {cleanup.frozenSkipped === 1 ? "account is" : "accounts are"} left alone.
          </p>
        ) : null}
        {split && split.held.length ? (
          <p className="flex items-start gap-2 text-callout text-fg-2" data-testid="withheld-note">
            <Icon name="info" size={16} className="mt-0.5 shrink-0 text-warn" />
            <span>
              {split.held.length === 1 ? "1 account is" : `${split.held.length} accounts are`} left out:{" "}
              {split.held.length === 1 ? "it still holds" : "they still hold"} fees the token took on transfers, and a
              plain close fails until those are moved out.
            </span>
          </p>
        ) : null}
      </div>
      {listed && listed.length ? <AccountList accounts={listed} total={cleanup.emptyAccounts} rent={rent} /> : null}
      <p className="rounded-tile bg-surface-1 p-4 text-center text-callout text-fg-2" data-testid="cleanup-sign-note">
        Closing accounts takes a signature in your wallet app. Lowtide shows this only and never asks you to sign.
      </p>
    </Sheet>
  );
}

/** Every empty account with its own rent, biggest first, folded away until asked for. The rents grouped come first. */
function AccountList({ accounts, total, rent }: { accounts: CleanupAccount[]; total: number; rent: string | null }) {
  const shown = accounts.slice(0, LIST_MAX);
  const more = total - shown.length;
  return (
    <details className="group rounded-card bg-surface-1 px-4" data-testid="cleanup-accounts">
      <summary className="flex min-h-control cursor-pointer list-none items-center justify-between gap-3 text-callout text-fg-1 [&::-webkit-details-marker]:hidden">
        <span>See the {accountsWord(total)}</span>
        <Icon name="down" size={18} className="shrink-0 text-fg-2 transition-transform group-open:rotate-180" />
      </summary>
      {rent ? (
        <p className="border-t border-hairline py-3 text-callout text-fg-2" data-testid="rent-groups">
          {rent}
        </p>
      ) : null}
      <ul className="pb-2">
        {shown.map((a) => (
          <li
            key={a.account}
            className="flex min-h-12 items-center justify-between gap-3 border-t border-hairline py-2"
            data-testid="cleanup-account"
          >
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-callout font-medium text-fg-1">
                {a.symbol ?? `Token ${shortAddress(a.mint)}`}
              </span>
              <span className="text-footnote text-fg-2">
                Account {shortAddress(a.account)}
                {a.tokenProgram === "token_2022" ? (
                  <>
                    {" "}
                    <span className="whitespace-nowrap">· Token-2022</span>
                  </>
                ) : null}
              </span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1">
              <span className="text-callout text-fg-1">{formatSol(a.lamports)}</span>
              {a.hasWithheldFees ? <Pill tone="warn">Holds fees, left out</Pill> : null}
            </span>
          </li>
        ))}
      </ul>
      {more > 0 ? (
        <p className="border-t border-hairline py-3 text-footnote text-fg-2">
          And {more.toLocaleString("en-US")} more.
        </p>
      ) : null}
    </details>
  );
}
