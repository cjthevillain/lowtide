/**
 * Loading a wallet report as the engine delivers it: the first answer may be partial (rows still `checking`,
 * `progress.complete` false). Each partial report goes on screen at once; then we wait `progress.pollAfterMs` and ask
 * for the same snapshot again (`?snapshot=<id>`) until every quote is in. A poll that fails is tried again a few times
 * (after the wait the server asks for, if any) while the partial report stays on screen.
 */
import type { WalletReport } from "@/contracts/client";
import { api, keys, type LoadError, type Loaded } from "./api";
import { useResource, type Loader } from "./store";

/** Polls that fail in a row before we stop and offer Try again. */
const POLL_RETRIES = 3;
/** We stop asking after this long; Try again picks up from the same snapshot (the server keeps it 10 minutes). */
const MAX_FILL_MS = 5 * 60_000;

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const id = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(id);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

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
    const started = Date.now();
    // Resume a partial report from its snapshot; otherwise ask for the wallet as it is now.
    let last: WalletReport | null = onScreen && isPartial(onScreen) ? onScreen : null;
    let res: Loaded<WalletReport> = await api.wallet(address, signal, last?.snapshotId);
    let failed = 0;
    for (;;) {
      if (!res.ok) {
        // The first answer failed: show its error. A poll failed: try again a few times, then stop.
        if (!last || final(res.error)) return res;
        if (++failed > POLL_RETRIES) return { ok: false, error: { kind: "stalled" } };
        await sleep(retryDelayMs(res.error, failed), signal);
      } else {
        failed = 0;
        const r = res.data;
        if (!isPartial(r) || r.progress.pollAfterMs === null) return res;
        emit(r);
        last = r;
        if (Date.now() - started > MAX_FILL_MS) return { ok: false, error: { kind: "stalled" } };
        await sleep(r.progress.pollAfterMs, signal);
      }
      res = await api.wallet(address, signal, last.snapshotId);
    }
  };
}

/** The wallet report for an address, filling in as quotes arrive. `autoload` false only reads what is already here. */
export function useWalletResource(address: string | null, autoload = true) {
  return useResource<WalletReport>(address ? keys.wallet(address) : null, walletLoader(address ?? ""), autoload);
}
