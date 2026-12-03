/**
 * The landing's live numbers. Everything on the page that moves with the market comes from ONE snapshot: the engine's
 * run on the example basket (`/api/wallet/example-basket`), plus one round-trip check (`/api/check`) on a token picked
 * from that same snapshot. Both are fetched in the browser after the page has loaded, so they never hold up the first
 * paint. While they load the page shows calm placeholders; when they fail it says why, never a made-up number.
 *
 * The report can arrive partial (`progress.complete: false`, rows still "Checking"). The page then shows what is in,
 * and asks again for the same snapshot (`?snapshot=<id>`) after `progress.pollAfterMs` until every quote is in. The
 * round-trip check waits for the complete snapshot, so the two never compete for the same quote budget.
 */
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { EXAMPLE_ADDRESS, SOURCE_LABEL, type ApiError, type Holding, type RoundTripCheck, type WalletReport } from "@/contracts/client";

/** Why live numbers are missing: the per-visitor limit (429), a source that is down (503), no network, or anything else. */
export type Problem = "busy" | "down" | "offline" | "error";

export type Live<T> =
  | { state: "loading" }
  /** `filling`: a partial report, still asking for the rest. `stalled`: it stopped asking before every quote came in. */
  | { state: "ready"; data: T; filling: boolean; stalled: boolean }
  | { state: "unavailable"; problem: Problem; message: string };

type LiveValue = { report: Live<WalletReport>; check: Live<RoundTripCheck>; retry: () => void };

const LiveContext = createContext<LiveValue | null>(null);

/** The amount the landing's round-trip tile asks about. An input, not a market number. */
export const CHECK_USD = 100;
const REQUEST_TIMEOUT_MS = 30_000;
/** A partial report is asked again at most this many times (each poll answers within about 2.5 s). */
const MAX_POLLS = 40;
const POLL_MIN_MS = 500;
const POLL_MAX_MS = 10_000;

const OFFLINE = "You are offline. Live quotes load again when you reconnect.";
const GENERIC = "Live quotes are not available right now. Try again in a minute.";

const inSeconds = (s: number | null | undefined) => (s && s > 0 ? (s <= 90 ? `in ${s} seconds` : "in a few minutes") : "in a minute");

/** Plain words for an API error. 429 and 503 say when to try again, if the server said. */
export function problemOf(status: number, err: Partial<ApiError> | null): { problem: Problem; message: string; waitSec: number | null } {
  if (status === 429) {
    const wait = err && "retryAfterSec" in err && typeof err.retryAfterSec === "number" ? err.retryAfterSec : null;
    return { problem: "busy", message: `Too many checks from this connection. Try again ${inSeconds(wait)}.`, waitSec: wait };
  }
  if (status === 503) {
    const source = err && "source" in err && err.source && err.source in SOURCE_LABEL ? SOURCE_LABEL[err.source] : null;
    const wait = err && "retryAfterSec" in err && typeof err.retryAfterSec === "number" ? err.retryAfterSec : null;
    const who = source ? `${source} is not answering right now.` : "A data source is not answering right now.";
    return { problem: "down", message: `${who} Try again ${inSeconds(wait)}.`, waitSec: wait };
  }
  return { problem: "error", message: GENERIC, waitSec: null };
}

type Got<T> = { ok: true; data: T } | { ok: false; problem: Problem; message: string; waitSec: number | null };

function isWalletReport(x: unknown): x is WalletReport {
  const r = x as WalletReport | null;
  return !!r && r.kind === "wallet_report" && Array.isArray(r.holdings) && !!r.totals && typeof r.snapshotId === "string" && !!r.progress;
}

function isRoundTrip(x: unknown): x is RoundTripCheck {
  const c = x as RoundTripCheck | null;
  return !!c && c.kind === "round_trip_check" && Array.isArray(c.rows) && c.rows.length > 0 && !!c.token;
}

async function getJson<T>(url: string, guard: (x: unknown) => x is T, stop: AbortSignal): Promise<Got<T>> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return { ok: false, problem: "offline", message: OFFLINE, waitSec: null };
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), REQUEST_TIMEOUT_MS);
  const onStop = () => ac.abort();
  stop.addEventListener("abort", onStop, { once: true });
  try {
    const res = await fetch(url, { headers: { accept: "application/json" }, signal: ac.signal, cache: "no-store" });
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, ...problemOf(res.status, (body as { error?: ApiError } | null)?.error ?? null) };
    return guard(body) ? { ok: true, data: body } : { ok: false, problem: "error", message: GENERIC, waitSec: null };
  } catch {
    if (navigator.onLine === false) return { ok: false, problem: "offline", message: OFFLINE, waitSec: null };
    return { ok: false, problem: "error", message: ac.signal.aborted && !stop.aborted ? "The live example took too long to answer. Try again in a minute." : GENERIC, waitSec: null };
  } finally {
    clearTimeout(timer);
    stop.removeEventListener("abort", onStop);
  }
}

