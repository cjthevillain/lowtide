/**
 * The one place that words a failed load, for every screen: the app's error states (a title, a body, whether Try again
 * helps) and the landing's live example (one sentence, and what kind of problem it is). A failed load is never
 * "No buyers" and never a 0.
 */
import { SOURCE_LABEL, SOURCE_NOUN, tooManyAccountsWords } from "@/contracts/client";
import type { IconName } from "@/components/Icon";
import type { LoadError } from "./api";

/** What kind of problem it is, for a slot that shows live numbers: busy, a source down, the server's key, offline. */
export type Problem = "busy" | "down" | "key" | "offline" | "error";

export type ErrorWords = {
  title: string;
  body: string;
  retry: boolean;
  tone: "neutral" | "error";
  icon?: IconName;
  /** "Check another wallet": the address itself is the problem, so another one is the way forward. */
  another?: boolean;
};

/**
 * Words for a failed load. `what` is the thing we tried to load ("this wallet", "this token", "the round trip").
 * `pasted`: the address came from Check's token field, so a 404 means it is not a token address at all (a token page's
 * 404 is the server's own words, such as a token the wallet does not hold).
 */
export function errorWords(error: LoadError, what: string, pasted = false): ErrorWords {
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
            : "This site has no CoinGecko API key set up right now, so prices can’t load. Please check back later.",
          retry: false,
          tone: "neutral",
          icon: "info",
        };
      if (e.keyStatus === "rejected")
        return {
          title: "CoinGecko didn’t accept the key",
          body: import.meta.env.DEV
            ? "Check the key in .env.local. Demo and Pro keys go on different lines: the README shows which."
            : "CoinGecko didn’t accept this site’s API key, so prices can’t load. Please check back later.",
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
      return {
        title: "That isn’t a Solana address",
        body: "It should be 32 to 44 letters and numbers, with no spaces.",
        retry: false,
        tone: "error",
      };
    case "not_a_wallet":
      // A token mint goes to Check instead (useMintRedirect); this is any other account a token program owns.
      return {
        title: "That’s not a wallet address",
        body: "It’s a Solana address, but not one that holds tokens like a wallet. Check it and paste again.",
        retry: false,
        tone: "neutral",
        icon: "info",
        another: true,
      };
    case "not_found":
      // Check's token: a Solana address that is not a token (a wallet, a program, or nothing at all). Say where a
      // token's address is found, since the field takes no names.
      if (pasted)
        return {
          title: "That’s not a token address",
          body: "Copy the token’s address from its CoinGecko page, or from its page in your wallet app.",
          retry: false,
          tone: "neutral",
        };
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
      title: "Alerts aren’t switched on yet",
      body: "Lowtide can’t send alerts from here yet, so there is nothing to turn on.",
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
export const autoRetries = (error: LoadError) =>
  error.kind === "api" && error.error.code === "rate_limited" && error.error.retryAfterSec <= AUTO_RETRY_MAX_SEC;

const GENERIC_LINE = "Live quotes are not available right now. Try again in a minute.";
const OFFLINE_LINE = "You are offline. Live quotes load again when you reconnect.";

const inSeconds = (s: number | null | undefined) =>
  s && s > 0 ? (s <= 90 ? `in ${s} seconds` : "in a few minutes") : "in a minute";

/**
 * The same failure as one sentence for a slot of live numbers (the landing's live example), with its kind: 429 and
 * 503 say when to try again when the server said, the server's CoinGecko key says what to fix.
 */
export function errorLine(error: LoadError): { problem: Problem; line: string } {
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  if (offline || error.kind === "network")
    return offline ? { problem: "offline", line: OFFLINE_LINE } : { problem: "error", line: GENERIC_LINE };
  if (error.kind !== "api") return { problem: "error", line: GENERIC_LINE };
  const e = error.error;
  if (e.code === "rate_limited")
    return {
      problem: "busy",
      line: `Too many checks from this connection. Try again ${inSeconds(e.retryAfterSec)}.`,
    };
  if (e.code === "upstream_unavailable" && e.keyStatus) {
    // What to fix is for whoever runs the server, so only a dev build says it.
    const fix = import.meta.env.DEV
      ? e.keyStatus === "missing"
        ? " The README shows how."
        : " Check .env.local."
      : "";
    return {
      problem: "key",
      line:
        (e.keyStatus === "missing"
          ? "No CoinGecko API key is set, so prices can’t load."
          : "CoinGecko didn’t accept the API key, so prices can’t load.") + fix,
    };
  }
  if (e.code === "upstream_unavailable")
    return {
      problem: "down",
      line: `${SOURCE_LABEL[e.source]} is not answering right now. Try again ${inSeconds(e.retryAfterSec)}.`,
    };
  return { problem: "error", line: GENERIC_LINE };
}
