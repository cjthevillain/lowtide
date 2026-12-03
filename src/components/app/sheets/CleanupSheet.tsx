/**
 * Clean up: close empty token accounts for their rent ("A small extra, not a payout"). Light clean-up uses the
 * engine's measured count and lamports. Deep clean-up (also closing accounts of tokens with no buyers) burns those
 * tokens, so it is off by default and says so in warn colour. Nothing is sent from here (see SheetAction).
 */
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { Cleanup } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { formatSol } from "@/lib/format";
import { useWalletMode } from "../WalletMenu";
import { isCleanupKnown } from "../report/CleanupCard";
import { Sheet } from "../ui/Sheet";
import { Toggle } from "../ui/primitives";
import { SheetAction } from "./ReviewSellSheet";

export type CleanupHandoff = { address: string; deep: boolean; emptyAccounts: number; reclaimableLamports: string };

export function CleanupSheet({
  open,
  onClose,
  cleanup,
  address,
  noBuyerTokens,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  cleanup: Cleanup;
  address: string;
  /** How many rows have no buyers (for the deep clean-up line). */
  noBuyerTokens: number;
  onConfirm?: (c: CleanupHandoff) => void;
}) {
  const [deep, setDeep] = useState(false);
  const mode = useWalletMode(address);
  const navigate = useNavigate();
  if (!isCleanupKnown(cleanup)) return null;
  const n = cleanup.emptyAccounts;
  return (
    <Sheet open={open} onClose={onClose} title="Clean up" sub="A small extra, not a payout." testId="cleanup-sheet">
      <div className="flex gap-4 rounded-card border border-accent bg-surface-1 p-4" data-testid="light-cleanup">
        <span aria-hidden className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-pill bg-accent text-on-light">
          <Icon name="done" size={16} strokeWidth={2.5} />
        </span>
        <div className="flex flex-col gap-1">
          <h3 className="text-body font-medium text-fg-1">Light clean-up</h3>
          <p className="text-callout text-fg-1">
            Close {n} empty {n === 1 ? "account" : "accounts"} · About {formatSol(cleanup.reclaimableLamports, 6)} back
          </p>
          {cleanup.frozenSkipped ? (
            <p className="text-callout text-fg-2">
              {cleanup.frozenSkipped} frozen {cleanup.frozenSkipped === 1 ? "account is" : "accounts are"} left alone.
            </p>
          ) : null}
        </div>
      </div>
      {noBuyerTokens > 0 ? (
        <div className="flex items-start gap-4 rounded-card bg-surface-1 p-4">
          <div className="flex flex-1 flex-col gap-1">
            <h3 className="text-body font-medium text-fg-1">Deep clean-up</h3>
            <p className="text-callout text-fg-2">
              Also close accounts for {noBuyerTokens === 1 ? "the token" : `the ${noBuyerTokens} tokens`} with no buyers.
            </p>
            <p className="text-callout text-warn">This burns those tokens for good.</p>
          </div>
          <Toggle checked={deep} onChange={setDeep} label="Deep clean-up" showState={false} />
        </div>
      ) : null}
      <SheetAction
        mode={mode}
        connectLabel="Connect to clean up"
        readyLabel="Review clean-up"
        onReady={() => onConfirm?.({ address, deep, emptyAccounts: n, reclaimableLamports: cleanup.reclaimableLamports })}
        onConnected={(a) => {
          if (a !== address) {
            onClose();
            void navigate({ to: "/w/$address", params: { address: a } });
          }
        }}
      />
    </Sheet>
  );
}