/** Resolves after `ms`, and not before the tab is visible again: a hidden tab does not keep asking. */
function pause(ms: number, stop: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", onVis);
      stop.removeEventListener("abort", done);
      resolve();
    };
    const onVis = () => document.visibilityState === "visible" && done();
    const t = setTimeout(() => (document.visibilityState === "visible" ? done() : document.addEventListener("visibilitychange", onVis)), ms);
    stop.addEventListener("abort", done, { once: true });
  });
}

/** The token the round-trip tile checks: the snapshot's biggest "price slips" row, else its first quoted row. */
export function pickCheckToken(report: WalletReport): Holding | null {
  return (
    report.holdings.find((h) => h.status === "price_slips" && h.quote.kind === "quoted") ??
    report.holdings.find((h) => h.quote.kind === "quoted") ??
    null
  );
}

const reportUrl = (snapshot?: string) => `/api/wallet/${EXAMPLE_ADDRESS}${snapshot ? `?snapshot=${encodeURIComponent(snapshot)}` : ""}`;

export function LiveExampleProvider({ children }: { children: ReactNode }) {
  const [report, setReport] = useState<Live<WalletReport>>({ state: "loading" });
  const [check, setCheck] = useState<Live<RoundTripCheck>>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => {
    setReport({ state: "loading" });
    setCheck({ state: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    const stop = ac.signal;
    const fail = (g: { problem: Problem; message: string }) => {
      setReport({ state: "unavailable", problem: g.problem, message: g.message });
      setCheck({ state: "unavailable", problem: g.problem, message: g.message });
    };

    (async () => {
      const first = await getJson(reportUrl(), isWalletReport, stop);
      if (stop.aborted) return;
      if (!first.ok) return fail(first);
      let data = first.data;
      setReport({ state: "ready", data, filling: !data.progress.complete, stalled: false });

      // A partial report: ask for the same snapshot until every quote is in.
      let polls = 0;
      let misses = 0;
      while (!data.progress.complete) {
        if (polls >= MAX_POLLS || misses >= 3) {
          setReport({ state: "ready", data, filling: false, stalled: true });
          setCheck({ state: "unavailable", problem: "error", message: "Some quotes did not come back. Try again in a minute." });
          return;
        }
        const wait = Math.min(POLL_MAX_MS, Math.max(POLL_MIN_MS, data.progress.pollAfterMs ?? 1000));
        await pause(wait, stop);
        if (stop.aborted) return;
        polls += 1;
        const next = await getJson(reportUrl(data.snapshotId), isWalletReport, stop);
        if (stop.aborted) return;
        if (!next.ok) {
          misses += 1;
          if (next.waitSec) await pause(Math.min(POLL_MAX_MS * 3, next.waitSec * 1000), stop);
          continue;
        }
        misses = 0;
        data = next.data;
        setReport({ state: "ready", data, filling: !data.progress.complete, stalled: false });
      }

      // The round trip, on a token from the complete snapshot.
      const token = pickCheckToken(data);
      if (!token) {
        setCheck({ state: "unavailable", problem: "error", message: "No token in the basket could be quoted just now." });
        return;
      }
      const c = await getJson(`/api/check?mint=${encodeURIComponent(token.token.mint)}&usd=${CHECK_USD}`, isRoundTrip, stop);
      if (stop.aborted) return;
      setCheck(c.ok ? { state: "ready", data: c.data, filling: false, stalled: false } : { state: "unavailable", problem: c.problem, message: c.message });
    })();

    return () => ac.abort();
  }, [attempt]);

  // Offline: start again by itself once the connection is back.
  const offline = report.state === "unavailable" && report.problem === "offline";
  useEffect(() => {
    if (!offline) return;
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [offline, retry]);

  return <LiveContext.Provider value={{ report, check, retry }}>{children}</LiveContext.Provider>;
}

export function useLive(): LiveValue {
  const v = useContext(LiveContext);
  if (!v) throw new Error("useLive outside LiveExampleProvider");
  return v;
}

/** "4 of 6 quotes in" while a partial report fills in. */
export function quotesIn(r: WalletReport): string {
  return `${r.progress.rowsDone} of ${r.progress.rowsToQuote} quotes in`;
}
