/**
 * Loading and error states shared by the app screens. A failed load is an error with its own words (busy, a source
 * down, offline, not ready yet), never "No buyers" and never a 0. Skeletons keep the shape of the screen they stand in
 * for, so nothing jumps when the numbers arrive.
 */
import { Link } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { EXAMPLE_ADDRESS, SOURCE_NOUN, tooManyAccountsWords } from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { EmptyState } from "@/components/EmptyState";
import type { IconName } from "@/components/Icon";
import { NO_SCRIPT_LINE } from "@/components/landing/NoScript";
import type { LoadError } from "../data/api";
import { Skeleton, buttonClass } from "../ui/primitives";

type ErrorWords = {
  title: string;
  body: string;
  retry: boolean;
  tone: "neutral" | "error";
  icon?: IconName;
  /** "Check another wallet": the address itself is the problem, so another one is the way forward. */
  another?: boolean;
};

/** Words for a failed load. `what` is the thing we tried to load ("this wallet", "this token", "the round trip"). */
export function loadErrorWords(error: LoadError, what: string): ErrorWords {
  if (error.kind === "network")
    return {
      title: "You seem to be offline",
      body: `We could not reach Lowtide to check ${what}. Check your connection and try again.`,
      retry: true,
      tone: "error",
    };
  if (error.kind === "bad_response")
    return {
      title: "Something went wrong",
      body: `We got an answer we could not read for ${what}. Try again in a moment.`,
      retry: true,
      tone: "error",
    };
  if (error.kind === "stalled")
    return {
      title: "Sell quotes stopped coming in",
      body: `Some quotes for ${what} did not arrive. Try again to pick up where we stopped.`,
      retry: true,
      tone: "neutral",
    };
  const e = error.error;
  switch (e.code) {
    case "rate_limited":
      return {
        title: "Busy right now",
        body: `Too many checks at once. ${autoRetries(error) ? "Trying again" : "Try again"} in ${waitWords(e.retryAfterSec)}.`,
        retry: true,
        tone: "neutral",
      };
    case "upstream_unavailable":
      // The server's CoinGecko key is the cause (a local run): what to fix, and nothing to try again until then.
      // The setup steps are for whoever runs the server, so only a dev build shows them.
      if (e.keyStatus === "missing")
        return {
          title: "No CoinGecko API key",
          body: import.meta.env.DEV
            ? "Prices need a CoinGecko API key. Add one to .env.local and restart. The README shows how."
            : "This site has no CoinGecko API key set up right now, so prices can't load. Please check back later.",
          retry: false,
          tone: "neutral",
          icon: "info",
        };
      if (e.keyStatus === "rejected")
        return {
          title: "CoinGecko didn't accept the key",
          body: import.meta.env.DEV
            ? "Check the key in .env.local. Demo and Pro keys go on different lines: the README shows which."
            : "CoinGecko didn't accept this site's API key, so prices can't load. Please check back later.",
          retry: false,
          tone: "neutral",
          icon: "warning",
        };
      return sourceDownWords(SOURCE_NOUN[e.source], what);
    case "too_many_accounts":
      // More token rows than one report carries: a size limit, not an outage, so asking again gives the same answer.
      return {
        title: "Too big to read here",
        body: tooManyAccountsWords(e.found, e.limit),
        retry: false,
        tone: "neutral",
        icon: "info",
        another: true,
      };
    case "not_implemented":
      return { title: "Not ready yet", body: `Checking ${what} is not ready yet.`, retry: false, tone: "neutral" };
    case "invalid_address":
      return { title: "That is not a Solana address", body: "Check it and paste again.", retry: false, tone: "error" };
    case "not_a_wallet":
      // A token mint goes to Check instead (useMintRedirect); this is any other account a token program owns.
      return {
        title: "That's not a wallet address",
        body: "It's a Solana address, but not one that holds tokens like a wallet. Check it and paste again.",
        retry: false,
        tone: "neutral",
        icon: "info",
        another: true,
      };
    case "not_found":
      // The server says what was not found ("This wallet does not hold this token right now, or it has no price.").
      return {
        title: "Nothing found",
        body: e.message || `We could not find ${what}. Check the link and try again.`,
        retry: false,
        tone: "neutral",
      };
    case "invalid_request":
      return { title: "Something is missing", body: "Check the link and try again.", retry: false, tone: "error" };
    case "service_unavailable":
      return { ...featureOffWords(e.feature, e.retryAfterSec), tone: "neutral" };
    default:
      return {
        title: "Something went wrong",
        body: `We could not check ${what}. Try again in a moment.`,
        retry: true,
        tone: "error",
      };
  }
}

/** The way forward when the address is the problem: back to the wallet field. */
export function CheckAnotherWallet() {
  return (
    <Link to="/w" className="text-callout font-semibold text-accent">
      Check another wallet
    </Link>
  );
}

/** A data source is not answering ("Balances are down right now"). */
function sourceDownWords(noun: string, what: string): { title: string; body: string; retry: boolean; tone: "error" } {
  return {
    title: `${noun} are down right now`,
    body: `We could not check ${what} because a data source is not answering. This is not the same as no buyers. Try again soon.`,
    retry: true,
    tone: "error",
  };
}

/**
 * One of Lowtide's own features cannot serve right now (503 service_unavailable), in plain words: `push` means alerts
 * are not switched on on this server (nothing to retry); `watch` means Watch is full (it checks only as many wallets as
 * its share of the data limits allows), with when to try again only when the server says.
 */
export function featureOffWords(
  feature: "push" | "watch",
  retryAfterSec: number | null,
): { title: string; body: string; retry: boolean } {
  if (feature === "push")
    return {
      title: "Alerts aren't switched on yet",
      body: "Lowtide can't send alerts from here yet, so there is nothing to turn on.",
      retry: false,
    };
  const min = retryAfterSec === null ? null : Math.max(1, Math.ceil(retryAfterSec / 60));
  return {
    title: "Watch is full right now",
    body:
      "Watch checks only so many wallets at a time, so live prices stay quick for everyone, and that limit is reached." +
      (min === null ? "" : ` Try again in ${min} ${min === 1 ? "minute" : "minutes"}.`),
    retry: min !== null,
  };
}

/** "1 second", "12 seconds", "2 minutes". */
function waitWords(sec: number): string {
  if (sec < 90) return `${sec} ${sec === 1 ? "second" : "seconds"}`;
  const min = Math.ceil(sec / 60);
  return `${min} ${min === 1 ? "minute" : "minutes"}`;
}

/** A short "busy" wait is tried again by itself; a long one waits for Try again. */
const AUTO_RETRY_MAX_SEC = 15;
const autoRetries = (error: LoadError) =>
  error.kind === "api" && error.error.code === "rate_limited" && error.error.retryAfterSec <= AUTO_RETRY_MAX_SEC;

export function LoadErrorState({
  error,
  what,
  onRetry,
  extra,
  offerExample = true,
}: {
  error: LoadError;
  what: string;
  onRetry?: () => void;
  extra?: ReactNode;
  /** Link to the example basket when the API is not ready (not on the example itself). */
  offerExample?: boolean;
}) {
  const w = loadErrorWords(error, what);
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
