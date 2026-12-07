/**
 * Loading a wallet report as the engine delivers it: the first answer may be partial (rows still `checking`,
 * `progress.complete` false). Each partial report goes on screen at once; then we wait `progress.pollAfterMs` and ask
 * for the same snapshot again (`?snapshot=<id>`) until every quote is in. A poll that fails is tried again a few times
 * (after the wait the server asks for, if any) while the partial report stays on screen.
 *
 * Every screen that shows a wallet (the app, and the landing's live example) uses this one loader, so they pace alike:
 * the wait the server asks for is kept between half a second and ten seconds, and a hidden tab stops asking until it
 * is shown again.
 */
import type { WalletReport } from "@/contracts/client";
import { api, keys, type LoadError, type Loaded } from "./api";
import { useResource, type Loader } from "./store";

/** Polls that fail in a row before we stop and offer Try again. */
const POLL_RETRIES = 3;
/**
 * We stop asking after this long (counted again from when a hidden tab is shown); Try again picks up from the same
 * snapshot (the server keeps it 10 minutes).
 */
const MAX_FILL_MS = 5 * 60_000;
/** The server's poll wait, kept within these bounds. */
const POLL_MIN_MS = 500;
const POLL_MAX_MS = 10_000;

const hidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";

/**
 * Wait `ms`, and then, while the tab is hidden, until it is shown again. Resolves true when it had to wait for the
 * tab. Rejects when the load is stopped.
 */
function sleep(ms: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    let waitedForTab = false;
    const onShow = () => {
      if (hidden()) return;
      finish();
    };
    const finish = () => {
      clearTimeout(id);
      document.removeEventListener("visibilitychange", onShow);
      signal.removeEventListener("abort", stop);
      resolve(waitedForTab);
    };
    const stop = () => {
      clearTimeout(id);
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onShow);
      reject(signal.reason);
    };
    const id = setTimeout(() => {
      if (!hidden()) return finish();
      waitedForTab = true;
      document.addEventListener("visibilitychange", onShow);
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}

const pollWait = (ms: number) => Math.min(POLL_MAX_MS, Math.max(POLL_MIN_MS, ms));

/** How long to wait before trying a failed poll again. */
function retryDelayMs(error: LoadError, attempt: number): number {
  if (error.kind === "api" && error.error.code === "rate_limited") return error.error.retryAfterSec * 1000;
  if (error.kind === "api" && error.error.code === "upstream_unavailable" && error.error.retryAfterSec)
    return Math.min(error.error.retryAfterSec, 30) * 1000;
  return 1000 * 2 ** attempt;
}

/** A failure that another poll will not fix. */
const final = (error: LoadError) =>
  error.kind === "api" &&
  ["invalid_address", "invalid_request", "not_found", "too_many_accounts", "not_a_wallet"].includes(error.error.code);

export const isPartial = (r: WalletReport) => !r.progress.complete;

export function walletLoader(address: string): Loader<WalletReport> {
  return async (signal, emit, onScreen) => {
    let started = Date.now();
    // Resume a partial report from its snapshot; otherwise ask for the wallet as it is now.
    let last: WalletReport | null = onScreen && isPartial(onScreen) ? onScreen : null;
    let res: Loaded<WalletReport> = await api.wallet(address, signal, last?.snapshotId);
    let failed = 0;
    for (;;) {
      if (!res.ok) {
        // The first answer failed: show its error. A poll failed: try again a few times, then stop.
        if (!last || final(res.error)) return res;
        if (++failed > POLL_RETRIES) return { ok: false, error: { kind: "stalled" } };
        if (await sleep(retryDelayMs(res.error, failed), signal)) started = Date.now();
      } else {
        failed = 0;
        const r = res.data;
        if (!isPartial(r) || r.progress.pollAfterMs === null) return res;
        emit(r);
        last = r;
        if (Date.now() - started > MAX_FILL_MS) return { ok: false, error: { kind: "stalled" } };
        if (await sleep(pollWait(r.progress.pollAfterMs), signal)) started = Date.now();
      }
      res = await api.wallet(address, signal, last.snapshotId);
    }
  };
}

/** The wallet report for an address, filling in as quotes arrive. `autoload` false only reads what is already here. */
export function useWalletResource(address: string | null, autoload = true) {
  return useResource<WalletReport>(address ? keys.wallet(address) : null, walletLoader(address ?? ""), autoload);
}
