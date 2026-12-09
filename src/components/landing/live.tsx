/**
 * The landing's live numbers. Everything on the page that moves with the market comes from ONE snapshot: the engine's
 * run on the example basket (`/api/wallet/example-basket`), fetched in the browser after the page has loaded, so it
 * never holds up the first paint. While it loads the page shows calm placeholders; when it fails it says why and
 * every live value reads "Not available", never a made-up number.
 *
 * The report can arrive partial (`progress.complete: false`, rows still "Checking"). The page then shows what is in,
 * and asks again for the same snapshot (`?snapshot=<id>`) until every quote is in.
 *
 * When the live example cannot come because the service is busy or down, the page shows the example's recorded quotes
 * instead (`recorded: true`), labelled as recorded with their own date, and keeps them for the visit so the numbers
 * never jump. Offline is different: the page says so and starts again once the connection is back.
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useHydrated } from "@/components/app/ui/motion";
import { errorLine, type Problem } from "@/components/app/data/error-words";
import { useWalletResource } from "@/components/app/data/wallet";
import { EXAMPLE_ADDRESS, EXAMPLE_MESSY_ADDRESS, type ExampleAddress, type WalletReport } from "@/contracts/client";

export type { Problem };

export type Live<T> =
  | { state: "loading" }
  /** `filling`: a partial report, still asking for the rest. `stalled`: it stopped asking before every quote came in. */
  /** `recorded`: the example's recorded quotes, shown because the live ones could not come. */
  | { state: "ready"; data: T; filling: boolean; stalled: boolean; recorded?: boolean }
  | { state: "unavailable"; problem: Problem; message: string };

type LiveValue = { report: Live<WalletReport>; retry: () => void };

const LiveContext = createContext<LiveValue | null>(null);

/** The failures the recorded example stands in for; offline keeps its own words and starts again by itself. */
const RECORDED_FOR: ReadonlySet<Problem> = new Set<Problem>(["busy", "down", "key", "error"]);

/** The example's recorded report (real quotes), in a chunk of its own and never through the API or its limiter. */
async function loadRecorded(address: ExampleAddress): Promise<WalletReport> {
  const json =
    address === EXAMPLE_MESSY_ADDRESS
      ? await import("../../../fixtures/example-messy.json")
      : await import("../../../fixtures/example-basket.json");
  return json.default as unknown as WalletReport;
}

/**
 * An example basket's report as a live slot, through the app's own wallet resource (data/wallet.ts): the same request,
 * the same polling of a partial report (paced, and paused while the tab is hidden), and the same words for a failure
 * (data/error-words.ts). A null address asks for nothing and stays loading. With `recorded` (the landing), a busy or
 * down service brings the recorded example (null in the map: it could not load either, so the failure shows).
 */
export function useLiveReport(address: ExampleAddress | null, { recorded: fallback = false } = {}) {
  const res = useWalletResource(address);
  const { data, error, status, reload } = res;
  const [recorded, setRecorded] = useState<Partial<Record<ExampleAddress, WalletReport | null>>>({});
  const failed = useMemo(() => (!data && status === "error" && error ? errorLine(error) : null), [data, status, error]);
  const wantRecorded = fallback && address !== null && failed !== null && RECORDED_FOR.has(failed.problem);
  const kept = address ? recorded[address] : undefined;

  useEffect(() => {
    if (!wantRecorded || !address || kept !== undefined) return;
    let on = true;
    loadRecorded(address).then(
      (r) => on && setRecorded((m) => ({ ...m, [address]: r })),
      () => on && setRecorded((m) => ({ ...m, [address]: null })),
    );
    return () => {
      on = false;
    };
  }, [wantRecorded, address, kept]);

  const report = useMemo((): Live<WalletReport> => {
    if (kept) return { state: "ready", data: kept, filling: false, stalled: false, recorded: true };
    if (data)
      return {
        state: "ready",
        data,
        filling: res.incomplete && !error,
        stalled: res.incomplete && !!error,
      };
    // Until the recorded copy is in, the slot stays calm rather than flash "Not available".
    if (failed && !(wantRecorded && kept === undefined)) {
      return { state: "unavailable", problem: failed.problem, message: failed.line };
    }
    return { state: "loading" };
  }, [kept, data, error, failed, wantRecorded, res.incomplete]);
  return { report, reload };
}

/** The simple example basket, for every live slot on the page; `recorded`: fall back on its recorded quotes. */
export function LiveExampleProvider({ children, recorded = false }: { children: ReactNode; recorded?: boolean }) {
  const { report, reload } = useLiveReport(EXAMPLE_ADDRESS, { recorded });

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
