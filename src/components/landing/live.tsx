/**
 * The landing's live numbers. Everything on the page that moves with the market comes from ONE snapshot: the engine's
 * run on the example basket (`/api/wallet/example-basket`), fetched in the browser after the page has loaded, so it
 * never holds up the first paint. While it loads the page shows calm placeholders; when it fails it says why and
 * every live value reads "Not available", never a made-up number.
 *
 * The report can arrive partial (`progress.complete: false`, rows still "Checking"). The page then shows what is in,
 * and asks again for the same snapshot (`?snapshot=<id>`) until every quote is in.
 */
import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { useHydrated } from "@/components/app/ui/motion";
import { errorLine, type Problem } from "@/components/app/data/error-words";
import { useWalletResource } from "@/components/app/data/wallet";
import { EXAMPLE_ADDRESS, type ExampleAddress, type WalletReport } from "@/contracts/client";

export type { Problem };

export type Live<T> =
  | { state: "loading" }
  /** `filling`: a partial report, still asking for the rest. `stalled`: it stopped asking before every quote came in. */
  | { state: "ready"; data: T; filling: boolean; stalled: boolean }
  | { state: "unavailable"; problem: Problem; message: string };

type LiveValue = { report: Live<WalletReport>; retry: () => void };

const LiveContext = createContext<LiveValue | null>(null);

/**
 * An example basket's report as a live slot, through the app's own wallet resource (data/wallet.ts): the same request,
 * the same polling of a partial report (paced, and paused while the tab is hidden), and the same words for a failure
 * (data/error-words.ts). A null address asks for nothing and stays loading.
 */
export function useLiveReport(address: ExampleAddress | null) {
  const res = useWalletResource(address);
  const { data, error, status, reload } = res;
  const report = useMemo((): Live<WalletReport> => {
    if (data)
      return {
        state: "ready",
        data,
        filling: res.incomplete && !error,
        stalled: res.incomplete && !!error,
      };
    if (status === "error" && error) {
      const { problem, line } = errorLine(error);
      return { state: "unavailable", problem, message: line };
    }
    return { state: "loading" };
  }, [data, error, status, res.incomplete]);
  return { report, reload };
}

/** The simple example basket, for every live slot on the page. */
export function LiveExampleProvider({ children }: { children: ReactNode }) {
  const { report, reload } = useLiveReport(EXAMPLE_ADDRESS);

  // Offline: start again by itself once the connection is back.
  const offline = report.state === "unavailable" && report.problem === "offline";
  useEffect(() => {
    if (!offline) return;
    window.addEventListener("online", reload);
    return () => window.removeEventListener("online", reload);
  }, [offline, reload]);

  const value = useMemo(() => ({ report, retry: reload }), [report, reload]);
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

export function useLive(): LiveValue {
  const v = useContext(LiveContext);
  if (!v) throw new Error("useLive outside LiveExampleProvider");
  return v;
}

/**
 * aria-busy for a live slot: true while the example loads or fills in, cleared once it is in, has failed or has stopped
 * asking (`of`: a slot showing another example's report). Only ever set in the browser (from the first render after hydration), so the server HTML, which is the whole
 * page without JavaScript, never marks a slot busy and screen readers read its still line (NoScript.tsx).
 */
export function useLiveBusy(of?: Live<WalletReport>): true | undefined {
  const live = useLive();
  const report = of ?? live.report;
  const inBrowser = useHydrated();
  const busy = report.state === "loading" || (report.state === "ready" && report.filling);
  return inBrowser && busy ? true : undefined;
}

/** "4 of 6 quotes in" while a partial report fills in. */
export function quotesIn(r: WalletReport): string {
  return `${r.progress.rowsDone} of ${r.progress.rowsToQuote}\u00a0quotes in`;
}
