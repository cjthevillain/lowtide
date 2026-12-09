/**
 * Loading and error states shared by the app screens. A failed load is an error with its own words (busy, a source
 * down, offline, not ready yet: data/error-words.ts), never "No buyers" and never a 0. Skeletons keep the shape of the screen they stand in
 * for, so nothing jumps when the numbers arrive.
 */
import { Link } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { EXAMPLE_ADDRESS } from "@/contracts/client";
import { EmptyState } from "@/components/EmptyState";
import type { LoadError } from "../data/api";
import { autoRetries, errorWords } from "../data/error-words";
import { buttonClass } from "../ui/primitives";
import { openCheckWallet } from "../check-wallet";

// Watch words its own "feature off" answers with the same helper.
export { featureOffWords } from "../data/error-words";
export { ReportSkeleton } from "./ReportSkeleton";

/** The way forward when the address is the problem: Check a wallet, to paste another. */
export function CheckAnotherWallet() {
  return (
    <button
      type="button"
      onClick={openCheckWallet}
      aria-haspopup="dialog"
      className="inline-flex min-h-11 items-center text-callout font-semibold text-accent"
    >
      Check another wallet
    </button>
  );
}

const EMPTY_ACTION =
  "inline-flex min-h-chip items-center justify-center rounded-pill bg-surface-3 px-5 text-callout font-semibold text-fg-1 transition-colors hover:bg-surface-2";

/**
 * The ways on from a wallet with nothing to price: the example basket and Check (a row from 1024 px, a full-width
 * stack below), then Check another wallet.
 */
export function EmptyWalletActions() {
  return (
    <div className="flex flex-col items-center" data-testid="empty-wallet-actions">
      <div className="mt-4 flex w-full flex-col gap-2 lg:w-auto lg:flex-row">
        <Link to="/w/$address" params={{ address: EXAMPLE_ADDRESS }} className={EMPTY_ACTION}>
          Try the example basket
        </Link>
        <Link to="/check" className={EMPTY_ACTION}>
          Check a token instead
        </Link>
      </div>
      <div className="mt-2 flex min-h-chip items-center">
        <CheckAnotherWallet />
      </div>
    </div>
  );
}

export function LoadErrorState({
  error,
  what,
  onRetry,
  extra,
  offerExample = true,
  pasted = false,
}: {
  error: LoadError;
  what: string;
  /** The address came from Check's token field (see errorWords). */
  pasted?: boolean;
  onRetry?: () => void;
  extra?: ReactNode;
  /** Link to the example basket when the API is not ready (not on the example itself). */
  offerExample?: boolean;
}) {
  const w = errorWords(error, what, pasted);
  // Busy for a few seconds: try again once that time is up (the server said when).
  useEffect(() => {
    if (!onRetry || !autoRetries(error) || error.kind !== "api" || error.error.code !== "rate_limited") return;
    const id = setTimeout(onRetry, error.error.retryAfterSec * 1000);
    return () => clearTimeout(id);
  }, [error, onRetry]);
  const notReady = offerExample && error.kind === "api" && error.error.code === "not_implemented";
  return (
    <EmptyState
      tone={w.tone}
      icon={w.icon ?? (w.tone === "error" ? "warning" : "info")}
      title={w.title}
      body={w.body}
      action={
        <div className="flex flex-wrap justify-center gap-3">
          {w.another ? <CheckAnotherWallet /> : null}
          {w.retry && onRetry ? (
            <button type="button" onClick={onRetry} className={buttonClass("secondary", "chip")}>
              Try again
            </button>
          ) : null}
          {notReady ? (
            <Link to="/w/$address" params={{ address: EXAMPLE_ADDRESS }} className={buttonClass("secondary", "chip")}>
              Try an example basket
            </Link>
          ) : null}
          {extra}
        </div>
      }
    />
  );
}
