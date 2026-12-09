/**
 * Loading and error states shared by the app screens. A failed load is an error with its own words (busy, a source
 * down, offline, not ready yet: data/error-words.ts), never "No buyers" and never a 0. Skeletons keep the shape of the screen they stand in
 * for, so nothing jumps when the numbers arrive.
 */
import { Link } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { EXAMPLE_ADDRESS } from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { EmptyState } from "@/components/EmptyState";
import { NO_SCRIPT_LINE } from "@/components/landing/NoScript";
import type { LoadError } from "../data/api";
import { autoRetries, errorWords } from "../data/error-words";
import { Skeleton, buttonClass } from "../ui/primitives";
import { openCheckWallet } from "../check-wallet";

// Watch words its own "feature off" answers with the same helper.
export { featureOffWords } from "../data/error-words";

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
            <button type="button" onClick={onRetry} className={buttonClass("secondary")}>
              Try again
            </button>
          ) : null}
          {notReady ? (
            <Link to="/w/$address" params={{ address: EXAMPLE_ADDRESS }} className={buttonClass("secondary")}>
              Try an example basket
            </Link>
          ) : null}
          {extra}
        </div>
      }
    />
  );
}

/**
 * The wallet report while it loads: the hero says in words what is happening (it is in the server's HTML, so the
 * first paint already carries the page's main text), then the gauge card and three rows (phone), or the two cards and
 * the table.
 *
 * Without JavaScript the report never loads: the hero's words give way to the landing's still line, in the landing's
 * look (centred, 15/22 px, text-2), the skeleton cards go (they would never fill, and read as loading for ever), and
 * the credit shows under the line. All of that sits in <noscript>, so with JavaScript on nothing changes.
 */
const NO_SCRIPT_CSS = ".lt-js{display:none}";
export function ReportSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" data-testid="report-loading">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[520px_minmax(0,1fr)] xl:items-start">
        <div className="flex flex-col lg:h-[280px] lg:rounded-card lg:bg-surface-1 lg:p-6">
          <div className="flex flex-col gap-2 px-2 py-8 lg:p-0">
            <span className="text-callout text-fg-2">On screen</span>
            <p className="lt-js max-w-md text-title text-fg-2" role="status" data-testid="report-loading-words">
              Getting prices and live sell quotes for each token in this wallet
            </p>
            <noscript>
              <style>{NO_SCRIPT_CSS}</style>
              <p
                className="py-4 text-center text-[15px] leading-[22px] font-normal text-fg-2 [text-wrap:balance]"
                data-testid="report-noscript"
              >
                {NO_SCRIPT_LINE}
              </p>
            </noscript>
          </div>
          <div
            className="lt-js flex flex-col gap-4 rounded-card bg-surface-1 p-4 lg:mt-auto lg:bg-transparent lg:p-0"
            data-testid="skeleton-card"
          >
            <div className="flex items-center gap-3 lg:hidden">
              <Skeleton className="size-16 rounded-pill" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-5 w-24 rounded-tile" />
                <Skeleton className="h-4 w-32 rounded-tile" />
              </div>
            </div>
            <Skeleton className="h-2 w-full rounded-pill" />
            <Skeleton className="h-5 w-full rounded-tile" />
            <Skeleton className="h-5 w-full rounded-tile" />
          </div>
        </div>
        {/* The history: a strip under the summary from 1024 px, a card beside it from 1280 px. */}
        <div
          className="lt-js hidden h-[88px] items-center gap-6 rounded-card bg-surface-1 px-6 lg:flex xl:h-[248px] xl:flex-col xl:items-start xl:p-6"
          data-testid="skeleton-card"
        >
          <Skeleton className="h-5 w-48 rounded-tile" />
          <Skeleton className="h-10 w-40 rounded-tile xl:h-24" />
        </div>
      </div>
      <div className="lt-js flex flex-col gap-2" data-testid="skeleton-card">
        <Skeleton className="mx-2 h-6 w-28 rounded-tile lg:hidden" />
        <div className="rounded-card bg-surface-1 px-4 lg:px-6 lg:py-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className={`flex h-row items-center gap-3 lg:h-16 ${i ? "border-t border-hairline" : ""}`}>
              <Skeleton className="size-10 rounded-pill lg:size-8" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-28 rounded-tile" />
                <Skeleton className="h-4 w-20 rounded-tile lg:hidden" />
              </div>
              <Skeleton className="h-6 w-24 rounded-pill" />
            </div>
          ))}
        </div>
      </div>
      <noscript>
        <footer className="flex flex-col items-center px-6 text-center">
          <Attribution className="text-center" />
        </footer>
      </noscript>
    </div>
  );
}
